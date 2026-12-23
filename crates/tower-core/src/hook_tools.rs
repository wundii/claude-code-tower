//! The tools that hang in the hooks of Claude Code (spec 0046). Tower reads the hooks the user
//! wrote into the settings of Claude Code, tells which program each of them starts and asks
//! that program for its version. It changes no hook and starts no script.

use std::path::{Path, PathBuf};
use std::thread;
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use specta::Type;

use crate::file_system::FileSystem;
use crate::git_process::{GitEnding, run_program};
use crate::hook_sources::{HookSources, ToolSource, ToolState, page_of, release_page_of};
use crate::programs::find_program;

/// The files of Claude Code's config folder in which the user sets hooks.
const SETTINGS_FILES: [&str; 2] = ["settings.json", "settings.local.json"];
/// The kind of hook that starts a command.
const COMMAND_HOOK: &str = "command";
/// Programs that run a script: the tool is then the script, not the program.
const INTERPRETERS: [&str; 11] = [
    "sh", "bash", "zsh", "python", "python3", "node", "bun", "deno", "ruby", "perl", "php",
];
/// After these options an interpreter gets its code in the command itself, not from a script.
const INLINE_CODE: [&str; 2] = ["-c", "-e"];
/// How a program is asked for its version.
const VERSION_ARGUMENT: &str = "--version";
/// How long a program may take to tell its version.
const VERSION_LIMIT: Duration = Duration::from_secs(5);

/// One tool that hooks of Claude Code start.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HookTool {
    /// Its file name, without a folder.
    pub name: String,
    /// Where it lies. `None` if it is not found.
    pub path: Option<String>,
    /// The version it tells of itself. `None` if it tells none or is a script.
    pub version: Option<String>,
    /// The hooks it hangs in, in the order of their events.
    pub uses: Vec<HookUse>,
    /// Where it comes from. `None` if that cannot be told and the user named no repository.
    pub source: Option<ToolSource>,
    /// The page that shows its source, e.g. its repository at GitHub.
    pub source_page: Option<String>,
    /// The page that shows the newest version of its source.
    pub release_page: Option<String>,
    /// Whether its source has a newer version.
    pub state: ToolState,
}

/// One hook: when Claude Code runs it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HookUse {
    /// The event, e.g. `PreToolUse`.
    pub event: String,
    /// What the event must concern, e.g. the tool `Bash`. `None` if the hook runs always.
    pub matcher: Option<String>,
}

/// What the command of a hook starts.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Called {
    /// The program or script as the command names it, with the home folder filled in.
    pub written: String,
    /// It is a script that an interpreter runs.
    pub script: bool,
}

/// A tool before it was asked for its version.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FoundTool {
    pub name: String,
    pub path: Option<PathBuf>,
    pub script: bool,
    pub uses: Vec<HookUse>,
}

/// The tools in the hooks of the settings below `claude_folder`, each with its version and
/// whether its source has a newer one, by name. Asks every program and source, all at once,
/// so it takes a moment.
pub fn read(
    file_system: &dyn FileSystem,
    claude_folder: &Path,
    home: Option<&Path>,
    sources: &HookSources,
) -> Vec<HookTool> {
    let found = tools(&hooks(file_system, claude_folder), home, &find_program);

    thread::scope(|scope| {
        let asked: Vec<_> = found
            .iter()
            .map(|tool| scope.spawn(move || looked_at(tool, sources)))
            .collect();

        asked
            .into_iter()
            .filter_map(|tool| tool.join().ok())
            .collect()
    })
}

/// The tool with what it and its source tell. A script is asked nothing: it is not started.
fn looked_at(tool: &FoundTool, sources: &HookSources) -> HookTool {
    let program = tool.path.as_deref().filter(|_| !tool.script);
    let version = program.and_then(version_of);
    let source = program.and_then(|path| sources.of(&tool.name, path));
    let state = match (&source, &version) {
        (Some(source), Some(version)) => sources.state(source, version),
        _ => ToolState::Unknown,
    };

    HookTool {
        name: tool.name.clone(),
        path: tool
            .path
            .as_ref()
            .map(|path| path.to_string_lossy().into_owned()),
        version,
        uses: tool.uses.clone(),
        source_page: source.as_ref().and_then(page_of),
        release_page: source.as_ref().and_then(release_page_of),
        source,
        state,
    }
}

