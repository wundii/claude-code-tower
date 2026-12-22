//! The commands a session takes when a message starts with `/`: those of Claude Code itself
//! and the skills and commands of the user, of the project and of plugins.
//!
//! Claude Code names them all when a process starts. It does not say what they do; for
//! skills and own commands that stands at the top of their files, which are read here.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;

use crate::file_system::FileSystem;

/// How much of a skill's file is read to find its description.
const HEAD_BYTES: u64 = 4096;

/// Commands that open a menu in a terminal and say little or nothing without one. Tower
/// hands the session to a real terminal for them. Claude Code names more of this kind
/// itself when a process starts.
const NEED_A_TERMINAL: [&str; 16] = [
    "agents",
    "config",
    "doctor",
    "hooks",
    "ide",
    "login",
    "logout",
    "mcp",
    "memory",
    "model",
    "permissions",
    "plugin",
    "status",
    "statusline",
    "theme",
    "usage",
];

/// One command, as the UI offers it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SlashCommand {
    /// Without the slash. Commands of a plugin are named `plugin:command`.
    pub name: String,
    /// What it does, in the words of its author. `None` for Claude Code's own commands.
    pub description: Option<String>,
    /// A skill, of the user, the project or a plugin, and not a command of Claude Code.
    pub skill: bool,
    /// It needs a real terminal: Tower hands the session to one to run it.
    #[serde(default)]
    pub terminal: bool,
    /// It is a command of Tower's own: Tower runs it itself, Claude Code never sees it.
    #[serde(default)]
    pub tower: bool,
    /// What can follow the name, if that is a fixed choice: the models of `model`, the
    /// levels of `effort`.
    #[serde(default)]
    pub arguments: Vec<String>,
    /// The file that defines it, e.g. a skill's `SKILL.md`, so that it can be looked at
    /// (spec 0040). `None` for Claude Code's own commands.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
}

/// What the start of a process says about its commands.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NamedCommands {
    /// All commands, in Claude Code's order.
    pub names: Vec<String>,
    /// Those of them that are skills.
    pub skills: BTreeSet<String>,
    /// Those Claude Code says only work in a terminal.
    pub terminal_only: BTreeSet<String>,
    /// Each plugin's name and the folder it lies in.
    pub plugins: Vec<(String, PathBuf)>,
}

/// Reads the commands from the line a process starts with. `None` for any other line.
pub fn of_init(entry: &Value) -> Option<NamedCommands> {
    if entry["type"] != "system" || entry["subtype"] != "init" {
        return None;
    }

    let texts = |value: &Value| -> Vec<String> {
        value
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|name| name.as_str().map(str::to_string))
            .collect()
    };
    let plugins = entry["plugins"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|plugin| {
            Some((
                plugin["name"].as_str()?.to_string(),
                PathBuf::from(plugin["path"].as_str()?),
            ))
        })
        .collect();

    Some(NamedCommands {
        names: texts(&entry["slash_commands"]),
        skills: texts(&entry["skills"]).into_iter().collect(),
        terminal_only: texts(&entry["terminal_slash_commands"])
            .into_iter()
            .collect(),
        plugins,
    })
}

/// The commands with what their files say they do. `claude_folder` is the user's folder of
/// Claude Code, `project` the folder the session works in.
pub fn described(
    file_system: &dyn FileSystem,
    claude_folder: &Path,
    project: &Path,
    named: &NamedCommands,
) -> Vec<SlashCommand> {
    // Those that need a terminal are offered even if the process did not name them.
    let unnamed = NEED_A_TERMINAL
        .iter()
        .map(|name| (*name).to_string())
        .chain(named.terminal_only.iter().cloned())
        .filter(|name| !named.names.contains(name))
        .collect::<BTreeSet<_>>();

    named
        .names
        .iter()
        .chain(&unnamed)
        // Claude Code lists a few commands that are only for itself.
        .filter(|name| !name.starts_with("__"))
        .map(|name| {
            let found = files_of(file_system, claude_folder, project, named, name)
                .into_iter()
                .find_map(|file| {
                    let head = file_system.read_start(&file, HEAD_BYTES).ok()?;
                    Some((file, head))
                });
            (name, found)
        })
        .map(|(name, found)| SlashCommand {
            name: name.clone(),
            description: found.as_ref().and_then(|(_, head)| description(head)),
            file: found.map(|(file, _)| file.to_string_lossy().into_owned()),
            skill: named.skills.contains(name),
            terminal: named.terminal_only.contains(name)
                || NEED_A_TERMINAL.contains(&name.as_str()),
            tower: false,
            arguments: arguments_of(name),
        })
        .collect()
}

