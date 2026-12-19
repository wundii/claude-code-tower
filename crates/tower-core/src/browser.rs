//! Which browser a link opens in, and in which of its profiles: one for all links, and
//! others for the domains the user names (spec 0024). Without a choice the desktop decides.

use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;

use crate::file_system::FileSystem;
use crate::programs::Programs;

/// The program of the desktop that opens an address with the user's browser.
const DESKTOP: &str = "xdg-open";

/// The terminals of KDE and GNOME, the first one there counts, each with the option that
/// tells it which folder to begin in.
const TERMINALS: [(&str, &str); 4] = [
    ("konsole", "--workdir"),
    ("ptyxis", "--working-directory"),
    ("gnome-terminal", "--working-directory"),
    ("kgx", "--working-directory"),
];

/// How a browser names its profiles and is told which one to take.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Family {
    Chromium,
    Firefox,
}

/// A browser Tower knows how to start with a profile.
struct Known {
    id: &'static str,
    name: &'static str,
    family: Family,
    /// The names its program may have; the first one there counts.
    programs: &'static [&'static str],
    /// Where its profiles are listed, from the home folder on; the first one there counts.
    profile_files: &'static [&'static str],
}

const KNOWN: [Known; 5] = [
    Known {
        id: "chrome",
        name: "Google Chrome",
        family: Family::Chromium,
        programs: &["google-chrome", "google-chrome-stable"],
        profile_files: &[".config/google-chrome/Local State"],
    },
    Known {
        id: "chromium",
        name: "Chromium",
        family: Family::Chromium,
        programs: &["chromium", "chromium-browser"],
        profile_files: &[
            "snap/chromium/common/chromium/Local State",
            ".config/chromium/Local State",
        ],
    },
    Known {
        id: "edge",
        name: "Microsoft Edge",
        family: Family::Chromium,
        programs: &["microsoft-edge", "microsoft-edge-stable"],
        profile_files: &[".config/microsoft-edge/Local State"],
    },
    Known {
        id: "brave",
        name: "Brave",
        family: Family::Chromium,
        programs: &["brave-browser", "brave"],
        profile_files: &[".config/BraveSoftware/Brave-Browser/Local State"],
    },
    Known {
        id: "firefox",
        name: "Firefox",
        family: Family::Firefox,
        programs: &["firefox"],
        profile_files: &[
            "snap/firefox/common/.mozilla/firefox/profiles.ini",
            ".mozilla/firefox/profiles.ini",
            ".config/mozilla/firefox/profiles.ini",
        ],
    },
];

/// A profile of a browser.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BrowserProfile {
    /// What the browser is started with: a folder for Chrome and its kin, a name for Firefox.
    pub id: String,
    /// What the user calls it.
    pub name: String,
}

/// A browser on this machine.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Browser {
    pub id: String,
    pub name: String,
    pub profiles: Vec<BrowserProfile>,
}

/// A domain whose links open in a profile of their own. It stands for its subdomains, too.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DomainProfile {
    pub domain: String,
    pub profile: String,
}

/// What the user set for links, as it lies in its file.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LinkSettings {
    /// `None` leaves every link to the desktop.
    pub browser: Option<String>,
    /// `None` leaves the profile to the browser, which takes the one used last.
    pub profile: Option<String>,
    pub domains: Vec<DomainProfile>,
}

/// What there is to choose from and what is chosen.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LinkSetup {
    pub browsers: Vec<Browser>,
    pub settings: LinkSettings,
}

/// Why the settings were not taken. Nothing has changed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum LinkSettingsError {
    /// What was given as a domain is none.
    NoDomain,
    /// The settings could not be written down.
    NotStored,
}

/// Opens links the way the user set.
pub struct LinkOpener {
    file_system: Arc<dyn FileSystem>,
    programs: Arc<dyn Programs>,
    home: Option<PathBuf>,
    file: PathBuf,
    settings: Mutex<LinkSettings>,
}

impl LinkOpener {
    /// Reads the settings from the file. A missing or broken file means nothing is set.
    pub fn load(
        file_system: Arc<dyn FileSystem>,
        programs: Arc<dyn Programs>,
        home: Option<PathBuf>,
        file: PathBuf,
    ) -> Self {
        let settings = file_system
            .read_text(&file)
            .ok()
            .flatten()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();

        Self {
            file_system,
            programs,
            home,
            file,
            settings: Mutex::new(settings),
        }
    }

    /// The browsers on this machine and what is set.
    pub fn setup(&self) -> LinkSetup {
        LinkSetup {
            browsers: KNOWN
                .iter()
                .filter(|known| self.program(known).is_some())
                .map(|known| Browser {
                    id: known.id.to_string(),
                    name: known.name.to_string(),
                    profiles: self.profiles(known),
                })
                .collect(),
            settings: self.settings().clone(),
        }
    }

