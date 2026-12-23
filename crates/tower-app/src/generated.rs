//! Keeps the files that are generated from the core for the UI up to date: the TypeScript
//! bindings and the example data the UI runs on without a core (ADR 0008).
//!
//! The tests fail if a file is stale. `make bindings` writes them anew.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::{Duration, SystemTime};

use serde_json::json;
use specta_typescript::Typescript;
use tower_core::conversation::Entry;
use tower_core::environment::Environment;
use tower_core::file_system::MemoryFileSystem;
use tower_core::git_changes::FileDiff;
use tower_core::git_stash::{FakeGit, Stash, StashContent};
use tower_core::programs::RecordingPrograms;
use tower_core::project_files::{ProjectEntryKind, ProjectTree};
use tower_core::resume::search::SearchResult;
use tower_core::resume::{TimelineEntry, ToolCall};
use tower_core::running_sessions::FixedRunningSessions;
use tower_core::session::Session;
use tower_core::session::testing::{FakeClaude, RecordedEvents};
use tower_core::session_files::{RecentSession, SessionActivity, SessionConflict, SessionFiles};
use tower_core::slash_commands::SlashCommand;
use tower_core::sources::SessionSources;
use tower_core::usage::{AccountUsage, Limit, ModelLimit};
use tower_core::{Core, Outside};

use crate::commands;

/// Set by `make bindings`: write the files instead of comparing them.
const WRITE_VARIABLE: &str = "TOWER_WRITE_GENERATED";

const HEADER: &str = "// Generated from the core by `make bindings`. Do not edit.\n";

/// Version shown in the example data. Fixed, so screenshots do not change with a release.
const EXAMPLE_VERSION: &str = "0.0.0";

fn generated_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../ui/src/lib/bridge/generated")
}

/// The folder the example projects lie in.
const EXAMPLE_WORK: &str = "/home/beispiel/Projekte";

/// Where Claude Code would keep the transcripts of the first example project.
const EXAMPLE_TRANSCRIPT_FOLDER: &str =
    "/home/beispiel/.claude/projects/-home-beispiel-Projekte-claude-code-tower";

const EXAMPLE_RUNNING_SESSION: &str = "5b0c8f1e-3d2a-4c6b-9e7f-1a2b3c4d5e6f";

/// Session id, minutes after the first, title, last prompt.
const EXAMPLE_TRANSCRIPTS: [(&str, u64, &str, &str); 3] = [
    (
        "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
        0,
        "Grundgerüst für Tauri und Svelte",
        "ja, namen passen, weiter mit schritt 3",
    ),
    (
        EXAMPLE_RUNNING_SESSION,
        3000,
        "Icon-Varianten zeichnen",
        "a mit den funkwellen oben",
    ),
    (
        "9f8e7d6c-5b4a-4321-8fed-cba987654321",
        4350,
        "Projekte in der Seitenleiste",
        "beim deployment auf github soll die versionsnummer mit in die deb gelegt werden und eine \
         prüfung gegen das release soll anzeigen ob die version aktuell ist",
    ),
];

/// German, the reference language: the example data shows every text as it was written first.
struct GermanEnvironment;

impl Environment for GermanEnvironment {
    fn variable(&self, name: &str) -> Option<String> {
        match name {
            "LANG" => Some("de_DE.UTF-8".to_string()),
            "HOME" => Some("/home/beispiel".to_string()),
            _ => None,
        }
    }
}

/// A core on files that exist only in memory, with three projects. The folder of the last
/// one is gone. The first project has sessions in every state; a stand-in plays Claude Code.
fn example_core() -> Core {
    let files = Arc::new(MemoryFileSystem::new());
    let claude = Arc::new(FakeClaude::new());
    let counter = AtomicU32::new(0);
    let outside = Outside {
        file_system: files.clone(),
        running_sessions: Arc::new(FixedRunningSessions::of(&[EXAMPLE_RUNNING_SESSION])),
        claude: claude.clone(),
        git: Arc::new(example_git()),
        programs: Arc::new(RecordingPrograms::default()),
        terminals: Arc::new(tower_core::terminal::NoTerminals),
        session_events: Arc::new(RecordedEvents::default()),
        new_session_id: Arc::new(move || {
            format!("beispiel-{}", counter.fetch_add(1, Ordering::SeqCst) + 1)
        }),
        // 2026-12-06 13:00 UTC
        now: Arc::new(|| 1_796_562_000),
    };
    let core = Core::start(&GermanEnvironment, outside, EXAMPLE_VERSION).expect("the core starts");

    for (session_id, minute, title, last_prompt) in EXAMPLE_TRANSCRIPTS {
        let path = format!("{EXAMPLE_TRANSCRIPT_FOLDER}/{session_id}.jsonl");
        let text = format!(
            "{}\n{}\n",
            json!({"type": "ai-title", "aiTitle": title}),
            json!({"type": "last-prompt", "lastPrompt": last_prompt}),
        );
        // 2026-12-01 09:00 UTC plus the minutes
        let modified = SystemTime::UNIX_EPOCH + Duration::from_secs(1_796_115_600 + minute * 60);
        files.add_file_modified(path, &text, modified);
    }

    for (name, branch) in [
        ("claude-code-tower", "main"),
        ("fb-dashboard", "feature/usage"),
    ] {
        let git = Path::new(EXAMPLE_WORK).join(name).join(".git");
        files.add_file(git.join("HEAD"), &format!("ref: refs/heads/{branch}\n"));
        if name == "fb-dashboard" {
            files.add_file(git.join("logs/refs/stash"), "one\ntwo\n");
        }
    }
    for name in ["claude-code-tower", "fb-dashboard", "altes-experiment"] {
        let folder = Path::new(EXAMPLE_WORK).join(name);
        files.add_folder(&folder);
        core.add_project(&folder)
            .expect("the example project can be added");
    }
    files.remove_folder(&Path::new(EXAMPLE_WORK).join("altes-experiment"));

    for (file, description) in [
        (
            "/home/beispiel/.claude/skills/review-pr/SKILL.md",
            "Prüft einen Pull Request auf Fehler und Stil",
        ),
        (
            "/home/beispiel/Projekte/claude-code-tower/.claude/skills/release-notes/SKILL.md",
            "Schreibt die Release Notes aus den Commits seit dem letzten Tag",
        ),
        (
            "/home/beispiel/.claude/plugins/esdb/skills/ping/SKILL.md",
            "Prüft, ob die EventSourcingDB erreichbar ist",
        ),
    ] {
        files.add_file(file, &format!("---\ndescription: {description}\n---\n"));
    }

    // A session of the other project made its newest stash.
    files.add_file(
        "/home/beispiel/.claude/projects/-home-beispiel-Projekte-fb-dashboard/beispiel-stash.jsonl",
        &format!(
            "{}\n{}\n",
            json!({"type": "ai-title", "aiTitle": "Balken für den Verbrauch"}),
            json!({"type": "assistant", "timestamp": "2026-12-05T16:20:00.000Z", "message": {"content": [
                {"type": "tool_use", "id": "t9", "name": "Bash", "input": {"command": "git stash push -m \"Balken für die Limits, noch ohne Tests\""}}]}}),
        ),
    );

    example_conversations(&files);
    example_sessions_play(&core, &claude);
    // Last written on 2026-12-06 at 13:10 UTC.
    files.add_file_modified(
        format!("{EXAMPLE_TRANSCRIPT_FOLDER}/beispiel-1.jsonl"),
        &example_tool_calls(),
        SystemTime::UNIX_EPOCH + Duration::from_secs(1_796_562_605),
    );
    example_files_of_sessions(&files);
    example_research(&files);

    core
}