/// The fixed choices that can follow a command, as Claude Code's own help names them
/// (`/model` and `/effort` without arguments, seen on 2026-12-06).
fn arguments_of(name: &str) -> Vec<String> {
    let choices: &[&str] = match name {
        "model" => &["fable", "opus", "sonnet", "haiku"],
        "effort" => &["low", "medium", "high", "xhigh", "max", "auto"],
        _ => &[],
    };

    choices.iter().map(|choice| (*choice).to_string()).collect()
}

/// Where the file of a command can lie, the most specific place first.
fn files_of(
    file_system: &dyn FileSystem,
    claude_folder: &Path,
    project: &Path,
    named: &NamedCommands,
    name: &str,
) -> Vec<PathBuf> {
    let in_folder = |folder: &Path, name: &str| {
        [
            folder.join("skills").join(name).join("SKILL.md"),
            folder.join("commands").join(format!("{name}.md")),
        ]
    };

    if let Some((plugin, command)) = name.split_once(':') {
        return named
            .plugins
            .iter()
            .filter(|(known, _)| known == plugin)
            .flat_map(|(_, folder)| in_folder(folder, command))
            .collect();
    }

    let mut files = in_folder(&project.join(".claude"), name).to_vec();
    files.extend(in_folder(claude_folder, name));
    // Skills of claude.ai lie in a folder per sync (seen 2026-12-19: `skills/synced/<id>/`).
    let synced = claude_folder.join("skills").join("synced");
    if let Ok(entries) = file_system.list_folder(&synced) {
        files.extend(
            entries
                .into_iter()
                .map(|entry| synced.join(entry.name).join(name).join("SKILL.md")),
        );
    }
    files
}

