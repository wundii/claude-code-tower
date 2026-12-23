//! Where the tools in the hooks of Claude Code come from, and whether there is a newer
//! version of them (spec 0046, H8 to H12). Tower tells the source from where a tool lies
//! (cargo, npm, a package of the system) or takes the repository at GitHub the user named,
//! and asks there for the newest version. It installs and updates nothing.

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use specta::Type;

use crate::file_system::FileSystem;
use crate::git_process::{GitEnding, run_program};
use crate::hook_tools::version_in;
use crate::update_check::fetch;

/// Where cargo keeps what it installed, below the home folder.
const CARGO_FOLDER: &str = ".cargo";
const CARGO_PROGRAMS: &str = "bin";
const CARGO_INSTALLED_FILE: &str = ".crates.toml";
/// The file in Tower's folder that keeps the repositories the user named.
const REPOSITORIES_FILE: &str = "hook-sources.json";
/// The folder below which npm keeps a package.
const NPM_FOLDER: &str = "node_modules";
/// How long the system may take to tell about one of its packages.
const SYSTEM_LIMIT: Duration = Duration::from_secs(5);
/// The ways a repository at GitHub is written before its owner.
const GITHUB_STARTS: [&str; 4] = [
    "https://github.com/",
    "http://github.com/",
    "github.com/",
    "git@github.com:",
];

/// Where a tool comes from, so its newest version can be asked for.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ToolSource {
    /// A crate of crates.io that cargo installed.
    Crate { name: String },
    /// A package of the npm registry.
    Npm { name: String },
    /// A package of the system.
    System { name: String },
    /// A repository at GitHub the user named, as `owner/name`.
    Repository { name: String },
}

/// How the installed version of a tool stands against the newest one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ToolState {
    /// It cannot be told: no version, no source, or the source did not answer.
    Unknown,
    /// The installed version is the newest one.
    Current,
    /// There is a newer one.
    Available {
        /// The newest version.
        version: String,
    },
}

/// Why a repository could not be kept for a tool.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum HookSourceError {
    /// What the user wrote names no repository at GitHub.
    NotARepository,
    /// The file of the repositories could not be written. Nothing has changed.
    Storage,
}

/// What Tower knows about the sources of tools while it runs: the repositories the user
/// named, written to a file with every change, and the newest versions it was told.
pub struct HookSources {
    file_system: Arc<dyn FileSystem>,
    home: Option<PathBuf>,
    file: PathBuf,
    /// The repository of a tool, by the name of the tool.
    repositories: Mutex<BTreeMap<String, String>>,
    /// The newest version of a source. A source is asked once while Tower runs.
    latest: Mutex<HashMap<ToolSource, String>>,
}

impl HookSources {
    /// The sources with the repositories kept in Tower's `folder`.
    pub fn in_folder(
        file_system: Arc<dyn FileSystem>,
        home: Option<PathBuf>,
        folder: &Path,
    ) -> Self {
        Self::load(file_system, home, &folder.join(REPOSITORIES_FILE))
    }

    /// Reads the repositories from the file. A missing or broken file means there are none.
    pub fn load(file_system: Arc<dyn FileSystem>, home: Option<PathBuf>, file: &Path) -> Self {
        let repositories = file_system
            .read_text(file)
            .ok()
            .flatten()
            .and_then(|text| serde_json::from_str::<BTreeMap<String, String>>(&text).ok())
            .unwrap_or_default();

        Self {
            file_system,
            home,
            file: file.to_path_buf(),
            repositories: Mutex::new(repositories),
            latest: Mutex::default(),
        }
    }

    /// Keeps the repository at GitHub the tool of this name comes from. An empty text
    /// forgets it.
    ///
    /// # Errors
    ///
    /// Fails if the text names no repository or the file cannot be written.
    pub fn set_repository(&self, tool: &str, written: &str) -> Result<(), HookSourceError> {
        let mut repositories = self
            .repositories
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        let mut changed = repositories.clone();
        if written.trim().is_empty() {
            changed.remove(tool);
        } else {
            let repository = repository_of(written).ok_or(HookSourceError::NotARepository)?;
            changed.insert(tool.to_string(), repository);
        }

        // Written first and only then taken over, so Tower never says what the file does not.
        let text = serde_json::to_string_pretty(&changed).map_err(|_| HookSourceError::Storage)?;
        self.file_system
            .write_text(&self.file, &text)
            .map_err(|_| HookSourceError::Storage)?;
        *repositories = changed;

        Ok(())
    }

