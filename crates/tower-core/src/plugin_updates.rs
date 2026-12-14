//! Whether the plugins of Claude Code are up to date (spec 0020). Tower lets Claude Code
//! refresh the catalogs of its marketplaces, then compares what is installed with what the
//! catalogs offer. It installs and updates nothing itself.

use std::cell::RefCell;
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::Value;
use specta::Type;

use crate::file_system::FileSystem;

/// Where Claude Code keeps what it knows about plugins, below its config folder.
const PLUGINS_FOLDER: &str = "plugins";
const INSTALLED_FILE: &str = "installed_plugins.json";
const MARKETPLACES_FILE: &str = "known_marketplaces.json";
/// Where a marketplace tells its plugins, and a plugin its version.
const CATALOG_FILE: &str = ".claude-plugin/marketplace.json";
const PLUGIN_FILE: &str = ".claude-plugin/plugin.json";
/// How long Claude Code may take to refresh the catalog of one marketplace.
const REFRESH_LIMIT: Duration = Duration::from_secs(30);
/// How long one question to the repository of a plugin may take.
const REMOTE_LIMIT: Duration = Duration::from_secs(10);

/// What the check found about all installed plugins.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PluginCheck {
    /// The installed plugins: those with an update first, then by name.
    pub plugins: Vec<PluginVersion>,
    /// The marketplaces whose catalog could not be refreshed (offline, host not reachable,
    /// no `claude`), by name. Their plugins are compared with what was known before.
    pub unreachable: Vec<String>,
}

/// One installed plugin and how it stands.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PluginVersion {
    /// How Claude Code names it: `name@marketplace`.
    pub id: String,
    pub name: String,
    pub marketplace: String,
    /// The installed version.
    pub version: String,
    pub state: PluginState,
}

/// How an installed plugin stands against what its marketplace offers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum PluginState {
    /// Nothing newer is offered.
    Current,
    /// Something newer is offered.
    #[serde(rename_all = "camelCase")]
    Available {
        /// The newer version, if the marketplace names one.
        version: Option<String>,
        /// The command that updates the plugin.
        command: String,
    },
    /// It cannot be told: the marketplace is gone, or names neither version nor repository.
    Unknown,
}

/// Refreshes the catalogs and compares. `None` if Claude Code has no plugins installed or
/// what it keeps about them cannot be read.
pub fn check(file_system: &dyn FileSystem, claude_folder: &Path) -> Option<PluginCheck> {
    let folder = claude_folder.join(PLUGINS_FOLDER);
    // Without installed plugins there is nothing to refresh the catalogs for.
    let installed = installed(file_system, &folder)?;
    let marketplaces = json(file_system, &folder.join(MARKETPLACES_FILE)).unwrap_or(Value::Null);
    let unreachable = refresh(&used_marketplaces(&installed));

    // A host that did not answer is not asked again: each question would wait in vain.
    let silent: RefCell<Vec<String>> = RefCell::new(
        unreachable
            .iter()
            .filter_map(|name| marketplaces[name]["source"]["url"].as_str())
            .filter_map(host)
            .map(str::to_string)
            .collect(),
    );
    let remote = |address: &str, reference: Option<&str>| {
        let host = host(address);
        if host.is_some_and(|host| silent.borrow().iter().any(|silent| silent == host)) {
            return None;
        }
        let head = remote_head(address, reference);
        if let (None, Some(host)) = (&head, host) {
            silent.borrow_mut().push(host.to_string());
        }

        head
    };
    let plugins = versions(file_system, &folder, &remote)?;

    Some(PluginCheck {
        plugins,
        unreachable,
    })
}

/// The marketplaces the installed plugins come from, each once, by name.
fn used_marketplaces(installed: &serde_json::Map<String, Value>) -> Vec<String> {
    let mut names: Vec<String> = installed
        .keys()
        .filter_map(|id| id.split_once('@'))
        .map(|(_, marketplace)| marketplace.to_string())
        .collect();
    names.sort();
    names.dedup();

    names
}