/// Every hook that starts a command, with that command. A settings file that is missing or
/// cannot be read has none.
pub fn hooks(file_system: &dyn FileSystem, claude_folder: &Path) -> Vec<(String, HookUse)> {
    let mut hooks = Vec::new();

    for file in SETTINGS_FILES {
        let settings = file_system
            .read_text(&claude_folder.join(file))
            .ok()
            .flatten()
            .and_then(|text| serde_json::from_str::<Value>(&text).ok());
        let Some(events) = settings
            .as_ref()
            .and_then(|settings| settings["hooks"].as_object())
        else {
            continue;
        };

        for (event, groups) in events {
            for group in groups.as_array().into_iter().flatten() {
                let matcher = group["matcher"]
                    .as_str()
                    .filter(|matcher| !matcher.is_empty());

                for hook in group["hooks"].as_array().into_iter().flatten() {
                    let Some(command) = hook["command"].as_str() else {
                        continue;
                    };
                    if hook["type"].as_str() != Some(COMMAND_HOOK) {
                        continue;
                    }

                    hooks.push((
                        command.to_string(),
                        HookUse {
                            event: event.clone(),
                            matcher: matcher.map(str::to_string),
                        },
                    ));
                }
            }
        }
    }

    hooks
}

/// The tools these hooks start, each once with all its hooks, by name. `find` tells where a
/// program or script lies.
pub fn tools(
    hooks: &[(String, HookUse)],
    home: Option<&Path>,
    find: &dyn Fn(&str) -> Option<PathBuf>,
) -> Vec<FoundTool> {
    let mut tools: Vec<(String, FoundTool)> = Vec::new();

    for (command, hook) in hooks {
        let Some(called) = called(command, home) else {
            continue;
        };
        let known = tools
            .iter_mut()
            .find(|(written, _)| *written == called.written);
        if let Some((_, tool)) = known {
            if !tool.uses.contains(hook) {
                tool.uses.push(hook.clone());
            }
            continue;
        }

        let tool = FoundTool {
            name: file_name(&called.written),
            path: find(&called.written),
            script: called.script,
            uses: vec![hook.clone()],
        };
        tools.push((called.written, tool));
    }

    let mut tools: Vec<FoundTool> = tools.into_iter().map(|(_, tool)| tool).collect();
    tools.sort_by_key(|tool| tool.name.to_lowercase());
    tools
}

/// What a command starts: its first word after variables set for it, or the script behind an
/// interpreter. `None` for a command without a word.
pub fn called(command: &str, home: Option<&Path>) -> Option<Called> {
    let mut words = command
        .split_whitespace()
        .map(|word| word.trim_matches(['"', '\'']))
        .skip_while(|word| sets_variable(word));
    let program = words.next().filter(|word| !word.is_empty())?;

    if INTERPRETERS.contains(&file_name(program).as_str()) {
        let script = words
            .take_while(|word| !INLINE_CODE.contains(word))
            .find(|word| !word.starts_with('-'));
        if let Some(script) = script {
            return Some(Called {
                written: at_home(script, home),
                script: true,
            });
        }
    }

    Some(Called {
        written: at_home(program, home),
        script: false,
    })
}

/// The first version number in what a program printed: numbers with dots between them, as in
/// `rtk 1.2.1` or `GNU bash, Version 5.3.9(1)-release`.
pub fn version_in(output: &str) -> Option<String> {
    output.split_whitespace().find_map(|word| {
        let word = word.trim_start_matches(['v', 'V', '(']);
        let end = word
            .find(|letter: char| !letter.is_ascii_digit() && letter != '.')
            .unwrap_or(word.len());
        let number = word[..end].trim_end_matches('.');
        let starts_with_digit = number.starts_with(|letter: char| letter.is_ascii_digit());

        (starts_with_digit && number.contains('.')).then(|| number.to_string())
    })
}

/// Whether a word of a command sets a variable for it, like `LANG=C`.
fn sets_variable(word: &str) -> bool {
    word.split_once('=').is_some_and(|(name, _)| {
        !name.is_empty()
            && name
                .chars()
                .all(|letter| letter.is_ascii_alphanumeric() || letter == '_')
    })
}

/// The path with the home folder in place of `~` or `$HOME` at its start.
fn at_home(path: &str, home: Option<&Path>) -> String {
    let rest = ["~/", "$HOME/", "${HOME}/"]
        .iter()
        .find_map(|start| path.strip_prefix(start));

    match (rest, home) {
        (Some(rest), Some(home)) => home.join(rest).to_string_lossy().into_owned(),
        _ => path.to_string(),
    }
}

fn file_name(path: &str) -> String {
    path.rsplit('/').next().unwrap_or(path).to_string()
}