    /// The repository the user named for the tool of this name.
    pub fn repository(&self, tool: &str) -> Option<String> {
        self.repositories
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(tool)
            .cloned()
    }

    /// Where the program `name` at `path` comes from. What can be told from where it lies
    /// counts before what the user named. Asks the system, so it takes a moment.
    pub fn of(&self, name: &str, path: &Path) -> Option<ToolSource> {
        let resolved = self
            .file_system
            .resolve(path)
            .unwrap_or_else(|_| path.to_path_buf());

        self.installed_by_cargo(name, path)
            .map(|name| ToolSource::Crate { name })
            .or_else(|| npm_package_of(&resolved).map(|name| ToolSource::Npm { name }))
            .or_else(|| system_package(path, &resolved).map(|name| ToolSource::System { name }))
            .or_else(|| {
                self.repository(name)
                    .map(|name| ToolSource::Repository { name })
            })
    }

    /// How the `installed` version stands against the newest one of the source. Asks the
    /// source the first time, so it takes a moment.
    pub fn state(&self, source: &ToolSource, installed: &str) -> ToolState {
        let known = self
            .latest
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(source)
            .cloned();
        let Some(latest) = known.or_else(|| self.ask(source)) else {
            return ToolState::Unknown;
        };

        state_of(installed, &latest)
    }

    /// Asks the source for its newest version and remembers the answer.
    fn ask(&self, source: &ToolSource) -> Option<String> {
        let latest = match source {
            ToolSource::System { name } => candidate_of(&said("apt-cache", &["policy", name])?),
            _ => latest_of(source, &fetch(&address_of(source)?)?),
        }?;

        self.latest
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(source.clone(), latest.clone());
        Some(latest)
    }

    /// The crate cargo installed the program from, if it lies where cargo puts programs.
    fn installed_by_cargo(&self, program: &str, path: &Path) -> Option<String> {
        let cargo = self.home.as_ref()?.join(CARGO_FOLDER);
        if path.parent() != Some(cargo.join(CARGO_PROGRAMS).as_path()) {
            return None;
        }
        let installed = self
            .file_system
            .read_text(&cargo.join(CARGO_INSTALLED_FILE))
            .ok()
            .flatten()?;

        crate_of(&installed, program)
    }
}

/// The crate of crates.io that brought the program, in what cargo keeps about its installs:
/// `"ripgrep 14.1.0 (registry+https://…crates.io-index)" = ["rg"]`. A crate from a
/// repository or a folder has no version to ask crates.io for.
pub fn crate_of(installed: &str, program: &str) -> Option<String> {
    let file = installed.parse::<toml::Table>().ok()?;

    file.get("v1")?
        .as_table()?
        .iter()
        .find_map(|(install, programs)| {
            let mut words = install.split_whitespace();
            let name = words.next()?;
            let source = words.nth(1)?;
            let from_registry = (source.starts_with("(registry+")
                || source.starts_with("(sparse+"))
                && source.contains("crates.io");
            let brought = programs
                .as_array()?
                .iter()
                .any(|brought| brought.as_str() == Some(program));

            (from_registry && brought).then(|| name.to_string())
        })
}

/// The package of npm a file belongs to: the folder behind the last `node_modules` of its
/// path, with its scope if it has one.
pub fn npm_package_of(path: &Path) -> Option<String> {
    let folders: Vec<&str> = path
        .components()
        .filter_map(|folder| folder.as_os_str().to_str())
        .collect();
    let at = folders.iter().rposition(|folder| *folder == NPM_FOLDER)?;
    let name = folders.get(at + 1)?;
    // The file itself is no package.
    let behind = folders.get(at + 2)?;

    if !name.starts_with('@') {
        return Some((*name).to_string());
    }
    folders.get(at + 3).map(|_| format!("{name}/{behind}"))
}

/// The package in what `dpkg-query -S` says about a file: `bash: /usr/bin/bash`.
pub fn system_package_of(answer: &str) -> Option<String> {
    let name = answer.lines().next()?.split(':').next()?.trim();
    let is_name = !name.is_empty()
        && name
            .chars()
            .all(|letter| letter.is_ascii_alphanumeric() || "+-.".contains(letter));

    is_name.then(|| name.to_string())
}

/// The version the system would install, in what `apt-cache policy` says about a package.
pub fn candidate_of(answer: &str) -> Option<String> {
    let candidate = answer
        .lines()
        .find_map(|line| line.trim().strip_prefix("Candidate:"))?
        .trim();
    // An epoch in front (`1:2.3.4`) is no part of the version a program tells.
    let version = candidate
        .split_once(':')
        .filter(|(epoch, _)| epoch.chars().all(|letter| letter.is_ascii_digit()))
        .map_or(candidate, |(_, version)| version);

    version_in(version)
}