/// The host of the address of a repository: `host` in `git@host:path` and in
/// `https://host/path`.
fn host(address: &str) -> Option<&str> {
    let rest = match address.split_once("://") {
        Some((_, rest)) => rest.split('/').next()?,
        None => address.split(':').next()?,
    };
    let host = rest.rsplit('@').next()?;

    (!host.is_empty()).then_some(host)
}

/// The installed plugins with their state, read below `folder` (the plugins folder of
/// Claude Code). `remote_head` tells the newest commit of a repository at a ref, if it can.
/// `None` if nothing is installed or the files are not understood.
pub fn versions(
    file_system: &dyn FileSystem,
    folder: &Path,
    remote_head: &dyn Fn(&str, Option<&str>) -> Option<String>,
) -> Option<Vec<PluginVersion>> {
    let installed = installed(file_system, folder)?;
    let marketplaces = json(file_system, &folder.join(MARKETPLACES_FILE)).unwrap_or(Value::Null);

    let mut plugins: Vec<PluginVersion> = installed
        .iter()
        .filter_map(|(id, entries)| {
            let (name, marketplace) = id.split_once('@')?;
            let entry = entries.as_array()?.first()?;
            let version = entry["version"].as_str().unwrap_or_default();
            let location = marketplaces[marketplace]["installLocation"]
                .as_str()
                .map(PathBuf::from);
            let state = location.map_or(PluginState::Unknown, |location| {
                state(file_system, &location, id, name, entry, remote_head)
            });

            Some(PluginVersion {
                id: id.clone(),
                name: name.to_string(),
                marketplace: marketplace.to_string(),
                version: version.to_string(),
                state,
            })
        })
        .collect();
    plugins.sort_by(|a, b| {
        let waits = |plugin: &PluginVersion| !matches!(plugin.state, PluginState::Available { .. });

        (waits(a), &a.id).cmp(&(waits(b), &b.id))
    });

    Some(plugins)
}

/// What Claude Code has installed, by id. `None` if that is nothing.
fn installed(
    file_system: &dyn FileSystem,
    folder: &Path,
) -> Option<serde_json::Map<String, Value>> {
    let file = json(file_system, &folder.join(INSTALLED_FILE))?;
    let plugins = file["plugins"].as_object()?;

    (!plugins.is_empty()).then(|| plugins.clone())
}

fn json(file_system: &dyn FileSystem, path: &Path) -> Option<Value> {
    serde_json::from_str(&file_system.read_text(path).ok()??).ok()
}

/// How one plugin stands against the catalog of its marketplace at `location`.
fn state(
    file_system: &dyn FileSystem,
    location: &Path,
    id: &str,
    name: &str,
    installed: &Value,
    remote_head: &dyn Fn(&str, Option<&str>) -> Option<String>,
) -> PluginState {
    let Some(catalog) = json(file_system, &location.join(CATALOG_FILE)) else {
        return PluginState::Unknown;
    };
    let Some(offer) = catalog["plugins"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|plugin| plugin["name"].as_str() == Some(name))
    else {
        return PluginState::Unknown;
    };
    let version = installed["version"].as_str().unwrap_or_default();
    let available = |version: Option<String>| PluginState::Available {
        version,
        command: format!("claude plugin update {id}"),
    };

    // A plugin that lies in the marketplace itself tells its version there.
    if let Some(path) = offer["source"].as_str() {
        let own = json(file_system, &location.join(path).join(PLUGIN_FILE));
        let offered = own
            .as_ref()
            .and_then(|plugin| plugin["version"].as_str())
            .or_else(|| offer["version"].as_str());

        return match offered {
            None => PluginState::Unknown,
            // Versions that are not three numbers are only told apart.
            Some(offered) if newer(offered, version).unwrap_or(offered != version) => {
                available(Some(offered.to_string()))
            }
            Some(_) => PluginState::Current,
        };
    }

    // A plugin with a repository of its own: the catalog may name its version, but need not
    // keep up with it. Where it does not help, the newest commit of the repository tells.
    if let Some(offered) = offer["version"].as_str() {
        match newer(offered, version) {
            Some(true) => return available(Some(offered.to_string())),
            _ if offered == version => return PluginState::Current,
            _ => {}
        }
    }
    let source = &offer["source"];
    let address = match source["source"].as_str() {
        Some("url" | "git") => source["url"].as_str().map(str::to_string),
        Some("github") => source["repo"]
            .as_str()
            .map(|repo| format!("https://github.com/{repo}.git")),
        _ => None,
    };
    let (Some(address), Some(commit)) = (address, installed["gitCommitSha"].as_str()) else {
        return PluginState::Unknown;
    };

    match remote_head(&address, source["ref"].as_str()) {
        Some(head) if head == commit => PluginState::Current,
        Some(_) => available(None),
        None => PluginState::Unknown,
    }
}