    /// Sets how links open from now on. Of a whole address only the domain is kept; of two
    /// entries for one domain the later one counts.
    ///
    /// # Errors
    ///
    /// Fails if a domain is none or the settings cannot be written down.
    pub fn set(&self, wanted: LinkSettings) -> Result<(), LinkSettingsError> {
        let mut domains: Vec<DomainProfile> = Vec::new();
        for entry in wanted.domains {
            let domain = domain_of(&entry.domain).ok_or(LinkSettingsError::NoDomain)?;
            domains.retain(|earlier| earlier.domain != domain);
            domains.push(DomainProfile { domain, ..entry });
        }
        let changed = LinkSettings { domains, ..wanted };

        let text =
            serde_json::to_string_pretty(&changed).map_err(|_| LinkSettingsError::NotStored)?;
        let mut settings = self.settings();
        self.file_system
            .write_text(&self.file, &text)
            .map_err(|_| LinkSettingsError::NotStored)?;
        *settings = changed;
        Ok(())
    }

    /// Opens an address or the path of a page that was checked before. If the chosen browser
    /// is gone or does not start, the desktop opens it.
    ///
    /// # Errors
    ///
    /// Fails if the desktop cannot open it either.
    pub fn open(&self, target: &str) -> io::Result<()> {
        if self.open_as_set(target) {
            return Ok(());
        }
        self.open_with_desktop(target)
    }

    /// Leaves it to the desktop what opens the target.
    ///
    /// # Errors
    ///
    /// Fails if the desktop cannot be asked.
    pub fn open_with_desktop(&self, target: &str) -> io::Result<()> {
        self.programs.start(DESKTOP, &[target.to_string()])
    }

    /// Opens a terminal of the desktop in the folder.
    ///
    /// # Errors
    ///
    /// Fails if none of the known terminals is there or it cannot be started.
    pub fn open_terminal_in(&self, folder: &Path) -> io::Result<()> {
        let (name, option) = TERMINALS
            .iter()
            .find(|(name, _)| self.programs.has(name))
            .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "no known terminal"))?;

        self.programs.start(
            name,
            &[(*option).to_string(), folder.to_string_lossy().into_owned()],
        )
    }

    fn open_as_set(&self, target: &str) -> bool {
        let settings = self.settings().clone();
        let Some(known) = KNOWN
            .iter()
            .find(|known| Some(known.id) == settings.browser.as_deref())
        else {
            return false;
        };
        let Some(program) = self.program(known) else {
            return false;
        };

        // A browser handed a profile it does not have would make a new one.
        let profiles = self.profiles(known);
        let there = |id: &&str| profiles.iter().any(|profile| profile.id == *id);
        let profile = profile_for(&settings, target)
            .filter(there)
            .or_else(|| settings.profile.as_deref().filter(there));

        let mut arguments = match (known.family, profile) {
            (_, None) => Vec::new(),
            (Family::Chromium, Some(id)) => vec![format!("--profile-directory={id}")],
            (Family::Firefox, Some(id)) => vec!["-P".to_string(), id.to_string()],
        };
        arguments.push(target.to_string());
        self.programs.start(program, &arguments).is_ok()
    }

    fn program(&self, known: &Known) -> Option<&'static str> {
        known
            .programs
            .iter()
            .copied()
            .find(|program| self.programs.has(program))
    }

    fn profiles(&self, known: &Known) -> Vec<BrowserProfile> {
        let Some(home) = &self.home else {
            return Vec::new();
        };

        known
            .profile_files
            .iter()
            .filter_map(|file| self.file_system.read_text(&home.join(file)).ok().flatten())
            .map(|text| match known.family {
                Family::Chromium => chromium_profiles(&text),
                Family::Firefox => firefox_profiles(&text),
            })
            .find(|profiles| !profiles.is_empty())
            .unwrap_or_default()
    }

    fn settings(&self) -> MutexGuard<'_, LinkSettings> {
        self.settings.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// The profile of the domain the address lies in. Of several the closest one counts:
/// `gist.github.com` before `github.com`.
fn profile_for<'a>(settings: &'a LinkSettings, address: &str) -> Option<&'a str> {
    // A page is a path and has no domain.
    if address.starts_with('/') {
        return None;
    }
    let host = domain_of(address)?;

    settings
        .domains
        .iter()
        .filter(|entry| {
            host.strip_suffix(&entry.domain)
                .is_some_and(|before| before.is_empty() || before.ends_with('.'))
        })
        .max_by_key(|entry| entry.domain.len())
        .map(|entry| entry.profile.as_str())
}