/// The repository at GitHub a text names, as `owner/name`: written so, or as its address.
pub fn repository_of(written: &str) -> Option<String> {
    let written = written.trim();
    let path = GITHUB_STARTS
        .iter()
        .find_map(|start| written.strip_prefix(start))
        .unwrap_or(written)
        .trim_end_matches('/');
    let path = path.strip_suffix(".git").unwrap_or(path);
    let (owner, name) = path.split_once('/')?;

    (is_plain_name(owner) && is_plain_name(name)).then(|| format!("{owner}/{name}"))
}

/// Where the newest version of a source is asked for. `None` for a package of the system,
/// which the system itself tells, and for a name that cannot stand in an address.
pub fn address_of(source: &ToolSource) -> Option<String> {
    match source {
        ToolSource::Crate { name } if is_plain_name(name) => {
            Some(format!("https://crates.io/api/v1/crates/{name}"))
        }
        ToolSource::Npm { name } if name.split('/').all(is_plain_name) => {
            Some(format!("https://registry.npmjs.org/{name}/latest"))
        }
        ToolSource::Repository { name } if name.split('/').all(is_plain_name) => Some(format!(
            "https://api.github.com/repos/{name}/releases/latest"
        )),
        _ => None,
    }
}

/// The page that shows the source to a person. `None` for a package of the system, which has
/// no page, and for a name that cannot stand in an address.
pub fn page_of(source: &ToolSource) -> Option<String> {
    address_of(source)?;

    match source {
        ToolSource::Crate { name } => Some(format!("https://crates.io/crates/{name}")),
        ToolSource::Npm { name } => Some(format!("https://www.npmjs.com/package/{name}")),
        ToolSource::Repository { name } => Some(format!("https://github.com/{name}")),
        ToolSource::System { .. } => None,
    }
}

/// The page that shows the newest version of the source.
pub fn release_page_of(source: &ToolSource) -> Option<String> {
    let page = page_of(source)?;

    Some(match source {
        ToolSource::Repository { .. } => format!("{page}/releases/latest"),
        ToolSource::Crate { .. } => format!("{page}/versions"),
        ToolSource::Npm { .. } | ToolSource::System { .. } => page,
    })
}

/// The newest version in what a source answered. `None` if the answer is not understood.
pub fn latest_of(source: &ToolSource, answer: &str) -> Option<String> {
    let answer: Value = serde_json::from_str(answer).ok()?;
    let version = match source {
        ToolSource::Crate { .. } => answer["crate"]["max_stable_version"]
            .as_str()
            .or_else(|| answer["crate"]["max_version"].as_str()),
        ToolSource::Npm { .. } => answer["version"].as_str(),
        ToolSource::Repository { .. } => answer["tag_name"].as_str(),
        ToolSource::System { .. } => None,
    }?;
    // The tag of a release often has something in front: `v1.2.1`, `rtk-1.2.1`.
    let number = &version[version.find(|letter: char| letter.is_ascii_digit())?..];

    version_in(number)
}

/// How `installed` stands against `latest`: only a higher version is an update.
pub fn state_of(installed: &str, latest: &str) -> ToolState {
    if numbers(latest) > numbers(installed) {
        return ToolState::Available {
            version: latest.to_string(),
        };
    }

    ToolState::Current
}

/// The numbers of a version, without zeros at its end: `1.2` and `1.2.0` are the same.
fn numbers(version: &str) -> Vec<u64> {
    let mut numbers: Vec<u64> = version
        .split('.')
        .map(|number| number.parse().unwrap_or(0))
        .collect();
    while numbers.last() == Some(&0) {
        numbers.pop();
    }

    numbers
}

/// Whether a name can stand in an address as it is.
fn is_plain_name(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('.')
        && name
            .chars()
            .all(|letter| letter.is_ascii_alphanumeric() || "-_.@".contains(letter))
}

/// The package of the system the program belongs to, asked for where it was found and where
/// it really lies: the system knows a file by one of the two.
fn system_package(path: &Path, resolved: &Path) -> Option<String> {
    [path, resolved].iter().find_map(|path| {
        let answer = said("dpkg-query", &["-S", &path.to_string_lossy()])?;

        system_package_of(&answer)
    })
}