/// Whether the version `offered` is newer than `installed`. `None` if one of them is not
/// three numbers.
fn newer(offered: &str, installed: &str) -> Option<bool> {
    Some(numbers(offered)? > numbers(installed)?)
}

/// The three numbers of a version. What follows them (`-rc.1`) is left out.
fn numbers(version: &str) -> Option<(u32, u32, u32)> {
    let plain = version.split(['-', '+']).next()?;
    let mut parts = plain.split('.').map(str::parse::<u32>);
    let numbers = (
        parts.next()?.ok()?,
        parts.next()?.ok()?,
        parts.next()?.ok()?,
    );

    parts.next().is_none().then_some(numbers)
}

/// Lets Claude Code refresh the catalog of each of the marketplaces, all at once: one that
/// does not answer must not hold up the others. Tells which could not be refreshed.
fn refresh(marketplaces: &[String]) -> Vec<String> {
    thread::scope(|scope| {
        let runs: Vec<_> = marketplaces
            .iter()
            .map(|name| {
                scope.spawn(move || {
                    let mut command = Command::new("claude");
                    command.args(["plugin", "marketplace", "update", name]);

                    run(command, REFRESH_LIMIT).is_some()
                })
            })
            .collect();

        marketplaces
            .iter()
            .zip(runs)
            .filter_map(|(name, run)| (!matches!(run.join(), Ok(true))).then(|| name.clone()))
            .collect()
    })
}

/// The newest commit of the repository at `address`, at `reference` or its default branch.
fn remote_head(address: &str, reference: Option<&str>) -> Option<String> {
    let mut command = Command::new("git");
    command.args(["ls-remote", "--", address, reference.unwrap_or("HEAD")]);

    let output = run(command, REMOTE_LIMIT)?;
    let commit = output.split_whitespace().next()?;

    (commit.len() >= 40).then(|| commit.to_string())
}