/// The version the program at `path` tells of itself. `None` if it does not answer in time,
/// ends with an error or names no version.
fn version_of(path: &Path) -> Option<String> {
    let program = path.to_string_lossy();
    let run = run_program(&program, &[VERSION_ARGUMENT.to_string()], VERSION_LIMIT).ok()?;
    if run.ending != GitEnding::Succeeded {
        return None;
    }

    version_in(&run.stdout).or_else(|| version_in(&run.stderr))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::file_system::MemoryFileSystem;

    const HOME: &str = "/home/me";

    fn hook(event: &str, matcher: Option<&str>) -> HookUse {
        HookUse {
            event: event.to_string(),
            matcher: matcher.map(str::to_string),
        }
    }

    fn called_at_home(command: &str) -> Option<(String, bool)> {
        called(command, Some(Path::new(HOME))).map(|called| (called.written, called.script))
    }

    /// Finds every program below `/usr/bin` and every script that has a folder.
    fn everywhere(written: &str) -> PathBuf {
        if written.contains('/') {
            return PathBuf::from(written);
        }

        PathBuf::from("/usr/bin").join(written)
    }

    #[test]
    fn hooks_that_start_a_command_are_read_from_both_settings_files() {
        let files = MemoryFileSystem::new();
        files.add_file(
            "/claude/settings.json",
            r#"{"hooks": {"PreToolUse": [{"matcher": "Bash", "hooks": [
                {"type": "command", "command": "rtk hook claude"},
                {"type": "prompt", "prompt": "Is this safe?"}
            ]}]}}"#,
        );
        files.add_file(
            "/claude/settings.local.json",
            r#"{"hooks": {"Stop": [{"hooks": [{"type": "command", "command": "notify-send done"}]}]}}"#,
        );

        let hooks = hooks(&files, Path::new("/claude"));

        assert_eq!(
            hooks,
            vec![
                (
                    "rtk hook claude".to_string(),
                    hook("PreToolUse", Some("Bash"))
                ),
                ("notify-send done".to_string(), hook("Stop", None)),
            ]
        );
    }

    #[test]
    fn settings_without_hooks_or_that_cannot_be_read_have_none() {
        let files = MemoryFileSystem::new();
        files.add_file("/claude/settings.json", r#"{"model": "opus"}"#);
        files.add_file("/claude/settings.local.json", "not json");

        let hooks = hooks(&files, Path::new("/claude"));

        assert_eq!(hooks, Vec::new());
    }

    #[test]
    fn the_tool_of_a_command_is_its_first_word_after_variables() {
        assert_eq!(
            called_at_home("rtk hook claude"),
            Some(("rtk".to_string(), false))
        );
        assert_eq!(
            called_at_home("LANG=C DEBUG=1 /opt/guard/bin/guard --strict"),
            Some(("/opt/guard/bin/guard".to_string(), false))
        );
        assert_eq!(called_at_home("   "), None);
    }

    #[test]
    fn the_tool_behind_an_interpreter_is_its_script() {
        assert_eq!(
            called_at_home(r#"bash "~/.claude/hooks/check.sh" guard || true"#),
            Some(("/home/me/.claude/hooks/check.sh".to_string(), true))
        );
        assert_eq!(
            called_at_home("/usr/bin/python3 -u $HOME/hooks/log.py"),
            Some(("/home/me/hooks/log.py".to_string(), true))
        );
    }

    #[test]
    fn an_interpreter_that_gets_its_code_in_the_command_is_the_tool_itself() {
        assert_eq!(
            called_at_home("bash -c 'echo done'"),
            Some(("bash".to_string(), false))
        );
        assert_eq!(called_at_home("node"), Some(("node".to_string(), false)));
    }

    #[test]
    fn a_tool_in_several_hooks_stands_once_with_all_of_them() {
        let hooks = vec![
            (
                "rtk hook claude".to_string(),
                hook("PreToolUse", Some("Bash")),
            ),
            ("bash ~/check.sh".to_string(), hook("Stop", None)),
            (
                "rtk hook claude".to_string(),
                hook("PreToolUse", Some("Bash")),
            ),
            ("rtk notify".to_string(), hook("Stop", None)),
        ];

        let tools = tools(&hooks, Some(Path::new(HOME)), &|written| {
            Some(everywhere(written))
        });

        assert_eq!(
            tools,
            vec![
                FoundTool {
                    name: "check.sh".to_string(),
                    path: Some(PathBuf::from("/home/me/check.sh")),
                    script: true,
                    uses: vec![hook("Stop", None)],
                },
                FoundTool {
                    name: "rtk".to_string(),
                    path: Some(PathBuf::from("/usr/bin/rtk")),
                    script: false,
                    uses: vec![hook("PreToolUse", Some("Bash")), hook("Stop", None)],
                },
            ]
        );
    }

    #[test]
    fn a_tool_that_is_not_found_has_no_path() {
        let hooks = vec![("gone --now".to_string(), hook("Stop", None))];

        let tools = tools(&hooks, None, &|_| None);

        assert_eq!(tools[0].name, "gone");
        assert_eq!(tools[0].path, None);
    }

    #[test]
    fn the_version_is_the_first_number_with_dots() {
        assert_eq!(version_in("rtk 1.2.1\n"), Some("1.2.1".to_string()));
        assert_eq!(
            version_in("GNU bash, Version 5.3.9(1)-release (x86_64-pc-linux-gnu)"),
            Some("5.3.9".to_string())
        );
        assert_eq!(version_in("guard v0.4 (build 7)"), Some("0.4".to_string()));
    }

    #[test]
    fn an_output_without_a_number_with_dots_names_no_version() {
        assert_eq!(version_in("usage: tool [options]"), None);
        assert_eq!(version_in("build 7 of 2026."), None);
        assert_eq!(version_in(""), None);
    }
}
