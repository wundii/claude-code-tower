//! The speech models for whisper.cpp: large files that are loaded from the net once
//! (spec 0022, E1 and E2).

use std::fs::{self, File};
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread::sleep;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use specta::Type;

/// One fixed state of the files, so what is loaded is what was tried out.
const ADDRESS: &str =
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1";

/// How often the progress is looked at.
const STEP: Duration = Duration::from_millis(200);

/// The speech models the user can choose from. They differ in how far their numbers are
/// shortened.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum SpeechModel {
    /// The smallest. In the measurement of spec 0022 the others wrote no better.
    #[default]
    TurboQ5,
    TurboQ8,
}

impl SpeechModel {
    pub const ALL: [Self; 2] = [Self::TurboQ5, Self::TurboQ8];

    pub fn name(self) -> &'static str {
        match self {
            Self::TurboQ5 => "Whisper large-v3-turbo (q5_0)",
            Self::TurboQ8 => "Whisper large-v3-turbo (q8_0)",
        }
    }

    pub fn file_name(self) -> &'static str {
        match self {
            Self::TurboQ5 => "ggml-large-v3-turbo-q5_0.bin",
            Self::TurboQ8 => "ggml-large-v3-turbo-q8_0.bin",
        }
    }

    /// How large the model is, in megabytes.
    pub fn megabytes(self) -> u32 {
        u32::try_from(self.bytes() / 1_000_000).unwrap_or(u32::MAX)
    }

    fn bytes(self) -> u64 {
        match self {
            Self::TurboQ5 => 574_041_195,
            Self::TurboQ8 => 874_188_075,
        }
    }

    fn checksum(self) -> &'static str {
        match self {
            Self::TurboQ5 => "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2",
            Self::TurboQ8 => "317eb69c11673c9de1e1f0d459b253999804ec71ac4c23c17ecf5fbe24e259a1",
        }
    }
}

/// Why a model could not be loaded or removed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ModelError {
    /// It is being loaded already.
    Busy,
    /// The user gave it up.
    Cancelled,
    /// The system has no program to load it with.
    NoLoader,
    /// What came is not the model.
    Damaged,
    /// The net, the disk or something else did not go along.
    Failed { reason: String },
}

impl From<io::Error> for ModelError {
    fn from(error: io::Error) -> Self {
        Self::Failed {
            reason: error.to_string(),
        }
    }
}

/// Keeps the speech models.
pub trait ModelStore: Send + Sync {
    fn is_there(&self, model: SpeechModel) -> bool;

    /// Loads a model from the net. Tells `on_progress` how far it is, in percent; at 100 it
    /// is being checked. Takes minutes. What is not whole is not left behind.
    ///
    /// # Errors
    ///
    /// Fails if one is being loaded already, if the user cancels, or if the model does not
    /// arrive whole.
    fn load(&self, model: SpeechModel, on_progress: &dyn Fn(u32)) -> Result<(), ModelError>;

    /// Stops loading, if it is under way.
    fn cancel(&self);

    /// Removes a model. Fine if it is not there.
    ///
    /// # Errors
    ///
    /// Fails if the file cannot be removed.
    fn remove(&self, model: SpeechModel) -> Result<(), ModelError>;
}

/// What a model is loaded from.
struct Source {
    address: String,
    checksum: String,
    bytes: u64,
}

impl Source {
    fn of(model: SpeechModel) -> Self {
        Self {
            address: format!("{ADDRESS}/{}", model.file_name()),
            checksum: model.checksum().to_string(),
            bytes: model.bytes(),
        }
    }
}

type SourceOf = Box<dyn Fn(SpeechModel) -> Source + Send + Sync>;

/// The models as files in a folder of Tower.
pub struct ModelFiles {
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

impl ModelFiles {
    pub fn new(folder: PathBuf) -> Self {
        Self::from_source(folder, Box::new(Source::of))
    }

    fn from_source(folder: PathBuf, source_of: SourceOf) -> Self {
        Self {
            folder,
            source_of,
            download: Mutex::new(Download::default()),
        }
    }

    fn file(&self, model: SpeechModel) -> PathBuf {
        self.folder.join(model.file_name())
    }