/// The `description` at the top of a skill's or command's file, between the `---` lines.
fn description(head: &str) -> Option<String> {
    let mut lines = head.lines();
    if lines.next()?.trim() != "---" {
        return None;
    }
    let top: Vec<&str> = lines.take_while(|line| line.trim() != "---").collect();

    let start = top
        .iter()
        .position(|line| line.starts_with("description:"))?;
    let first = top[start]["description:".len()..].trim();
    // A long description goes on in the indented lines below (`>` or `|` marks that).
    let more = top[start + 1..]
        .iter()
        .take_while(|line| line.starts_with(' ') || line.starts_with('\t'))
        .map(|line| line.trim());
    let text = std::iter::once(first)
        .filter(|first| !matches!(*first, ">" | "|" | ">-" | "|-"))
        .chain(more)
        .collect::<Vec<_>>()
        .join(" ");
    let text = text.trim().trim_matches(['"', '\'']).trim();

    (!text.is_empty()).then(|| text.to_string())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::file_system::MemoryFileSystem;

    fn init() -> Value {
        json!({"type": "system", "subtype": "init",
            "slash_commands": ["compact", "deploy", "esdb:ping", "review", "__internal", "color", "clear", "model"],
            "terminal_slash_commands": ["doctor", "color"],
            "skills": ["deploy", "esdb:ping", "review"],
            "plugins": [{"name": "esdb", "path": "/plugins/esdb/1.0.0", "version": "1.0.0"}]})
    }

    fn skill(description: &str) -> String {
        format!("---\nname: x\ndescription: {description}\n---\n\n# Text\n")
    }

    fn all(files: &MemoryFileSystem) -> Vec<SlashCommand> {
        let named = of_init(&init()).unwrap();

        described(
            files,
            Path::new("/home/me/.claude"),
            Path::new("/work/tower"),
            &named,
        )
    }

    fn find(commands: &[SlashCommand], name: &str) -> SlashCommand {
        commands
            .iter()
            .find(|command| command.name == name)
            .cloned()
            .unwrap()
    }

    #[test]
    fn only_the_start_of_a_process_names_commands() {
        let line = json!({"type": "assistant", "message": {"content": []}});

        assert_eq!(of_init(&line), None);
    }

    #[test]
    fn lists_the_commands_in_the_order_of_claude_code_without_those_tower_cannot_run() {
        let commands = all(&MemoryFileSystem::new());

        let names: Vec<_> = commands
            .iter()
            .map(|command| command.name.as_str())
            .collect();
        assert_eq!(
            names[..6],
            ["compact", "deploy", "esdb:ping", "review", "color", "clear"]
        );
        assert!(!names.contains(&"__internal"));
    }

    #[test]
    fn commands_with_a_menu_need_a_terminal_and_are_offered_even_if_not_named() {
        let commands = all(&MemoryFileSystem::new());

        assert!(find(&commands, "color").terminal);
        assert!(find(&commands, "doctor").terminal);
        assert!(find(&commands, "plugin").terminal);
        assert!(!find(&commands, "compact").terminal);
    }

    #[test]
    fn a_command_with_a_fixed_choice_names_what_can_follow_it() {
        let commands = all(&MemoryFileSystem::new());

        assert!(
            find(&commands, "model")
                .arguments
                .contains(&"opus".to_string())
        );
        assert_eq!(find(&commands, "compact").arguments.len(), 0);
    }

    #[test]
    fn tells_skills_from_the_commands_of_claude_code() {
        let commands = all(&MemoryFileSystem::new());

        assert!(!find(&commands, "compact").skill);
        assert!(find(&commands, "deploy").skill);
    }

    #[test]
    fn describes_a_skill_of_the_user_from_its_file() {
        let files = MemoryFileSystem::new();
        files.add_file(
            "/home/me/.claude/skills/deploy/SKILL.md",
            &skill("Ships the app"),
        );

        let commands = all(&files);

        assert_eq!(
            find(&commands, "deploy").description.as_deref(),
            Some("Ships the app")
        );
    }

    #[test]
    fn a_skill_of_the_project_goes_before_one_of_the_user_with_the_same_name() {
        let files = MemoryFileSystem::new();
        files.add_file(
            "/home/me/.claude/skills/deploy/SKILL.md",
            &skill("Of the user"),
        );
        files.add_file(
            "/work/tower/.claude/skills/deploy/SKILL.md",
            &skill("Of the project"),
        );

        let commands = all(&files);

        assert_eq!(
            find(&commands, "deploy").description.as_deref(),
            Some("Of the project")
        );
    }

    #[test]
    fn describes_a_skill_of_a_plugin_from_the_folder_of_the_plugin() {
        let files = MemoryFileSystem::new();
        files.add_file(
            "/plugins/esdb/1.0.0/skills/ping/SKILL.md",
            &skill("Pings the store"),
        );

        let commands = all(&files);

        assert_eq!(
            find(&commands, "esdb:ping").description.as_deref(),
            Some("Pings the store")
        );
    }

    #[test]
    fn describes_an_own_command_from_its_file() {
        let files = MemoryFileSystem::new();
        files.add_file(
            "/work/tower/.claude/commands/review.md",
            &skill("\"Reviews a change\""),
        );

        let commands = all(&files);

        assert_eq!(
            find(&commands, "review").description.as_deref(),
            Some("Reviews a change")
        );
    }

    #[test]
    fn knows_the_file_of_a_skill_also_of_one_synced_from_claude_ai() {
        let files = MemoryFileSystem::new();
        files.add_file(
            "/plugins/esdb/1.0.0/skills/ping/SKILL.md",
            &skill("Pings the store"),
        );
        files.add_file(
            "/home/me/.claude/skills/synced/abc/review/SKILL.md",
            &skill("Reviews"),
        );

        let commands = all(&files);

        assert_eq!(
            find(&commands, "esdb:ping").file.as_deref(),
            Some("/plugins/esdb/1.0.0/skills/ping/SKILL.md")
        );
        assert_eq!(
            find(&commands, "review").file.as_deref(),
            Some("/home/me/.claude/skills/synced/abc/review/SKILL.md")
        );
        assert_eq!(find(&commands, "compact").file, None);
    }

    #[test]
    fn a_command_without_a_file_has_no_description() {
        let commands = all(&MemoryFileSystem::new());

        assert_eq!(find(&commands, "compact").description, None);
    }

    #[test]
    fn reads_a_description_that_goes_over_several_lines() {
        let head =
            "---\nname: x\ndescription: >\n  First line\n  second line\nallowed-tools: Bash\n---\n";

        assert_eq!(description(head).as_deref(), Some("First line second line"));
    }

    #[test]
    fn a_file_without_a_top_part_has_no_description() {
        assert_eq!(description("# Just text\ndescription: no\n"), None);
    }
}