/// The domain in what the user wrote or in an address, in lower case: `github.com` for
/// `https://GitHub.com/wundii`. `None` if there is none.
fn domain_of(text: &str) -> Option<String> {
    let text = text.trim();
    let rest = text.split_once("://").map_or(text, |(_, rest)| rest);
    // Browsers take a backslash for a slash.
    let place = rest.split(['/', '\\', '?', '#']).next().unwrap_or_default();
    // What stands before an `@` is a user name, not the domain.
    let host = place.rsplit('@').next().unwrap_or_default();
    let host = host.split(':').next().unwrap_or_default();
    let host = host.strip_prefix("*.").unwrap_or(host);
    let host = host.trim_matches('.').to_lowercase();

    let fits = !host.is_empty()
        && host
            .chars()
            .all(|character| character.is_alphanumeric() || matches!(character, '.' | '-' | '_'));
    fits.then_some(host)
}

/// The profiles in the `Local State` of Chrome and its kin: a folder each, with a name. The
/// first one a browser makes comes first.
fn chromium_profiles(text: &str) -> Vec<BrowserProfile> {
    let state: Value = serde_json::from_str(text).unwrap_or_default();
    let Some(folders) = state["profile"]["info_cache"].as_object() else {
        return Vec::new();
    };

    let mut profiles: Vec<BrowserProfile> = folders
        .iter()
        .map(|(folder, about)| BrowserProfile {
            id: folder.clone(),
            name: about["name"]
                .as_str()
                .filter(|name| !name.trim().is_empty())
                .unwrap_or(folder)
                .to_string(),
        })
        .collect();
    // “Profile 10” comes after “Profile 2”.
    profiles.sort_by_key(|profile| {
        (
            profile.id != "Default",
            profile.id.len(),
            profile.id.clone(),
        )
    });
    profiles
}