    /// Where the file grows until it is whole and checked.
    fn part(&self, model: SpeechModel) -> PathBuf {
        self.file(model).with_extension("part")
    }

    fn lock(&self) -> MutexGuard<'_, Download> {
        self.download.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn fetch(&self, model: SpeechModel, on_progress: &dyn Fn(u32)) -> Result<(), ModelError> {
        let source = (self.source_of)(model);
        let part = self.part(model);
        fs::create_dir_all(&self.folder)?;
        self.start_loading(&source, &part)?;

        let mut told = None;
        let (status, trouble) = loop {
            let percent = percent(&part, source.bytes);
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
            return Err(ModelError::Failed { reason: trouble });
        }

        on_progress(100);
        if checksum(File::open(&part)?)? != source.checksum {
            return Err(ModelError::Damaged);
        }
        if self.lock().cancelled {
            return Err(ModelError::Cancelled);
        }
        fs::rename(&part, self.file(model))?;
        Ok(())
    }

    fn start_loading(&self, source: &Source, part: &Path) -> Result<(), ModelError> {
        let mut download = self.lock();
        if download.cancelled {
            return Err(ModelError::Cancelled);
        }

        let process = Command::new("curl")
            .args(["--disable", "--silent", "--show-error", "--fail"])
            .args(["--location", "--proto-redir", "=https"])
            // A net that gives nothing any more counts as gone.
            .args(["--connect-timeout", "20"])
            .args(["--speed-limit", "1000", "--speed-time", "60"])
            .arg("--output")
            .arg(part)
            .arg(&source.address)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|error| match error.kind() {
                io::ErrorKind::NotFound => ModelError::NoLoader,
                _ => error.into(),
            })?;
        download.process = Some(process);
        Ok(())
    }