/// Runs a command that must not ask the user anything, for at most `limit`. Its output if
/// it ended well in time. A command that takes longer is stopped together with everything
/// it started (it runs in a process group of its own).
fn run(mut command: Command, limit: Duration) -> Option<String> {
    let mut child = command
        .env("GIT_TERMINAL_PROMPT", "0")
        .env(
            "GIT_SSH_COMMAND",
            "ssh -o BatchMode=yes -o ConnectTimeout=8",
        )
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .process_group(0)
        .spawn()
        .ok()?;
    // Read beside the wait: a command that writes much must not stall on a full pipe.
    let mut stdout = child.stdout.take()?;
    let reader = thread::spawn(move || {
        let mut text = String::new();
        std::io::Read::read_to_string(&mut stdout, &mut text).ok();

        text
    });
    let deadline = Instant::now() + limit;

    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                return status.success().then(|| reader.join().ok()).flatten();
            }
            Ok(None) if Instant::now() < deadline => thread::sleep(Duration::from_millis(100)),
            _ => {
                // The whole group: a program the command started (ssh) would otherwise live
                // on. The reader is not waited for, in case something still holds the pipe.
                Command::new("kill")
                    .args(["-KILL", "--", &format!("-{}", child.id())])
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .status()
                    .ok();
                child.kill().ok();
                child.wait().ok();

                return None;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_command_that_takes_too_long_is_stopped_with_what_it_started() {
        let mut command = Command::new("sh");
        // The inner sleep keeps the pipe open; the run must not wait for it.
        command.args(["-c", "sleep 30 & sleep 30"]);
        let started = Instant::now();

        assert_eq!(run(command, Duration::from_millis(300)), None);
        assert!(started.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn a_command_that_ends_well_gives_its_output() {
        let mut command = Command::new("sh");
        command.args(["-c", "echo done"]);

        assert_eq!(
            run(command, Duration::from_secs(5)),
            Some("done\n".to_string())
        );
    }

    #[test]
    fn the_host_of_a_repository_is_told_from_both_kinds_of_address() {
        assert_eq!(
            host("git@git.example.org:team/plugin.git"),
            Some("git.example.org")
        );
        assert_eq!(host("https://github.com/me/plugin.git"), Some("github.com"));
        assert_eq!(
            host("ssh://git@git.example.org/team/plugin.git"),
            Some("git.example.org")
        );
    }

    #[test]
    fn each_marketplace_of_the_installed_plugins_is_refreshed_once() {
        let installed = serde_json::json!({"a@two": [], "b@one": [], "c@two": [], "odd": []});

        assert_eq!(
            used_marketplaces(installed.as_object().expect("an object")),
            vec!["one".to_string(), "two".to_string()]
        );
    }
    use crate::file_system::MemoryFileSystem;

    const FOLDER: &str = "/home/me/.claude/plugins";
    const COMMIT: &str = "3eea985221721e4186717b7f29dd45aab99efd55";
    const OTHER: &str = "0000985221721e4186717b7f29dd45aab99efd55";

    /// One marketplace `market` with the given catalog entries and installed plugins.
    fn files(offers: &Value, installed: &Value) -> MemoryFileSystem {
        let file_system = MemoryFileSystem::new();
        file_system.add_file(
            format!("{FOLDER}/{INSTALLED_FILE}"),
            &serde_json::json!({"version": 2, "plugins": installed}).to_string(),
        );
        file_system.add_file(
            format!("{FOLDER}/{MARKETPLACES_FILE}"),
            &serde_json::json!({"market": {"installLocation": format!("{FOLDER}/marketplaces/market")}})
                .to_string(),
        );
        file_system.add_file(
            format!("{FOLDER}/marketplaces/market/{CATALOG_FILE}"),
            &serde_json::json!({"plugins": offers}).to_string(),
        );

        file_system
    }

    fn one(version: &str) -> Value {
        serde_json::json!([{"version": version, "gitCommitSha": COMMIT}])
    }

    fn no_remote(_: &str, _: Option<&str>) -> Option<String> {
        None
    }

    fn states(
        file_system: &MemoryFileSystem,
        remote: &dyn Fn(&str, Option<&str>) -> Option<String>,
    ) -> Vec<(String, PluginState)> {
        versions(file_system, Path::new(FOLDER), remote)
            .expect("plugins are installed")
            .into_iter()
            .map(|plugin| (plugin.id, plugin.state))
            .collect()
    }

    fn available(id: &str, version: Option<&str>) -> PluginState {
        PluginState::Available {
            version: version.map(str::to_string),
            command: format!("claude plugin update {id}"),
        }
    }

    #[test]
    fn a_plugin_inside_its_marketplace_is_compared_by_the_version_it_tells_there() {
        let file_system = files(
            &serde_json::json!([
                {"name": "old", "source": "./plugins/old"},
                {"name": "same", "source": "./plugins/same"},
            ]),
            &serde_json::json!({"same@market": one("1.4.0"), "old@market": one("1.4.0")}),
        );
        for (name, version) in [("old", "1.10.0"), ("same", "1.4.0")] {
            file_system.add_file(
                format!("{FOLDER}/marketplaces/market/plugins/{name}/{PLUGIN_FILE}"),
                &serde_json::json!({"version": version}).to_string(),
            );
        }

        assert_eq!(
            states(&file_system, &no_remote),
            vec![
                (
                    "old@market".to_string(),
                    available("old@market", Some("1.10.0"))
                ),
                ("same@market".to_string(), PluginState::Current),
            ]
        );
    }

    #[test]
    fn a_plugin_is_told_with_its_name_marketplace_and_installed_version() {
        let file_system = files(
            &serde_json::json!([{"name": "tool", "source": "./", "version": "2.0.0"}]),
            &serde_json::json!({"tool@market": one("2.0.0")}),
        );

        assert_eq!(
            versions(&file_system, Path::new(FOLDER), &no_remote),
            Some(vec![PluginVersion {
                id: "tool@market".to_string(),
                name: "tool".to_string(),
                marketplace: "market".to_string(),
                version: "2.0.0".to_string(),
                state: PluginState::Current,
            }])
        );
    }

    #[test]
    fn a_plugin_with_its_own_repository_is_compared_by_its_newest_commit() {
        let offers = serde_json::json!([
            {"name": "moved", "source": {"source": "url", "url": "git@host:moved.git"}, "version": "0.1.0"},
            {"name": "still", "source": {"source": "github", "repo": "me/still", "ref": "stable"}},
            {"name": "silent", "source": {"source": "url", "url": "git@host:silent.git"}},
        ]);
        let file_system = files(
            &offers,
            &serde_json::json!({
                "moved@market": one("3.6.0"),
                "still@market": one("1.0.0"),
                "silent@market": one("1.0.0"),
            }),
        );
        let remote = |address: &str, reference: Option<&str>| match (address, reference) {
            ("git@host:moved.git", None) => Some(OTHER.to_string()),
            ("https://github.com/me/still.git", Some("stable")) => Some(COMMIT.to_string()),
            _ => None,
        };

        assert_eq!(
            states(&file_system, &remote),
            vec![
                ("moved@market".to_string(), available("moved@market", None)),
                ("silent@market".to_string(), PluginState::Unknown),
                ("still@market".to_string(), PluginState::Current),
            ]
        );
    }

    #[test]
    fn the_version_of_the_catalog_settles_it_where_it_is_newer_or_the_same() {
        let offers = serde_json::json!([
            {"name": "newer", "source": {"source": "url", "url": "git@host:newer.git"}, "version": "1.3.0"},
            {"name": "same", "source": {"source": "url", "url": "git@host:same.git"}, "version": "1.2.0"},
        ]);
        let file_system = files(
            &offers,
            &serde_json::json!({"newer@market": one("1.2.0"), "same@market": one("1.2.0")}),
        );
        let asked = |_: &str, _: Option<&str>| -> Option<String> { panic!("no question needed") };

        assert_eq!(
            states(&file_system, &asked),
            vec![
                (
                    "newer@market".to_string(),
                    available("newer@market", Some("1.3.0"))
                ),
                ("same@market".to_string(), PluginState::Current),
            ]
        );
    }

    #[test]
    fn a_plugin_whose_marketplace_or_offer_is_gone_stands_as_unknown() {
        let file_system = files(
            &serde_json::json!([]),
            &serde_json::json!({"gone@market": one("1.0.0"), "lost@elsewhere": one("1.0.0")}),
        );

        assert_eq!(
            states(&file_system, &no_remote),
            vec![
                ("gone@market".to_string(), PluginState::Unknown),
                ("lost@elsewhere".to_string(), PluginState::Unknown),
            ]
        );
    }

    #[test]
    fn without_installed_plugins_there_is_nothing_to_tell() {
        let none = files(&serde_json::json!([]), &serde_json::json!({}));
        let broken = MemoryFileSystem::new();
        broken.add_file(format!("{FOLDER}/{INSTALLED_FILE}"), "<html>");

        assert_eq!(versions(&none, Path::new(FOLDER), &no_remote), None);
        assert_eq!(versions(&broken, Path::new(FOLDER), &no_remote), None);
        assert_eq!(
            versions(&MemoryFileSystem::new(), Path::new(FOLDER), &no_remote),
            None
        );
    }
}