/// What a program of the system printed, if it is there and ended well in time.
fn said(program: &str, arguments: &[&str]) -> Option<String> {
    let arguments: Vec<String> = arguments.iter().map(ToString::to_string).collect();
    let run = run_program(program, &arguments, SYSTEM_LIMIT).ok()?;

    (run.ending == GitEnding::Succeeded).then_some(run.stdout)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::file_system::MemoryFileSystem;

    const FILE: &str = "/home/me/.config/tower/hook-sources.json";

    fn sources(files: &Arc<MemoryFileSystem>) -> HookSources {
        HookSources::load(
            files.clone(),
            Some(PathBuf::from("/home/me")),
            Path::new(FILE),
        )
    }

    fn repository(name: &str) -> ToolSource {
        ToolSource::Repository {
            name: name.to_string(),
        }
    }

    fn available(version: &str) -> ToolState {
        ToolState::Available {
            version: version.to_string(),
        }
    }

    #[test]
    fn a_repository_is_kept_in_the_file_and_forgotten_with_an_empty_text() {
        let files = Arc::new(MemoryFileSystem::new());
        let kept = sources(&files);

        kept.set_repository("rtk", "https://github.com/rtk-ai/rtk/")
            .unwrap();

        assert_eq!(kept.repository("rtk"), Some("rtk-ai/rtk".to_string()));
        assert_eq!(
            sources(&files).repository("rtk"),
            Some("rtk-ai/rtk".to_string())
        );

        kept.set_repository("rtk", "  ").unwrap();

        assert_eq!(sources(&files).repository("rtk"), None);
    }

    #[test]
    fn what_names_no_repository_is_not_kept() {
        let files = Arc::new(MemoryFileSystem::new());
        let kept = sources(&files);

        let result = kept.set_repository("rtk", "just a name");

        assert_eq!(result, Err(HookSourceError::NotARepository));
        assert_eq!(kept.repository("rtk"), None);
    }

    #[test]
    fn a_repository_that_cannot_be_written_is_not_taken_over() {
        let files = Arc::new(MemoryFileSystem::new());
        let kept = sources(&files);
        files.refuse_writes();

        let result = kept.set_repository("rtk", "rtk-ai/rtk");

        assert_eq!(result, Err(HookSourceError::Storage));
        assert_eq!(kept.repository("rtk"), None);
    }

    #[test]
    fn a_repository_is_told_from_its_name_or_its_address() {
        let expected = Some("rtk-ai/rtk".to_string());

        assert_eq!(repository_of(" rtk-ai/rtk "), expected);
        assert_eq!(repository_of("github.com/rtk-ai/rtk.git"), expected);
        assert_eq!(repository_of("git@github.com:rtk-ai/rtk.git"), expected);
        assert_eq!(repository_of("rtk"), None);
        assert_eq!(repository_of("rtk-ai/rtk/releases"), None);
        assert_eq!(repository_of("../rtk"), None);
    }

    #[test]
    fn the_crate_of_a_program_is_the_one_cargo_installed_it_from() {
        let installed = r#"[v1]
"ripgrep 14.1.0 (registry+https://github.com/rust-lang/crates.io-index)" = ["rg"]
"guard 0.1.0 (git+https://github.com/me/guard#abc)" = ["guard"]
"rtk 1.2.1 (sparse+https://index.crates.io/)" = ["rtk", "rtk-hook"]
"#;

        assert_eq!(crate_of(installed, "rg"), Some("ripgrep".to_string()));
        assert_eq!(crate_of(installed, "rtk-hook"), Some("rtk".to_string()));
        assert_eq!(crate_of(installed, "guard"), None);
        assert_eq!(crate_of("not toml [", "rg"), None);
    }

    #[test]
    fn a_program_in_the_folder_of_cargo_comes_from_its_crate() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(
            "/home/me/.cargo/.crates.toml",
            "[v1]\n\"ripgrep 14.1.0 (registry+https://github.com/rust-lang/crates.io-index)\" = [\"rg\"]\n",
        );
        let kept = sources(&files);

        let source = kept.installed_by_cargo("rg", Path::new("/home/me/.cargo/bin/rg"));
        let elsewhere = kept.installed_by_cargo("rg", Path::new("/usr/bin/rg"));

        assert_eq!(source, Some("ripgrep".to_string()));
        assert_eq!(elsewhere, None);
    }

    #[test]
    fn the_package_of_npm_is_the_folder_behind_the_last_node_modules() {
        assert_eq!(
            npm_package_of(Path::new("/usr/lib/node_modules/eslint/bin/eslint.js")),
            Some("eslint".to_string())
        );
        assert_eq!(
            npm_package_of(Path::new(
                "/a/node_modules/x/node_modules/@scope/tool/cli.js"
            )),
            Some("@scope/tool".to_string())
        );
        assert_eq!(npm_package_of(Path::new("/usr/bin/eslint")), None);
        assert_eq!(npm_package_of(Path::new("/a/node_modules/eslint")), None);
    }

    #[test]
    fn the_package_of_the_system_and_its_candidate_are_read_from_what_the_system_says() {
        assert_eq!(
            system_package_of("bash: /usr/bin/bash\n"),
            Some("bash".to_string())
        );
        assert_eq!(
            system_package_of("libc6:amd64: /usr/bin/ldd\n"),
            Some("libc6".to_string())
        );
        assert_eq!(system_package_of(""), None);
        assert_eq!(
            candidate_of("bash:\n  Installed: 5.2.21-2\n  Candidate: 1:5.2.32-1ubuntu1\n"),
            Some("5.2.32".to_string())
        );
        assert_eq!(candidate_of("x:\n  Candidate: (none)\n"), None);
    }

    #[test]
    fn each_source_is_asked_at_its_own_address() {
        let crates = ToolSource::Crate {
            name: "ripgrep".to_string(),
        };
        let npm = ToolSource::Npm {
            name: "@scope/tool".to_string(),
        };
        let system = ToolSource::System {
            name: "bash".to_string(),
        };

        assert_eq!(
            address_of(&crates),
            Some("https://crates.io/api/v1/crates/ripgrep".to_string())
        );
        assert_eq!(
            address_of(&npm),
            Some("https://registry.npmjs.org/@scope/tool/latest".to_string())
        );
        assert_eq!(
            address_of(&repository("rtk-ai/rtk")),
            Some("https://api.github.com/repos/rtk-ai/rtk/releases/latest".to_string())
        );
        assert_eq!(address_of(&system), None);
        assert_eq!(address_of(&repository("a/b?c=d")), None);
    }

    #[test]
    fn a_source_has_a_page_for_itself_and_one_for_its_newest_version() {
        let source = repository("rtk-ai/rtk");
        let system = ToolSource::System {
            name: "bash".to_string(),
        };

        assert_eq!(
            page_of(&source),
            Some("https://github.com/rtk-ai/rtk".to_string())
        );
        assert_eq!(
            release_page_of(&source),
            Some("https://github.com/rtk-ai/rtk/releases/latest".to_string())
        );
        assert_eq!(page_of(&system), None);
        assert_eq!(release_page_of(&repository("a/b?c=d")), None);
    }

    #[test]
    fn the_newest_version_is_read_from_the_answer_of_each_source() {
        let crates = ToolSource::Crate {
            name: "ripgrep".to_string(),
        };
        let npm = ToolSource::Npm {
            name: "eslint".to_string(),
        };

        assert_eq!(
            latest_of(
                &crates,
                r#"{"crate":{"max_stable_version":"14.1.1","max_version":"15.0.0-rc.1"}}"#
            ),
            Some("14.1.1".to_string())
        );
        assert_eq!(
            latest_of(&npm, r#"{"name":"eslint","version":"9.4.0"}"#),
            Some("9.4.0".to_string())
        );
        assert_eq!(
            latest_of(&repository("rtk-ai/rtk"), r#"{"tag_name":"rtk-v1.3.0"}"#),
            Some("1.3.0".to_string())
        );
        assert_eq!(latest_of(&npm, "not json"), None);
        assert_eq!(
            latest_of(&repository("a/b"), r#"{"tag_name":"nightly"}"#),
            None
        );
    }

    #[test]
    fn only_a_higher_version_is_an_update() {
        assert_eq!(state_of("1.2.1", "1.3.0"), available("1.3.0"));
        assert_eq!(state_of("1.9.0", "1.10.0"), available("1.10.0"));
        assert_eq!(state_of("1.2.1", "1.2.1"), ToolState::Current);
        assert_eq!(state_of("1.2.0", "1.2"), ToolState::Current);
        assert_eq!(state_of("2.0.0", "1.9.9"), ToolState::Current);
    }

    #[test]
    fn a_version_that_is_known_is_not_asked_for_again() {
        let files = Arc::new(MemoryFileSystem::new());
        let kept = sources(&files);
        let source = repository("rtk-ai/rtk");
        kept.latest
            .lock()
            .unwrap()
            .insert(source.clone(), "1.3.0".to_string());

        let state = kept.state(&source, "1.2.1");

        assert_eq!(state, available("1.3.0"));
    }
}