/// What the example search looks for.
const EXAMPLE_SEARCH: &str = "limit";

/// Two earlier sessions of the second example project with what was said in them, so the
/// search over all sessions has something to find.
fn example_conversations(files: &MemoryFileSystem) {
    // When the two sessions were last active, in seconds since 1970: 2026-12-04 15:10 and
    // 2026-12-05 11:30 UTC.
    const LIMITS_LAST_ACTIVE: u64 = 1_796_397_000;
    const FORECAST_LAST_ACTIVE: u64 = 1_796_470_200;

    let you = |text: &str, timestamp: &str| {
        json!({"type": "user", "timestamp": timestamp, "message": {"content": text}}).to_string()
    };
    let claude = |text: &str, timestamp: &str| {
        json!({"type": "assistant", "timestamp": timestamp, "message": {"content": [{"type": "text", "text": text}]}}).to_string()
    };
    let folder = "/home/beispiel/.claude/projects/-home-beispiel-Projekte-fb-dashboard";

    files.add_file_modified(
        format!("{folder}/beispiel-limits.jsonl"),
        &[
            json!({"type": "ai-title", "aiTitle": "Limits der Accounts anzeigen"}).to_string(),
            you("Zeig das 5-Stunden-Limit und das Wochenlimit pro Account in der Seitenleiste", "2026-12-04T14:02:00.000Z"),
            claude("Ich lese zuerst, wie Claude Code den Verbrauch meldet: Das `rate_limit_event` nennt für jedes Limit die Auslastung und den Zeitpunkt, zu dem es zurückgesetzt wird.", "2026-12-04T14:02:20.000Z"),
            you("und ab 80 % soll das limit rot werden", "2026-12-04T15:08:00.000Z"),
            claude("Erledigt.\n\nAb 80 % färbt sich der Ring rot, und daneben steht, wann das Limit zurückgesetzt wird.", "2026-12-04T15:10:00.000Z"),
        ]
        .join("\n"),
        SystemTime::UNIX_EPOCH + Duration::from_secs(LIMITS_LAST_ACTIVE),
    );
    files.add_file_modified(
        format!("{folder}/beispiel-prognose.jsonl"),
        &[
            json!({"type": "ai-title", "aiTitle": "Prognose für den Verbrauch"}).to_string(),
            you("Warne mich, wenn das Wochenlimit bei diesem Tempo vor dem Reset voll ist", "2026-12-05T11:20:00.000Z"),
            claude("Die Prognose rechnet den Verbrauch der letzten Stunde hoch. Reicht das Limit so nicht bis zum Reset, zeigt Tower einen Hinweis und nennt den Account, der noch Luft hat.", "2026-12-05T11:30:00.000Z"),
        ]
        .join("\n"),
        SystemTime::UNIX_EPOCH + Duration::from_secs(FORECAST_LAST_ACTIVE),
    );
}

/// What the search over all sessions finds in the example, without and with the tool calls.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ExampleSearch {
    text: &'static str,
    found: SearchResult,
    found_with_tools: SearchResult,
}

fn example_search() -> String {
    let core = example_core();

    pretty_json(&ExampleSearch {
        text: EXAMPLE_SEARCH,
        found: core.search(EXAMPLE_SEARCH, false),
        found_with_tools: core.search(EXAMPLE_SEARCH, true),
    })
}

#[test]
fn generated_example_search_is_up_to_date() {
    assert_up_to_date("example-search.json", &example_search());
}

/// A `git` that knows two stashes, whatever the folder.
fn example_git() -> FakeGit {
    let mut git = FakeGit::new();
    // 2026-12-05 16:20 and 2026-12-03 09:05 UTC
    git.answer(
        &["stash", "list", "--format=%ct%x1f%gs"],
        "1796487600\u{1f}On feature/usage: Balken für die Limits, noch ohne Tests\n1796288700\u{1f}WIP on main: 4f9d2c8 Projektliste sortieren\n",
    );
    git.answer(
        &["stash", "show", "--patch", "--include-untracked", "--no-color", "--no-ext-diff", "stash@{0}"],
        "diff --git a/src/usage.ts b/src/usage.ts\nindex 3b1c2a4..9e8d7f6 100644\n--- a/src/usage.ts\n+++ b/src/usage.ts\n@@ -1,5 +1,8 @@\n export function percent(used: number): string {\n-  return used + '%';\n+  return `${Math.round(used)} %`;\n }\n+\n+export function isHigh(used: number): boolean {\n+  return used >= 80;\n+}\n",
    );
    git.answer(
        &["stash", "show", "--patch", "--include-untracked", "--no-color", "--no-ext-diff", "stash@{1}"],
        "diff --git a/src/projects.ts b/src/projects.ts\nindex 1a2b3c4..5d6e7f8 100644\n--- a/src/projects.ts\n+++ b/src/projects.ts\n@@ -10,3 +10,3 @@\n-  return projects;\n+  return projects.toSorted((a, b) => a.name.localeCompare(b.name));\n",
    );
    example_git_changes(&mut git);
    git
}

