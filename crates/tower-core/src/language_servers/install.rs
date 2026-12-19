//! The programs of the language servers: loaded from the net once, checked, unpacked into a
//! folder of Tower (spec 0035, E2 to E5).

use std::fs::{self, File};
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread::sleep;
use std::time::Duration;

use serde::Serialize;
use specta::Type;

use super::catalog::{Packing, Program, Source};

/// How often the progress is looked at.
const STEP: Duration = Duration::from_millis(200);

/// Why a program could not be loaded, switched or removed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum InstallError {
    /// One is being loaded already.
    Busy,
    /// The user gave it up.
    Cancelled,
    /// The system has no program to load it with.
    NoLoader,
    /// What came is not the program Tower knows.
    Damaged,
    /// The net, the disk or something else did not go along.
    Failed { reason: String },
}

impl From<io::Error> for InstallError {
    fn from(error: io::Error) -> Self {
        Self::Failed {
            reason: error.to_string(),
        }
    }
}

type SourceOf = Box<dyn Fn(Program) -> Source + Send + Sync>;

/// The programs as folders in a folder of Tower, one per name and version.
pub(super) struct ServerFiles {
    folder: PathBuf,
    source_of: SourceOf,
    download: Mutex<Download>,
}

#[derive(Default)]
struct Download {
    under_way: bool,
    cancelled: bool,
    process: Option<Child>,
}

impl ServerFiles {
    pub fn new(folder: PathBuf) -> Self {
        Self::from_source(folder, Box::new(Program::source))
    }

    pub fn from_source(folder: PathBuf, source_of: SourceOf) -> Self {
        Self {
            folder,
            source_of,
            download: Mutex::new(Download::default()),
        }
    }

    /// The folder of the version Tower knows.
    fn home(&self, kind: Program) -> PathBuf {
        self.folder
            .join(format!("{}-{}", kind.id(), kind.version()))
    }

    pub fn program(&self, kind: impl Into<Program>) -> PathBuf {
        let kind = kind.into();
        self.home(kind).join(kind.program_name())
    }

    pub fn is_there(&self, kind: impl Into<Program>) -> bool {
        self.program(kind).is_file()
    }

    fn archive(&self, kind: Program) -> PathBuf {
        self.folder
            .join(format!("{}-{}.download.part", kind.id(), kind.version()))
    }

    /// Where the archive is unpacked until the program is found in it.
    fn unpacked(&self, kind: Program) -> PathBuf {
        self.folder
            .join(format!("{}-{}.part", kind.id(), kind.version()))
    }

    fn lock(&self) -> MutexGuard<'_, Download> {
        self.download.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Loads the program from the net. Tells `on_progress` how far it is, in percent; at 100
    /// it is being checked. What is not whole is not left behind, and older versions of the
    /// same program go once the new one is there.
    pub fn load(
        &self,
        kind: impl Into<Program>,
        on_progress: &dyn Fn(u32),
    ) -> Result<(), InstallError> {
        let kind = kind.into();
        self.begin()?;
        let loaded = self.fetch_whole(kind, on_progress);
        self.finish();
        loaded
    }

    /// Loads an installer like a program and runs it; it is removed again afterwards
    /// (spec 0036, R6). Tells `on_progress` how far the loading is; at 100 it runs. Whatever
    /// it says goes to a file next to the programs, and its end is the reason of a failure.
    pub fn install(
        &self,
        installer: Program,
        on_progress: &dyn Fn(u32),
    ) -> Result<(), InstallError> {
        self.begin()?;
        let done = self
            .fetch_whole(installer, on_progress)
            .and_then(|()| self.run(installer));
        let _ = fs::remove_dir_all(self.home(installer));
        self.finish();
        done
    }

    fn begin(&self) -> Result<(), InstallError> {
        let mut download = self.lock();
        if download.under_way {
            return Err(InstallError::Busy);
        }
        *download = Download {
            under_way: true,
            ..Download::default()
        };
        Ok(())
    }

    fn finish(&self) {
        *self.lock() = Download::default();
    }

    fn fetch_whole(&self, kind: Program, on_progress: &dyn Fn(u32)) -> Result<(), InstallError> {
        let loaded = self.fetch(kind, on_progress);
        let _ = fs::remove_file(self.archive(kind));
        let _ = fs::remove_dir_all(self.unpacked(kind));
        if loaded.is_ok() {
            self.remove_older(kind);
        }
        loaded
    }

    fn run(&self, installer: Program) -> Result<(), InstallError> {
        let said = self.folder.join(format!("{}.log", installer.id()));
        {
            let mut download = self.lock();
            if download.cancelled {
                return Err(InstallError::Cancelled);
            }
            let log = File::create(&said)?;
            let process = Command::new(self.program(installer))
                .args(installer.arguments())
                .stdin(Stdio::null())
                .stdout(log.try_clone()?)
                .stderr(log)
                .spawn()?;
            download.process = Some(process);
        }

        let status = loop {
            match self.ended() {
                Ok(Some((status, _))) => break status,
                Ok(None) => sleep(STEP),
                Err(error) => {
                    let _ = fs::remove_file(&said);
                    return Err(error);
                }
            }
        };
        if status.success() {
            let _ = fs::remove_file(&said);
            return Ok(());
        }
        let text = fs::read_to_string(&said).unwrap_or_default();
        let lines: Vec<&str> = text
            .lines()
            .filter(|line| !line.trim().is_empty())
            .collect();
        Err(InstallError::Failed {
            reason: lines[lines.len().saturating_sub(3)..].join("\n"),
        })
    }