/// The profiles in the `profiles.ini` of Firefox.
fn firefox_profiles(text: &str) -> Vec<BrowserProfile> {
    let mut profiles = Vec::new();
    let mut in_profile = false;
    for line in text.lines().map(str::trim) {
        if line.starts_with('[') {
            in_profile = line.starts_with("[Profile");
        } else if in_profile && let Some(name) = line.strip_prefix("Name=") {
            profiles.push(BrowserProfile {
                id: name.to_string(),
                name: name.to_string(),
            });
        }
    }
    profiles
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;
    use crate::file_system::MemoryFileSystem;
    use crate::programs::RecordingPrograms;

    const FILE: &str = "/home/me/.config/tower/links.json";
    const LOCAL_STATE: &str = r#"{"profile": {"info_cache": {
        "Profile 10": {"name": "Test"}, "Profile 2": {"name": "Privat"}, "Default": {"name": "Arbeit"}}}}"#;
    const PROFILES_INI: &str =
        "[Install4F]\nDefault=x\n[Profile1]\nName=privat\nPath=a\n[Profile0]\nName=arbeit\n";

    struct Setup {
        files: Arc<MemoryFileSystem>,
        programs: Arc<RecordingPrograms>,
        links: LinkOpener,
    }

    fn setup(installed: &[&str]) -> Setup {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file("/home/me/.config/google-chrome/Local State", LOCAL_STATE);
        files.add_file("/home/me/.mozilla/firefox/profiles.ini", PROFILES_INI);
        let programs = Arc::new(RecordingPrograms::with(installed));
        let links = load(&files, &programs);

        Setup {
            files,
            programs,
            links,
        }
    }

    fn load(files: &Arc<MemoryFileSystem>, programs: &Arc<RecordingPrograms>) -> LinkOpener {
        LinkOpener::load(
            files.clone(),
            programs.clone(),
            Some(PathBuf::from("/home/me")),
            PathBuf::from(FILE),
        )
    }

    fn settings(browser: &str, profile: Option<&str>, domains: &[(&str, &str)]) -> LinkSettings {
        LinkSettings {
            browser: Some(browser.to_string()),
            profile: profile.map(str::to_string),
            domains: domains
                .iter()
                .map(|(domain, profile)| DomainProfile {
                    domain: (*domain).to_string(),
                    profile: (*profile).to_string(),
                })
                .collect(),
        }
    }

    #[test]
    fn offers_the_installed_browsers_with_their_profiles() {
        let setup = setup(&["google-chrome-stable", "firefox"]).links.setup();

        let seen: Vec<(&str, Vec<&str>)> = setup
            .browsers
            .iter()
            .map(|browser| {
                let names = browser.profiles.iter().map(|profile| profile.name.as_str());
                (browser.id.as_str(), names.collect())
            })
            .collect();
        assert_eq!(
            seen,
            [
                ("chrome", vec!["Arbeit", "Privat", "Test"]),
                ("firefox", vec!["privat", "arbeit"]),
            ]
        );
    }

    #[test]
    fn opens_the_first_known_terminal_in_the_folder() {
        let setup = setup(&["gnome-terminal", "konsole"]);

        setup
            .links
            .open_terminal_in(Path::new("/work/tower"))
            .unwrap();

        assert_eq!(setup.programs.started(), ["konsole --workdir /work/tower"]);
    }

    #[test]
    fn says_so_when_there_is_no_terminal_it_knows() {
        let setup = setup(&[DESKTOP]);

        let opened = setup.links.open_terminal_in(Path::new("/work/tower"));

        assert_eq!(opened.unwrap_err().kind(), io::ErrorKind::NotFound);
        assert_eq!(setup.programs.started(), Vec::<String>::new());
    }

    #[test]
    fn leaves_a_link_to_the_desktop_until_a_browser_is_set() {
        let setup = setup(&[DESKTOP, "google-chrome"]);

        setup.links.open("https://example.org").unwrap();

        assert_eq!(setup.programs.started(), ["xdg-open https://example.org"]);
    }

    #[test]
    fn a_domain_and_its_subdomains_open_in_their_own_profile() {
        let setup = setup(&["google-chrome"]);
        setup
            .links
            .set(settings(
                "chrome",
                Some("Default"),
                &[
                    ("https://GitHub.com/wundii", "Profile 2"),
                    ("gist.github.com", "Profile 10"),
                ],
            ))
            .unwrap();

        for address in [
            "https://example.org",
            "https://github.com/a?b=c",
            "https://api.github.com:443",
            "https://gist.github.com/x",
            "https://notgithub.com",
            "https://github.com@example.org/",
            "/work/github.com/index.html",
        ] {
            setup.links.open(address).unwrap();
        }

        let profiles: Vec<String> = setup
            .programs
            .started()
            .iter()
            .filter_map(|start| {
                let rest = start.strip_prefix("google-chrome --profile-directory=")?;
                Some(rest.rsplit_once(' ')?.0.to_string())
            })
            .collect();
        assert_eq!(
            profiles,
            [
                "Default",
                "Profile 2",
                "Profile 2",
                "Profile 10",
                "Default",
                "Default",
                "Default"
            ]
        );
    }

    #[test]
    fn firefox_is_told_the_profile_its_way() {
        let setup = setup(&["firefox"]);
        setup
            .links
            .set(settings("firefox", Some("arbeit"), &[]))
            .unwrap();

        setup.links.open("https://example.org").unwrap();

        assert_eq!(
            setup.programs.started(),
            ["firefox -P arbeit https://example.org"]
        );
    }

    #[test]
    fn a_profile_that_is_gone_is_not_made_anew() {
        let setup = setup(&["google-chrome"]);
        setup
            .links
            .set(settings(
                "chrome",
                Some("Profile 7"),
                &[("a.org", "Profile 8")],
            ))
            .unwrap();

        setup.links.open("https://a.org").unwrap();

        assert_eq!(setup.programs.started(), ["google-chrome https://a.org"]);
    }

    #[test]
    fn a_browser_that_is_gone_leaves_the_link_to_the_desktop() {
        let setup = setup(&[DESKTOP]);
        setup
            .links
            .set(settings("chrome", Some("Default"), &[]))
            .unwrap();

        setup.links.open("https://example.org").unwrap();

        assert_eq!(setup.programs.started(), ["xdg-open https://example.org"]);
    }

    #[test]
    fn the_settings_are_kept_for_the_next_start() {
        let setup = setup(&["google-chrome"]);
        let wanted = settings("chrome", None, &[("github.com", "Profile 2")]);
        setup.links.set(wanted.clone()).unwrap();

        let again = load(&setup.files, &setup.programs);

        assert_eq!(again.setup().settings, wanted);
    }

    #[test]
    fn the_later_entry_of_a_domain_counts() {
        let setup = setup(&[]);
        let twice = [("a.org", "Default"), ("*.A.org", "Profile 2")];

        setup.links.set(settings("chrome", None, &twice)).unwrap();

        assert_eq!(
            setup.links.setup().settings.domains,
            settings("", None, &[("a.org", "Profile 2")]).domains
        );
    }

    #[test]
    fn what_is_no_domain_is_refused_and_changes_nothing() {
        let setup = setup(&[]);

        for text in ["", "  ", "https://", "git hub.com"] {
            let set = setup.links.set(settings("chrome", None, &[(text, "x")]));
            assert_eq!(set, Err(LinkSettingsError::NoDomain), "{text}");
        }

        assert_eq!(setup.links.setup().settings, LinkSettings::default());
        assert_eq!(setup.files.read_text(Path::new(FILE)).unwrap(), None);
    }
}