/// What Claude Code would have written to the transcript of the first example session about
/// its tool calls: their whole input and output.
fn example_tool_calls() -> String {
    let tool_use = |id: &str, name: &str, input: serde_json::Value| {
        json!({"type": "assistant", "timestamp": "2026-12-06T13:05:00.000Z", "message": {"content": [{"type": "tool_use", "id": id, "name": name, "input": input}]}}).to_string()
    };
    let tool_result = |id: &str, content: &str, failed: bool| {
        json!({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": id, "content": content, "is_error": failed}]}}).to_string()
    };

    [
        tool_use("t1", "Read", json!({"file_path": "/home/beispiel/Projekte/claude-code-tower/Makefile", "limit": 40})),
        tool_result("t1", "     1\tRUN := docker compose run --rm tools\n     2\t\n     3\tdev: ## App mit Hot-Reload starten\n     4\t\tdocker compose up dev\n     5\t\n     6\tcheck: ## Format, Lint, Typen\n     7\t\t$(RUN) \"cargo clippy && pnpm lint\"", false),
        // A file Git ignores: the files view leaves it out until it is asked for.
        tool_use("t1b", "Read", json!({"file_path": "/home/beispiel/Projekte/claude-code-tower/target/build.log"})),
        tool_result("t1b", "     1\tCompiling tower v0.1.0\n     2\tFinished dev profile", false),
        tool_use("t2", "Bash", json!({"command": "cd /home/beispiel/Projekte/claude-code-tower \\\n  && make help \\\n  | sort", "description": "Listet die Befehle des Makefiles auf", "timeout": 10000})),
        tool_result("t2", "/bin/bash: Zeile 1: make: Kommando nicht gefunden.\nDer Befehl »make« wurde nicht gefunden, kann aber installiert werden mit: sudo apt install make (Version 4.4.1-2) oder sudo apt install make-guile (Version 4.4.1-2)\n\nExit code 127", true),
        tool_use("t3", "Bash", json!({"command": "git checkout -b docs/befehle"})),
        tool_result("t3", "Zu neuem Branch 'docs/befehle' gewechselt", false),
        tool_use("t4", "Write", json!({"file_path": "/home/beispiel/Projekte/claude-code-tower/docs/befehle.md", "content": "# Befehle\n"})),
        tool_result("t4", "File created", false),
        tool_use("t5", "Edit", json!({"file_path": "/home/beispiel/Projekte/claude-code-tower/README.md", "old_string": "a", "new_string": "b"})),
        tool_result("t5", "File updated", false),
        // The session's work on this file is committed: Git shows no difference, so the
        // files view falls back to what Claude Code noted about the edit.
        tool_use("t5b", "Edit", json!({"file_path": "/home/beispiel/Projekte/claude-code-tower/docker-compose.yml", "old_string": "    command: make dev", "new_string": "    command: make dev\n    tty: true"})),
        json!({"type": "user", "timestamp": "2026-12-06T13:06:00.000Z", "message": {"content": [{"type": "tool_result", "tool_use_id": "t5b", "content": "File updated", "is_error": false}]}, "toolUseResult": {"filePath": "/home/beispiel/Projekte/claude-code-tower/docker-compose.yml", "structuredPatch": [{"oldStart": 4, "oldLines": 3, "newStart": 4, "newLines": 4, "lines": ["     build: .", "     command: make dev", "+    tty: true", "     volumes:"]}]}}).to_string(),
        tool_use("t6", "Bash", json!({"command": "rm notizen.txt && git stash push -m \"Experiment mit make help\""})),
        tool_result("t6", "Saved working directory", false),
        tool_use("t7", "Bash", json!({"command": "git commit -m \"Befehle des Makefiles beschreiben\" && git push origin docs/befehle"})),
        tool_result("t7", "remote: Permission denied", true),
    ]
    .join("\n")
}

/// Opens the example sessions and lets the stand-in answer, so each ends in another state.
fn example_sessions_play(core: &Core, claude: &FakeClaude) {
    let project = Path::new(EXAMPLE_WORK).join("claude-code-tower");
    let assistant = |content: serde_json::Value| {
        json!({"type": "assistant", "message": {"content": [content]}}).to_string()
    };
    let send = |session: &Session, text: &str| {
        core.send_message(&session.id, text)
            .expect("the example message can be sent");
    };

    // The turn is over: the user is next.
    let finished = core.start_fresh_session(&project);
    send(&finished, "Welche Befehle hat das Makefile?");
    claude.print(&assistant(json!({"type": "tool_use", "id": "t1", "name": "Read", "input": {"file_path": "/home/beispiel/Projekte/claude-code-tower/Makefile"}})));
    claude.print(&json!({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": "t1", "content": "…"}]}}).to_string());
    claude.print(&assistant(
        json!({"type": "tool_use", "id": "t2", "name": "Bash", "input": {"command": "make help"}}),
    ));
    claude.print(&json!({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": "t2", "content": "…", "is_error": true}]}}).to_string());
    claude.print(&assistant(json!({"type": "text", "text": "Das Makefile hat diese Befehle:\n\n| Befehl | Zweck |\n|---|---|\n| `make dev` | App mit **Hot-Reload** starten |\n| `make check` | Format, Lint und Typen prüfen |\n| `make test` | alle Tests |\n| `make build` | das .deb bauen |\n\n`make help` selbst ließ sich hier nicht ausführen, deshalb habe ich die Datei gelesen. So startest du die App:\n\n```bash\n# im Ordner des Projekts\nmake dev\n```"})));
    claude.print(
        &json!({"type": "system", "subtype": "init", "model": "claude-fable-5-2",
        "permissionMode": "acceptEdits",
        "slash_commands": ["compact", "context", "mcp", "model", "usage", "review-pr", "release-notes", "esdb:ping"],
        "skills": ["review-pr", "release-notes", "esdb:ping"],
        "plugins": [{"name": "esdb", "path": "/home/beispiel/.claude/plugins/esdb"}]})
        .to_string(),
    );
    // 2026-12-06 18:00 and 2026-12-10 09:00 UTC
    claude.print(
        &json!({"type": "rate_limit_event", "rate_limit_info": {"unifiedWindows": {
        "five_hour": {"utilization": 0.86, "resetsAt": 1_796_580_000_u32},
        "seven_day": {"utilization": 0.41, "resetsAt": 1_796_893_200_u32}}}})
        .to_string(),
    );
    claude.print(
        &json!({"type": "assistant", "message": {"model": "claude-fable-5-2", "content": [],
        "usage": {"input_tokens": 1200, "cache_read_input_tokens": 161_000, "output_tokens": 1800}}})
        .to_string(),
    );
    claude.print(
        &json!({"type": "result", "subtype": "success", "is_error": false, "total_cost_usd": 1.84,
        "modelUsage": {"claude-fable-5-2": {"contextWindow": 200_000}}})
        .to_string(),
    );
    // After the turn Claude Code suggests the next message: it stands grey in the empty field.
    claude.print(
        &json!({"type": "prompt_suggestion", "suggestion": "Starte die App mit make dev"})
            .to_string(),
    );

    // Claude is working, and the user has written on already.
    let working = core.start_fresh_session(&project);
    send(&working, "Schreib Tests für die Projektliste");
    claude.print(&assistant(json!({"type": "tool_use", "id": "t3", "name": "Grep", "input": {"pattern": "ProjectList"}})));
    // A subagent at work: what it does hangs at the call that started it.
    claude.print(&assistant(json!({"type": "tool_use", "id": "t8", "name": "Agent", "input": {"description": "Bestehende Tests der Seitenleiste sichten"}})));
    claude.print(&json!({"type": "system", "subtype": "task_started", "task_id": "a8", "tool_use_id": "t8", "task_type": "local_agent", "is_backgrounded": false, "description": "Bestehende Tests der Seitenleiste sichten"}).to_string());
    for step in [
        json!({"type": "assistant", "parent_tool_use_id": "t8", "message": {"content": [{"type": "tool_use", "id": "s1", "name": "Glob", "input": {"pattern": "ui/src/lib/*.test.ts"}}]}}),
        json!({"type": "user", "parent_tool_use_id": "t8", "message": {"content": [{"type": "tool_result", "tool_use_id": "s1", "content": "ok"}]}}),
        json!({"type": "assistant", "parent_tool_use_id": "t8", "message": {"content": [{"type": "text", "text": "Es gibt 14 Testdateien, ich lese die der Projektliste."}]}}),
        json!({"type": "assistant", "parent_tool_use_id": "t8", "message": {"content": [{"type": "tool_use", "id": "s2", "name": "Read", "input": {"file_path": "ui/src/lib/ProjectList.test.ts"}}]}}),
    ] {
        claude.print(&step.to_string());
    }
    claude.print(&json!({"type": "system", "subtype": "task_started", "task_id": "b1", "task_type": "local_bash", "is_backgrounded": true, "description": "make test im Hintergrund"}).to_string());
    claude.print(&json!({"type": "stream_event", "event": {"type": "content_block_delta", "delta": {"type": "text_delta", "text": "Ich sehe mir zuerst an, wie die Liste"}}}).to_string());
    claude.print(
        &json!({"type": "stream_event", "event": {"type": "message_delta", "usage": {"output_tokens": 2_340}}})
            .to_string(),
    );
    send(&working, "und für den Dialog bitte auch");

    // Taken up again, not written to yet: no process.
    let (earlier, _, title, _) = EXAMPLE_TRANSCRIPTS[0];
    core.resume_session(&project, earlier, title);

    // The process ended by itself.
    let ended = core.start_fresh_session(&Path::new(EXAMPLE_WORK).join("fb-dashboard"));
    send(&ended, "Räum die Abhängigkeiten auf");
    claude.print(&assistant(json!({"type": "tool_use", "id": "t4", "name": "Bash", "input": {"command": "pnpm outdated"}})));
    claude.end();

    // Claude Code asks for a permission.
    let dashboard = Path::new(EXAMPLE_WORK).join("fb-dashboard");
    let request = |id: &str, tool: &str, input: serde_json::Value| {
        json!({"type": "control_request", "request_id": id, "request": {"subtype": "can_use_tool", "tool_name": tool, "input": input}}).to_string()
    };
    let asking = core.start_fresh_session(&dashboard);
    send(&asking, "Aktualisiere die Abhängigkeiten");
    claude.print(&assistant(
        json!({"type": "text", "text": "Ich bringe zuerst die Pakete auf den neuesten Stand."}),
    ));
    claude.print(&assistant(json!({"type": "tool_use", "id": "t5", "name": "Bash", "input": {"command": "pnpm update --latest"}})));
    claude.print(&request(
        "r1",
        "Bash",
        json!({"command": "pnpm update --latest"}),
    ));

    // Claude asks the user questions.
    let questions = core.start_fresh_session(&dashboard);
    send(&questions, "Richte das Linting ein");
    claude.print(&assistant(
        json!({"type": "text", "text": "Dafür brauche ich zwei Entscheidungen von dir."}),
    ));
    claude.print(&request("q1", "AskUserQuestion", json!({"questions": [
        {"question": "Welcher Linter soll es sein?", "header": "Linter", "multiSelect": false, "options": [
            {"label": "ESLint", "description": "Der Standard, mit den meisten Regeln und Plugins."},
            {"label": "Biome", "description": "Schneller, aber mit weniger Regeln."},
        ]},
        {"question": "Wo soll er laufen?", "header": "Ausführung", "multiSelect": true, "options": [
            {"label": "Beim Commit", "description": "Als Hook vor jedem Commit."},
            {"label": "In der CI", "description": "Als Schritt der Pipeline."},
            {"label": "Im Editor", "description": "Über die Einstellungen des Projekts."},
        ]},
    ]})));

    example_marks(core, &working, &ended);
}

/// Pins one example session and mutes another, so the side bar shows both marks.
fn example_marks(core: &Core, pinned: &Session, muted: &Session) {
    core.pin_session(&pinned.id, true)
        .expect("the example session can be pinned");
    core.mute_session(&muted.id, true)
        .expect("the example session can be muted");
}

fn pretty_json(value: &impl serde::Serialize) -> String {
    let json = serde_json::to_string_pretty(value).expect("the value is JSON");

    format!("{json}\n")
}

fn bindings() -> String {
    // The exporter only writes to a file. The process id keeps parallel test runs apart.
    let file_name = format!("tower-bindings-{}.ts", std::process::id());
    let scratch = std::env::temp_dir().join(file_name);

    commands::bridge()
        .export(Typescript::default().header(HEADER), &scratch)
        .expect("the bindings can be exported");

    let bindings = fs::read_to_string(&scratch).expect("the exported bindings can be read");
    fs::remove_file(&scratch).expect("the scratch file can be removed");

    bindings
}

fn example_app_shell() -> String {
    pretty_json(&example_core().app_shell())
}

fn example_projects() -> String {
    pretty_json(&example_core().projects())
}

/// The sessions and the conversation of each.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ExampleSessions {
    sessions: Vec<Session>,
    conversations: BTreeMap<String, Vec<Entry>>,
    /// The tool calls that can be looked at in full, by their id.
    #[serde(rename = "toolCalls")]
    tool_calls: BTreeMap<String, ToolCall>,
    /// What the first example session changed.
    timeline: Vec<TimelineEntry>,
    /// The commands the example sessions take.
    slash_commands: Vec<SlashCommand>,
    /// What the example account has used of its limits.
    usage: Vec<AccountUsage>,
}

fn example_sessions() -> String {
    let core = example_core();
    let sessions = core.sessions();
    let conversations: BTreeMap<String, Vec<Entry>> = sessions
        .iter()
        .map(|session| {
            (
                session.id.clone(),
                core.conversation(&session.id).unwrap_or_default(),
            )
        })
        .collect();
    let tool_calls = conversations
        .iter()
        .flat_map(|(session_id, entries)| {
            entries.iter().filter_map(|entry| match entry {
                Entry::Tool { id, .. } => Some((id.clone(), core.tool_call(session_id, id)?)),
                _ => None,
            })
        })
        .collect();

    pretty_json(&ExampleSessions {
        sessions,
        conversations,
        tool_calls,
        // A rate_limit_event names no models; `/usage` would say Fable's week is used up.
        usage: core
            .usage(0)
            .into_iter()
            .map(|mut usage| {
                usage.models = vec![ModelLimit {
                    model: "fable".to_string(),
                    // 2026-12-10 09:00 UTC
                    limit: Limit {
                        used_percent: 100,
                        resets_at_seconds: 1_796_893_200,
                    },
                }];
                usage
            })
            .collect(),
        timeline: core.session_timeline("beispiel-1"),
        slash_commands: core.slash_commands("beispiel-1"),
    })
}

/// The stashes of the example project that has some, and what each contains.
#[derive(serde::Serialize)]
struct ExampleStashes {
    stashes: Vec<Stash>,
    /// By the stash's index.
    contents: BTreeMap<u32, StashContent>,
}

fn example_stashes() -> String {
    let core = example_core();
    let project = Path::new(EXAMPLE_WORK).join("fb-dashboard");
    let stashes = core.stashes(&project);
    let contents = stashes
        .iter()
        .filter_map(|stash| Some((stash.index, core.stash_content(&project, stash.index)?)))
        .collect();

    pretty_json(&ExampleStashes { stashes, contents })
}

fn example_resumable_sessions() -> String {
    let project = Path::new(EXAMPLE_WORK).join("claude-code-tower");

    pretty_json(&example_core().resumable_sessions(&project))
}

/// What Git says about the files the example sessions touched: one changed, one deleted, one
/// it does not know.
fn example_git_changes(git: &mut FakeGit) {
    example_branch(git);

    let diff_of = |path: &'static str| {
        [
            "--literal-pathspecs",
            "diff",
            "--no-color",
            "--no-ext-diff",
            "HEAD",
            "--",
            path,
        ]
    };

    git.answer(&["rev-parse", "--show-prefix"], "\n");
    git.answer(
        &["status", "--porcelain=v1", "-z", "--ignored"],
        " M README.md\0 M CHANGELOG.md\0 D notizen.txt\0?? assets/skizze.svg\0?? docs/befehle.md\0?? ui/src/lib/ProjectList.test.ts\0!! target/\0",
    );
    git.answer(
        &["status", "--porcelain=v1", "-z", "--untracked-files=all"],
        " M README.md\0 M CHANGELOG.md\0 D notizen.txt\0?? assets/skizze.svg\0?? docs/befehle.md\0?? ui/src/lib/ProjectList.test.ts\0",
    );
    git.answer(&diff_of("CHANGELOG.md"), CHANGELOG_DIFF);
    git.answer(&diff_of("README.md"), README_DIFF);
    git.answer(&diff_of("notizen.txt"), NOTES_DIFF);
    git.answer(&diff_of("Makefile"), "");
    git.answer(&diff_of("docker-compose.yml"), "");
}

const CHANGELOG_DIFF: &str = "diff --git a/CHANGELOG.md b/CHANGELOG.md\nindex 1a2b3c4..5d6e7f8 100644\n--- a/CHANGELOG.md\n+++ b/CHANGELOG.md\n@@ -1,3 +1,4 @@\n ## [Unreleased]\n \n+- chore: Befehle des Makefiles sind beschrieben\n \n";

const README_DIFF: &str = "diff --git a/README.md b/README.md\nindex 7c1d2e3..a4b5c6d 100644\n--- a/README.md\n+++ b/README.md\n@@ -8,6 +8,9 @@ Tower behält deine Claude-Code-Sessions im Blick.\n ## Entwicklung\n \n-Alle Befehle stehen im Makefile.\n+Alle Befehle laufen im Container und stehen im Makefile.\n+Eine Übersicht mit Beispielen gibt es in [docs/befehle.md](docs/befehle.md).\n+\n+Auf dem Host ist nur Docker nötig.\n \n ## Lizenz\n";

const NOTES_DIFF: &str = "diff --git a/notizen.txt b/notizen.txt\ndeleted file mode 100644\nindex 2f3a4b5..0000000\n--- a/notizen.txt\n+++ /dev/null\n@@ -1,3 +0,0 @@\n-make help ausprobieren\n-Befehle beschreiben\n-README verlinken\n";

/// The branch the first example session made. It has one commit: the Makefile.
fn example_branch(git: &mut FakeGit) {
    const START: &str = "4f5e6d7";
    const MAKEFILE: &str = "diff --git a/Makefile b/Makefile\nindex 8a9b0c1..2d3e4f5 100644\n--- a/Makefile\n+++ b/Makefile\n@@ -1,3 +1,4 @@\n .PHONY: help dev check test\n \n+# Zeigt alle Befehle.\n help:\n";

    git.answer(&["symbolic-ref", "--short", "-q", "HEAD"], "docs/befehle\n");
    git.answer(&["merge-base", "HEAD", "refs/heads/main"], START);
    git.answer(
        &["diff", "--name-status", "--no-renames", "-z", START],
        "M\0CHANGELOG.md\0M\0Makefile\0M\0README.md\0D\0notizen.txt\0",
    );
    let since = |path: &'static str| {
        [
            "--literal-pathspecs",
            "diff",
            "--no-color",
            "--no-ext-diff",
            START,
            "--",
            path,
        ]
    };
    git.answer(&since("Makefile"), MAKEFILE);
    git.answer(&since("CHANGELOG.md"), CHANGELOG_DIFF);
    git.answer(&since("README.md"), README_DIFF);
    git.answer(&since("notizen.txt"), NOTES_DIFF);
}

/// A new file of the first example session, and the transcript of the second one, which
/// wrote to a file the first one changed too.
fn example_files_of_sessions(files: &MemoryFileSystem) {
    files.add_file(
        format!("{EXAMPLE_WORK}/claude-code-tower/target/build.log"),
        "Compiling tower v0.1.0\nFinished dev profile\n",
    );
    for path in [
        "CHANGELOG.md",
        "Makefile",
        "README.md",
        "docker-compose.yml",
        "ui/src/lib/ProjectList.svelte",
        "ui/src/lib/ProjectList.test.ts",
    ] {
        files.add_file(format!("{EXAMPLE_WORK}/claude-code-tower/{path}"), "");
    }
    files.add_file(
        format!("{EXAMPLE_WORK}/claude-code-tower/docs/befehle.md"),
        "# Befehle\n\nAlle Befehle laufen im Container.\n\n- `make dev` startet die App mit Hot-Reload\n- `make check` prüft Format, Lint und Typen\n- `make test` lässt alle Tests laufen\n\n| Befehl | Was er tut | Wann man ihn braucht | Wie lange er dauert | Was er voraussetzt |\n| --- | --- | --- | --- | --- |\n| `make e2e` | Nimmt die Bilder der Oberfläche mit Beispieldaten auf und vergleicht sie | Nach jeder Änderung an der Oberfläche | Etwa eine Minute | Docker und das Image mit Playwright |\n| `make readme-shots` | Erneuert die Bilder im README | Vor einem Release | Etwa eine halbe Minute | Docker |\n",
    );

    for (name, picture) in EXAMPLE_PICTURES {
        files.add_file(
            format!("{EXAMPLE_WORK}/claude-code-tower/assets/{name}"),
            picture,
        );
    }

    for (path, text) in EXAMPLE_PROJECT_FILES {
        files.add_file(format!("{EXAMPLE_WORK}/claude-code-tower/{path}"), text);
    }

    let edit = |id: &str, tool: &str, path: &str| {
        json!({"type": "assistant", "timestamp": "2026-12-06T13:20:00.000Z", "message": {"content": [
            {"type": "tool_use", "id": id, "name": tool, "input": {"file_path": format!("{EXAMPLE_WORK}/claude-code-tower/{path}")}}]}}).to_string()
    };
    // Last written on 2026-12-06 at 13:20 UTC.
    files.add_file_modified(
        format!("{EXAMPLE_TRANSCRIPT_FOLDER}/beispiel-2.jsonl"),
        &[
            edit("w1", "Read", "ui/src/lib/ProjectList.svelte"),
            edit("w2", "Write", "ui/src/lib/ProjectList.test.ts"),
            edit("w3", "Edit", "README.md"),
        ]
        .join("\n"),
        SystemTime::UNIX_EPOCH + Duration::from_secs(1_796_563_207),
    );
}

/// A subagent of the first example session that searched the web, fetched pages, downloaded
/// a PDF and made text, pictures and a copy in the project of it. Everything is invented.
fn example_research(files: &MemoryFileSystem) {
    let folder = format!("{EXAMPLE_TRANSCRIPT_FOLDER}/beispiel-1/subagents");
    let call = |id: &str,
                tool: &str,
                input: serde_json::Value,
                result: &str,
                failed: bool,
                recorded: serde_json::Value,
                at: &str| {
        [
            json!({"type": "assistant", "timestamp": at, "message": {"content": [
                {"type": "tool_use", "id": id, "name": tool, "input": input}]}}),
            json!({"type": "user", "timestamp": at, "toolUseResult": recorded, "message": {"content": [
                {"type": "tool_result", "tool_use_id": id, "is_error": failed, "content": result}]}}),
        ]
        .map(|line| line.to_string())
        .join("\n")
    };
    let bash = |id: &str, command: &str, at: &str| {
        call(
            id,
            "Bash",
            json!({"command": command}),
            "",
            false,
            serde_json::Value::Null,
            at,
        )
    };
    let fetch = |id: &str, url: &str, result: &str, at: &str| {
        call(
            id,
            "WebFetch",
            json!({"url": url}),
            result,
            false,
            serde_json::Value::Null,
            at,
        )
    };

    files.add_file(
        format!("{folder}/agent-limits.meta.json"),
        &json!({"description": "Limits der Tarife recherchieren", "toolUseId": "t-recherche"})
            .to_string(),
    );
    files.add_file(
        format!("{folder}/agent-limits.jsonl"),
        &[
            call(
                "r1",
                "WebSearch",
                json!({"query": "Wochenlimit Tarife Nutzung 2026"}),
                "Web search results",
                false,
                json!({"results": [{"content": [
                    {"title": "Limits und Tarife im Überblick", "url": "https://docs.example.com/tarife/limits"},
                    {"title": "Was das Wochenlimit bedeutet", "url": "https://blog.example.org/wochenlimit"},
                    {"title": "Preisliste 2026 (PDF)", "url": "https://example.com/preise-2026.pdf"}]}]}),
                "2026-12-06T12:40:05.000Z",
            ),
            fetch(
                "r2",
                "https://docs.example.com/tarife/limits",
                "Fetched https://docs.example.com/tarife/limits (HTTP 200 OK, text/html, 18342 characters) <fetched-web-content>\n# Limits und Tarife  [Start](/)\nJeder Tarif hat ein Fenster von fünf Stunden und ein Wochenlimit.",
                "2026-12-06T12:40:20.000Z",
            ),
            fetch(
                "r3",
                "https://blog.example.org/wochenlimit",
                "The server returned HTTP 403 Forbidden. The response body was not retrieved.",
                "2026-12-06T12:40:31.000Z",
            ),
            bash(
                "r4",
                "mkdir -p /tmp/tarife && curl -sL -o /tmp/tarife/preise-2026.pdf https://example.com/preise-2026.pdf && pdftotext -layout /tmp/tarife/preise-2026.pdf && curl -sL -o /tmp/tarife/preise-2025.pdf https://example.com/preise-2025.pdf",
                "2026-12-06T12:41:02.000Z",
            ),
            bash(
                "r5",
                "pdftoppm -png -r 80 /tmp/tarife/preise-2026.pdf /tmp/tarife/seite",
                "2026-12-06T12:41:40.000Z",
            ),
            bash(
                "r6",
                &format!("cd {EXAMPLE_WORK}/claude-code-tower && cp /tmp/tarife/preise-2026.txt docs/preise-2026.txt"),
                "2026-12-06T12:42:15.000Z",
            ),
        ]
        .join("\n"),
    );

    let text = "Preisliste 2026\n\nTarif      Fenster    Wochenlimit\nPro        5 Stunden  40 Stunden\nMax        5 Stunden  240 Stunden\n";
    files.add_file("/tmp/tarife/preise-2026.pdf", "%PDF-1.7 Preisliste");
    files.add_file("/tmp/tarife/preise-2026.txt", text);
    files.add_file(
        format!("{EXAMPLE_WORK}/claude-code-tower/docs/preise-2026.txt"),
        text,
    );
    for page in ["seite-1.png", "seite-2.png", "seite-3.png"] {
        files.add_file(format!("/tmp/tarife/{page}"), "png");
    }
    // The price list of the year before is gone again: it was never put into memory.
}

/// What the first example session took from the web, by session.
fn example_session_sources() -> String {
    let core = example_core();
    let sources: BTreeMap<String, SessionSources> = ["beispiel-1"]
        .into_iter()
        .filter_map(|id| Some((id.to_string(), core.session_sources(id)?)))
        .collect();

    pretty_json(&sources)
}

#[test]
fn generated_example_session_sources_are_up_to_date() {
    assert_up_to_date("example-session-sources.json", &example_session_sources());
}

/// Pictures in the first example project, drawn as SVG so that they are text like every
/// other example file: a wide one, a high one and a square one.
const EXAMPLE_PICTURES: [(&str, &str); 3] = [
    (
        "ablauf.svg",
        r##"<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360"><rect width="640" height="360" fill="#1b1033"/><g fill="none" stroke="#7dd3fc" stroke-width="4"><rect x="50" y="130" width="140" height="100" rx="14"/><rect x="250" y="130" width="140" height="100" rx="14"/><rect x="450" y="130" width="140" height="100" rx="14"/><path d="M190 180h60M390 180h60"/></g><g fill="#f5f3ff" font-family="sans-serif" font-size="22" text-anchor="middle"><text x="120" y="188">Kern</text><text x="320" y="188">Brücke</text><text x="520" y="188">Oberfläche</text></g></svg>"##,
    ),
    (
        "skizze.svg",
        r##"<svg xmlns="http://www.w3.org/2000/svg" width="360" height="480" viewBox="0 0 360 480"><rect width="360" height="480" fill="#fdf6e3"/><rect x="40" y="40" width="280" height="60" rx="8" fill="#c084fc"/><rect x="40" y="120" width="90" height="320" rx="8" fill="#fb7185"/><rect x="150" y="120" width="170" height="320" rx="8" fill="#38bdf8"/></svg>"##,
    ),
    (
        "zeichen.svg",
        r##"<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><rect width="200" height="200" rx="40" fill="#22103f"/><path d="M60 150V70l40-30 40 30v80z" fill="none" stroke="#fb923c" stroke-width="10" stroke-linejoin="round"/><circle cx="100" cy="100" r="14" fill="#f472b6"/></svg>"##,
    ),
];

/// The example pictures as the viewer gets them, by their whole path.
fn example_pictures() -> String {
    let core = example_core();
    let pictures: BTreeMap<String, tower_core::file_view::FileView> = EXAMPLE_PICTURES
        .iter()
        .map(|(name, _)| {
            let path = format!("{EXAMPLE_WORK}/claude-code-tower/assets/{name}");
            let view = core.file_view(None, &path);
            (path, view)
        })
        .collect();

    pretty_json(&pictures)
}

#[test]
fn generated_example_pictures_are_up_to_date() {
    assert_up_to_date("example-pictures.json", &example_pictures());
}

/// The files of the example sessions that touched some, how each file of the first one
/// differs from the last commit, and which sessions are in each other's way.
#[derive(serde::Serialize)]
struct ExampleSessionFiles {
    /// By the session's id.
    files: BTreeMap<String, SessionFiles>,
    /// By the file's whole path.
    diffs: BTreeMap<String, FileDiff>,
    /// The same since the start of the branch, for the files it changed.
    #[serde(rename = "branchDiffs")]
    branch_diffs: BTreeMap<String, FileDiff>,
    conflicts: Vec<SessionConflict>,
    /// What the sessions of the first example project have been doing.
    activity: Vec<SessionActivity>,
    /// Where every open session was left.
    recent: Vec<RecentSession>,
}

fn example_session_files() -> String {
    let core = example_core();
    let files: BTreeMap<String, SessionFiles> = ["beispiel-1", "beispiel-2"]
        .into_iter()
        .filter_map(|id| Some((id.to_string(), core.session_files(id)?)))
        .collect();
    let diffs = files
        .get("beispiel-1")
        .into_iter()
        .flat_map(|listed| &listed.files)
        .filter_map(|file| {
            let diff = core.session_file_diff("beispiel-1", &file.path, false)?;
            Some((file.path.clone(), diff))
        })
        .collect();

    let branch_diffs = files
        .get("beispiel-1")
        .into_iter()
        .flat_map(|listed| &listed.files)
        .filter(|file| file.branch.is_some())
        .filter_map(|file| {
            let diff = core.session_file_diff("beispiel-1", &file.path, true)?;
            Some((file.path.clone(), diff))
        })
        .collect();

    pretty_json(&ExampleSessionFiles {
        files,
        diffs,
        branch_diffs,
        conflicts: core.file_conflicts(),
        activity: core.session_activity(&Path::new(EXAMPLE_WORK).join("claude-code-tower")),
        recent: core.recent_sessions(),
    })
}

#[test]
fn generated_example_session_files_are_up_to_date() {
    assert_up_to_date("example-session-files.json", &example_session_files());
}

/// More files of the first example project, for its tree and the search in it. Invented.
const EXAMPLE_PROJECT_FILES: [(&str, &str); 8] = [
    (".gitignore", "target/\nnode_modules/\n"),
    (
        "Cargo.toml",
        "[workspace]\nresolver = \"3\"\nmembers = [\"crates/*\"]\n",
    ),
    (
        "crates/tower-core/src/lib.rs",
        "//! The core of Tower.\n\npub mod limits;\npub mod usage;\n",
    ),
    (
        "crates/tower-core/src/limits.rs",
        "//! The limits of an account.\n\nuse crate::usage::Limit;\n\n/// The limits that count for a session.\npub struct Limits {\n    pub window: Limit,\n    pub week: Limit,\n}\n\nimpl Limits {\n    /// The limit that is used up first.\n    pub fn tightest(&self) -> &Limit {\n        if self.window.percent() > self.week.percent() {\n            &self.window\n        } else {\n            &self.week\n        }\n    }\n}\n",
    ),
    ("crates/tower-core/src/usage.rs", EXAMPLE_FILE),
    (
        "docs/adr/0001-kern-und-oberflaeche.md",
        "# Kern und Oberfläche\n\nDer Kern rechnet, die Oberfläche zeigt.\n\n## Folgen\n\n- Ein Limit berechnet nur der Kern.\n- Die Oberfläche bekommt fertige Werte.\n",
    ),
    (
        "ui/src/App.svelte",
        "<script lang=\"ts\">\n  import UsageRing from './lib/UsageRing.svelte';\n</script>\n\n<UsageRing />\n",
    ),
    (
        "ui/src/lib/UsageRing.svelte",
        "<script lang=\"ts\">\n  // How much of a limit is used, as a ring.\n  let { limit } = $props();\n</script>\n\n<svg class:full={limit.percent >= 80}></svg>\n",
    ),
];

/// The first example project as the tree and the search of the files read it.
#[derive(serde::Serialize)]
struct ExampleProjectFiles {
    /// Every folder, without what Git ignores.
    plain: ProjectTree,
    /// Every folder with everything in it.
    all: ProjectTree,
    /// The text files as the viewer gets them, by their path from the project folder on.
    views: BTreeMap<String, tower_core::file_view::FileView>,
}

fn example_project_files() -> String {
    let core = example_core();
    let views = EXAMPLE_PROJECT_FILES
        .iter()
        .map(|(path, _)| *path)
        .chain(["docs/befehle.md"])
        .map(|path| {
            let whole = format!("{EXAMPLE_WORK}/claude-code-tower/{path}");
            (path.to_string(), core.file_view(None, &whole))
        })
        .collect();

    pretty_json(&ExampleProjectFiles {
        plain: whole_example_project(&core, false),
        all: whole_example_project(&core, true),
        views,
    })
}

/// All folders of the first example project, also those in the middle of a chain.
fn whole_example_project(core: &Core, with_ignored: bool) -> ProjectTree {
    let mut paths = vec![String::new()];
    let mut read = 0;
    while read < paths.len() {
        let tree = core
            .project_tree("beispiel-1", &paths[read..=read], with_ignored)
            .expect("the session is there");
        read += 1;
        for entry in tree.folders.iter().flat_map(|folder| &folder.entries) {
            if entry.kind != ProjectEntryKind::Folder {
                continue;
            }
            let ends = entry.path.match_indices('/').map(|(at, _)| at);
            for end in ends.chain([entry.path.len()]) {
                let path = entry.path[..end].to_string();
                if !paths.contains(&path) {
                    paths.push(path);
                }
            }
        }
    }

    core.project_tree("beispiel-1", &paths, with_ignored)
        .expect("the session is there")
}

#[test]
fn generated_example_project_files_are_up_to_date() {
    assert_up_to_date("example-project-files.json", &example_project_files());
}

/// Compares the file with what the core generates now, or writes it if asked to.
fn assert_up_to_date(file_name: &str, expected: &str) {
    let path = generated_dir().join(file_name);

    if std::env::var(WRITE_VARIABLE).is_ok() {
        fs::create_dir_all(generated_dir()).expect("the folder can be created");
        fs::write(&path, expected).expect("the file can be written");
        return;
    }

    let actual = fs::read_to_string(&path).unwrap_or_default();
    assert!(
        actual == expected,
        "{file_name} is stale. Run `make bindings`."
    );
}

#[test]
fn generated_bindings_are_up_to_date() {
    assert_up_to_date("bindings.ts", &bindings());
}

#[test]
fn generated_example_app_shell_is_up_to_date() {
    assert_up_to_date("example-app-shell.json", &example_app_shell());
}

/// The example file the file view shows.
fn example_file() -> String {
    let files = MemoryFileSystem::new();
    files.add_file(
        "/home/beispiel/Projekte/claude-code-tower/src/usage.rs",
        EXAMPLE_FILE,
    );

    pretty_json(&tower_core::file_view::view(
        &files,
        Some(Path::new("/home/beispiel/Projekte/claude-code-tower")),
        "src/usage.rs",
    ))
}

const EXAMPLE_FILE: &str = r#"//! How much of a limit is used.

use std::fmt;

/// One limit of an account.
#[derive(Debug, Clone, Copy)]
pub struct Limit {
    pub used_percent: u8,
    pub resets_at_seconds: u32,
}

impl Limit {
    /// From here on the limit is close.
    const HIGH: u8 = 80;

    pub fn is_high(&self) -> bool {
        self.used_percent >= Self::HIGH
    }
}

impl fmt::Display for Limit {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{} %", self.used_percent)
    }
}
"#;

#[test]
fn generated_example_file_is_up_to_date() {
    assert_up_to_date("example-file.json", &example_file());
}

/// The example PDF as the viewer gets it: what the core says about it, and its bytes.
fn example_pdf() -> String {
    let file = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../ui/src/lib/bridge/example.pdf");
    let files = tower_core::file_system::LocalFileSystem;
    let mut view = serde_json::to_value(tower_core::file_view::view(
        &files,
        None,
        &file.to_string_lossy(),
    ))
    .expect("the view is JSON");
    view["path"] = json!("/home/beispiel/Projekte/claude-code-tower/assets/rechnung-2026-0815.pdf");

    pretty_json(&json!({
        "view": view,
        "data": tower_core::file_view::pdf_data(&files, &file),
    }))
}

#[test]
fn generated_example_pdf_is_up_to_date() {
    assert_up_to_date("example-pdf.json", &example_pdf());
}

#[test]
fn generated_example_git_log_is_up_to_date() {
    assert_up_to_date(
        "example-git-log.json",
        &pretty_json(&crate::example_git_log::example_git_log()),
    );
}

#[test]
fn generated_example_merge_requests_are_up_to_date() {
    assert_up_to_date(
        "example-merge-requests.json",
        &pretty_json(&crate::example_merge_requests::example_merge_requests()),
    );
}

#[test]
fn generated_example_merge_request_review_is_up_to_date() {
    assert_up_to_date(
        "example-merge-request-review.json",
        &pretty_json(&crate::example_merge_requests::example_merge_request_review()),
    );
}

#[test]
fn generated_example_workflow_is_up_to_date() {
    assert_up_to_date(
        "example-workflow.json",
        &pretty_json(&crate::example_workflow::example_workflow()),
    );
}

#[test]
fn generated_example_stashes_are_up_to_date() {
    assert_up_to_date("example-stashes.json", &example_stashes());
}

#[test]
fn generated_example_projects_are_up_to_date() {
    assert_up_to_date("example-projects.json", &example_projects());
}

#[test]
fn generated_example_resumable_sessions_are_up_to_date() {
    assert_up_to_date(
        "example-resumable-sessions.json",
        &example_resumable_sessions(),
    );
}

#[test]
fn generated_example_sessions_are_up_to_date() {
    assert_up_to_date("example-sessions.json", &example_sessions());
}