    fn fetch(&self, kind: Program, on_progress: &dyn Fn(u32)) -> Result<(), InstallError> {
        let source = (self.source_of)(kind);
        let archive = self.archive(kind);
        fs::create_dir_all(&self.folder)?;
        self.start_loading(&source, &archive)?;

        let mut told = None;
        let (status, trouble) = loop {
            let percent = percent(&archive, source.bytes);
            if told != Some(percent) {
                told = Some(percent);
                on_progress(percent);
            }
            if let Some(ended) = self.ended()? {
                break ended;
            }
            sleep(STEP);
        };
        if !status.success() {
            return Err(InstallError::Failed { reason: trouble });
        }

        on_progress(100);
        if checksum(File::open(&archive)?)? != source.checksum {
            return Err(InstallError::Damaged);
        }
        if self.lock().cancelled {
            return Err(InstallError::Cancelled);
        }
        self.unpack(kind, &archive, source.packing)
    }

    fn unpack(&self, kind: Program, archive: &Path, packing: Packing) -> Result<(), InstallError> {
        let unpacked = self.unpacked(kind);
        let _ = fs::remove_dir_all(&unpacked);
        fs::create_dir_all(&unpacked)?;
        let output = match packing {
            Packing::TarGz => Some(
                Command::new("tar")
                    .arg("-xzf")
                    .arg(archive)
                    .arg("-C")
                    .arg(&unpacked)
                    .stdin(Stdio::null())
                    .output()?,
            ),
            Packing::Gzip => Some(
                Command::new("gzip")
                    .arg("-dc")
                    .arg(archive)
                    .stdin(Stdio::null())
                    .stdout(File::create(unpacked.join(kind.program_name()))?)
                    .output()?,
            ),
            Packing::Plain => {
                fs::copy(archive, unpacked.join(kind.program_name()))?;
                None
            }
        };
        if let Some(output) = output.filter(|output| !output.status.success()) {
            return Err(InstallError::Failed {
                reason: String::from_utf8_lossy(&output.stderr).trim().to_string(),
            });
        }
        if !unpacked.join(kind.program_name()).is_file() {
            return Err(InstallError::Damaged);
        }
        make_runnable(&unpacked.join(kind.program_name()))?;

        let home = self.home(kind);
        let _ = fs::remove_dir_all(&home);
        fs::rename(&unpacked, &home)?;
        Ok(())
    }

    /// Folders of other versions of the same program (spec 0035, E5).
    fn remove_older(&self, kind: Program) {
        let Ok(entries) = fs::read_dir(&self.folder) else {
            return;
        };
        let home = self.home(kind);
        let prefix = format!("{}-", kind.id());
        for entry in entries.flatten() {
            let path = entry.path();
            let older = path != home
                && path.is_dir()
                && entry.file_name().to_str().is_some_and(|name| {
                    name.starts_with(&prefix)
                        && !Path::new(name)
                            .extension()
                            .is_some_and(|ending| ending.eq_ignore_ascii_case("part"))
                });
            if older {
                let _ = fs::remove_dir_all(path);
            }
        }
    }

    fn start_loading(&self, source: &Source, archive: &Path) -> Result<(), InstallError> {
        let mut download = self.lock();
        if download.cancelled {
            return Err(InstallError::Cancelled);
        }

        let process = Command::new("curl")
            .args(["--disable", "--silent", "--show-error", "--fail"])
            .args(["--location", "--proto-redir", "=https"])
            // A net that gives nothing any more counts as gone.
            .args(["--connect-timeout", "20"])
            .args(["--speed-limit", "1000", "--speed-time", "60"])
            .arg("--output")
            .arg(archive)
            .arg(&source.address)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|error| match error.kind() {
                io::ErrorKind::NotFound => InstallError::NoLoader,
                _ => error.into(),
            })?;
        download.process = Some(process);
        Ok(())
    }

    /// How the loading ended and what it said about it, or `None` while it goes on.
    fn ended(&self) -> Result<Option<(ExitStatus, String)>, InstallError> {
        let mut download = self.lock();
        let Some(process) = download.process.as_mut() else {
            return Err(InstallError::Cancelled);
        };
        let Some(status) = process.try_wait()? else {
            return Ok(None);
        };

        let mut trouble = String::new();
        if let Some(mut errors) = process.stderr.take() {
            let _ = errors.read_to_string(&mut trouble);
        }
        download.process = None;
        Ok(Some((status, trouble.trim().to_string())))
    }

    pub fn cancel(&self) {
        let mut download = self.lock();
        download.cancelled = true;
        if let Some(mut process) = download.process.take() {
            let _ = process.kill();
            let _ = process.wait();
        }
    }

    /// Removes the program. Fine if it is not there.
    pub fn remove(&self, kind: impl Into<Program>) -> Result<(), InstallError> {
        match fs::remove_dir_all(self.home(kind.into())) {
            Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error.into()),
            _ => Ok(()),
        }
    }
}

#[cfg(unix)]
fn make_runnable(program: &Path) -> io::Result<()> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(program, fs::Permissions::from_mode(0o755))
}

#[cfg(not(unix))]
fn make_runnable(_program: &Path) -> io::Result<()> {
    Ok(())
}

/// How much of the archive has arrived. 100 is left for the one that is whole.
fn percent(part: &Path, bytes: u64) -> u32 {
    let loaded = fs::metadata(part).map_or(0, |part| part.len());
    let percent = loaded.saturating_mul(100) / bytes.max(1);

    u32::try_from(percent).unwrap_or(99).min(99)
}

/// The SHA-256 of the file, told by a program every Linux has.
fn checksum(file: File) -> Result<String, InstallError> {
    let output = Command::new("sha256sum")
        .stdin(Stdio::from(file))
        .stderr(Stdio::null())
        .output()?;
    let told = String::from_utf8_lossy(&output.stdout);

    Ok(told
        .split_whitespace()
        .next()
        .unwrap_or_default()
        .to_string())
}