    /// How the loading ended and what it said about it, or `None` while it goes on.
    fn ended(&self) -> Result<Option<(ExitStatus, String)>, ModelError> {
        let mut download = self.lock();
        let Some(process) = download.process.as_mut() else {
            return Err(ModelError::Cancelled);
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
}

impl ModelStore for ModelFiles {
    fn is_there(&self, model: SpeechModel) -> bool {
        self.file(model).is_file()
    }

    fn load(&self, model: SpeechModel, on_progress: &dyn Fn(u32)) -> Result<(), ModelError> {
        {
            let mut download = self.lock();
            if download.under_way {
                return Err(ModelError::Busy);
            }
            *download = Download {
                under_way: true,
                ..Download::default()
            };
        }

        let loaded = self.fetch(model, on_progress);
        if loaded.is_err() {
            // It may not have come to a file at all.
            let _ = fs::remove_file(self.part(model));
        }
        *self.lock() = Download::default();
        loaded
    }

    fn cancel(&self) {
        let mut download = self.lock();
        download.cancelled = true;
        if let Some(mut process) = download.process.take() {
            let _ = process.kill();
            let _ = process.wait();
        }
    }

    fn remove(&self, model: SpeechModel) -> Result<(), ModelError> {
        match fs::remove_file(self.file(model)) {
            Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error.into()),
            _ => Ok(()),
        }
    }
}

/// How much of the file has arrived. 100 is left for the model that is whole.
fn percent(part: &Path, bytes: u64) -> u32 {
    let loaded = fs::metadata(part).map_or(0, |part| part.len());
    let percent = loaded.saturating_mul(100) / bytes.max(1);

    u32::try_from(percent).unwrap_or(99).min(99)
}

/// The SHA-256 of the file, told by a program every Linux has.
fn checksum(file: File) -> Result<String, ModelError> {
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

#[cfg(test)]
mod tests {
    use super::*;

    const MODEL: SpeechModel = SpeechModel::TurboQ5;
    /// "model" as SHA-256
    const MODEL_CHECKSUM: &str = "9372c470eeadd5ecd9c3c74c2b3cb633f8e2f2fad799250a0f70d652b6b825e4";

    /// A folder of its own for a test, gone with it.
    struct Folder(PathBuf);

    impl Folder {
        fn new(name: &str) -> Self {
            let folder =
                std::env::temp_dir().join(format!("tower-model-{name}-{}", std::process::id()));
            fs::create_dir_all(&folder).unwrap();
            Self(folder)
        }

        /// A store that loads a file of this folder instead of one from the net.
        fn store(&self, checksum: &'static str) -> ModelFiles {
            let origin = self.0.join("origin.bin");
            fs::write(&origin, "model").unwrap();

            ModelFiles::from_source(
                self.0.join("speech"),
                Box::new(move |_| Source {
                    address: format!("file://{}", origin.display()),
                    checksum: checksum.to_string(),
                    bytes: 5,
                }),
            )
        }

        fn files(&self) -> usize {
            files_in(&self.0.join("speech"))
        }
    }

    fn files_in(folder: &Path) -> usize {
        fs::read_dir(folder).map_or(0, Iterator::count)
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn loads_the_model_and_tells_when_it_has_arrived() {
        let folder = Folder::new("loads");
        let store = folder.store(MODEL_CHECKSUM);
        let told = Mutex::new(Vec::new());

        let loaded = store.load(MODEL, &|percent| told.lock().unwrap().push(percent));

        assert_eq!(loaded, Ok(()));
        assert!(store.is_there(MODEL));
        assert_eq!(told.lock().unwrap().last(), Some(&100));
        assert_eq!(folder.files(), 1);
    }

    #[test]
    fn a_damaged_model_is_not_left_behind() {
        let folder = Folder::new("damaged");
        let store = folder.store("another checksum");

        assert_eq!(store.load(MODEL, &|_| {}), Err(ModelError::Damaged));
        assert!(!store.is_there(MODEL));
        assert_eq!(folder.files(), 0);
    }

    #[test]
    fn a_model_that_cannot_be_reached_says_why() {
        let folder = Folder::new("unreachable");
        let store = folder.store(MODEL_CHECKSUM);
        fs::remove_file(folder.0.join("origin.bin")).unwrap();

        let loaded = store.load(MODEL, &|_| {});

        assert!(matches!(loaded, Err(ModelError::Failed { reason }) if !reason.is_empty()));
        assert!(!store.is_there(MODEL));
    }

    #[test]
    fn a_cancelled_model_is_not_left_behind_and_can_be_loaded_again() {
        let folder = Folder::new("cancelled");
        let store = folder.store(MODEL_CHECKSUM);

        let loaded = store.load(MODEL, &|_| store.cancel());

        assert_eq!(loaded, Err(ModelError::Cancelled));
        assert_eq!(folder.files(), 0);
        assert_eq!(store.load(MODEL, &|_| {}), Ok(()));
    }

    #[test]
    fn is_loaded_only_once_at_a_time() {
        let folder = Folder::new("once");
        let store = folder.store(MODEL_CHECKSUM);
        let second = Mutex::new(None);

        store
            .load(MODEL, &|_| {
                *second.lock().unwrap() = Some(store.load(MODEL, &|_| {}));
            })
            .unwrap();

        assert_eq!(*second.lock().unwrap(), Some(Err(ModelError::Busy)));
    }

    #[test]
    fn removes_the_model_and_is_fine_without_one() {
        let folder = Folder::new("removes");
        let store = folder.store(MODEL_CHECKSUM);
        store.load(MODEL, &|_| {}).unwrap();

        assert_eq!(store.remove(MODEL), Ok(()));
        assert!(!store.is_there(MODEL));
        assert_eq!(store.remove(MODEL), Ok(()));
    }

    #[test]
    fn each_model_has_a_file_of_its_own() {
        let folder = Folder::new("own-file");
        let store = folder.store(MODEL_CHECKSUM);
        store.load(SpeechModel::TurboQ8, &|_| {}).unwrap();

        assert!(store.is_there(SpeechModel::TurboQ8));
        assert!(!store.is_there(SpeechModel::TurboQ5));
    }

    #[test]
    fn the_real_models_come_over_a_safe_connection() {
        for model in SpeechModel::ALL {
            let source = Source::of(model);

            assert!(source.address.starts_with("https://"));
            assert!(source.address.ends_with(model.file_name()));
            assert_eq!(source.checksum.len(), 64);
        }
    }
}
