//! The example history the Git log shows without a core (spec 0021). Its graph is laid out by
//! the core, like that of a real one.

use std::collections::BTreeMap;

use serde::Serialize;
use tower_core::git_changes::{FileDiff, GitState};
use tower_core::git_commit::{CommitDetail, CommitFile, Signature};
use tower_core::git_graph::lay_out;
use tower_core::git_log::{GitAuthor, GitLogCommit};
use tower_core::git_refs::{GitRef, GitRefKind, GitRefs};

const ADA: (&str, &str) = ("Ada Beispiel", "ada@beispiel.org");
const GRACE: (&str, &str) = ("Grace Muster", "grace@muster.org");

/// 2026-12-05 16:20 UTC, when the newest commit was made.
const NEWEST: u32 = 1_796_487_600;
const HOUR: u32 = 3600;

/// Short id, short ids of the parents, author, hours before the newest commit, subject.
type Row = (
    &'static str,
    &'static [&'static str],
    (&'static str, &'static str),
    u32,
    &'static str,
);

const HISTORY: &[Row] = &[
    (
        "c4d1e7a",
        &["9b3f2c8"],
        ADA,
        0,
        "Projektübersicht zeigt die letzten Änderungen",
    ),
    (
        "9b3f2c8",
        &["7e5a1d4", "3c8b9f0"],
        ADA,
        2,
        "Merge branch 'feature/usage'",
    ),
    (
        "5f0a6b2",
        &["1a7c3e9"],
        GRACE,
        3,
        "Suche findet Wörter mit Umlauten",
    ),
    (
        "3c8b9f0",
        &["8d2e4a6"],
        GRACE,
        5,
        "Ab 80 Prozent färbt sich der Balken",
    ),
    (
        "8d2e4a6",
        &["1a7c3e9"],
        GRACE,
        7,
        "Limits stehen als Balken in der Seitenleiste",
    ),
    (
        "7e5a1d4",
        &["1a7c3e9"],
        ADA,
        9,
        "Befehle des Makefiles beschrieben",
    ),
    (
        "6b9d0c3",
        &["2f4e8a1"],
        ADA,
        26,
        "Entwurf: Einstellungen in zwei Spalten",
    ),
    ("1a7c3e9", &["2f4e8a1"], ADA, 28, "Release 0.6.0"),
    (
        "2f4e8a1",
        &["d3a9c57", "e8f1b64"],
        GRACE,
        30,
        "Merge branch 'fix/scroll'",
    ),
    (
        "e8f1b64",
        &["a0c7d25"],
        GRACE,
        33,
        "Konsole behält beim Wechsel ihre Stelle",
    ),
    (
        "d3a9c57",
        &["a0c7d25"],
        ADA,
        50,
        "Projekte lassen sich umbenennen",
    ),
    (
        "a0c7d25",
        &["b6e2f98"],
        ADA,
        54,
        "Tastenkürzel für die Projekte 1 bis 9",
    ),
    (
        "b6e2f98",
        &["4c1d7e3"],
        GRACE,
        75,
        "Schriftgröße der Konsole einstellbar",
    ),
    ("4c1d7e3", &["0f9a5b6"], ADA, 98, "Release 0.5.0"),
    (
        "0f9a5b6",
        &["e2c8d41"],
        ADA,
        99,
        "Sessions früherer Tage lassen sich fortsetzen",
    ),
    (
        "e2c8d41",
        &["7a3b6f5"],
        GRACE,
        122,
        "Ton, wenn eine Session auf Antwort wartet",
    ),
    (
        "7a3b6f5",
        &["c9e0d18"],
        ADA,
        125,
        "Kontingent in der Titelleiste",
    ),
    (
        "c9e0d18",
        &["5d4f2a7"],
        ADA,
        148,
        "Seitenleiste lässt sich verbreitern",
    ),
    (
        "5d4f2a7",
        &["f1b8c36"],
        GRACE,
        171,
        "Mehrere Sessions je Projekt",
    ),
    ("f1b8c36", &["83e6a9d"], ADA, 196, "Release 0.4.0"),
    (
        "83e6a9d",
        &["b2d7f04"],
        ADA,
        199,
        "Dateien in das Eingabefeld ziehen",
    ),
    (
        "b2d7f04",
        &["6a5c1e8"],
        GRACE,
        220,
        "Deutsche und englische Texte",
    ),
    ("6a5c1e8", &["d90f3b7"], ADA, 244, "Konsole mit Farben"),
    (
        "d90f3b7",
        &["2e7a4c9"],
        ADA,
        268,
        "Projekte hinzufügen und entfernen",
    ),
    (
        "2e7a4c9",
        &[],
        ADA,
        292,
        "Anfang: ein Fenster und eine Session",
    ),
];

/// Full ids are the short one over and over.
fn id(short: &str) -> String {
    short.chars().cycle().take(40).collect()
}

fn signature((name, email): (&str, &str), at_seconds: u32) -> Signature {
    Signature {
        name: name.to_string(),
        email: email.to_string(),
        at_seconds,
    }
}

fn commits() -> Vec<GitLogCommit> {
    let mut commits: Vec<GitLogCommit> = HISTORY
        .iter()
        .map(|(short, parents, author, hours, subject)| GitLogCommit {
            id: id(short),
            parents: parents.iter().map(|parent| id(parent)).collect(),
            author: author.0.to_string(),
            email: author.1.to_string(),
            at_seconds: NEWEST - hours * HOUR,
            subject: (*subject).to_string(),
            graph: None,
        })
        .collect();

    let rows = lay_out(
        commits
            .iter()
            .map(|commit| (commit.id.as_str(), commit.parents.as_slice())),
        &mut Vec::new(),
    );
    for (commit, row) in commits.iter_mut().zip(rows) {
        commit.graph = Some(row);
    }
    commits
}

fn branch(name: &str, commit: &str, upstream: Option<(u32, u32)>) -> GitRef {
    GitRef {
        id: format!("refs/heads/{name}"),
        kind: GitRefKind::Local,
        name: name.to_string(),
        remote: None,
        commit: id(commit),
        current: name == "main",
        upstream: upstream.map(|_| format!("refs/remotes/origin/{name}")),
        ahead: upstream.map_or(0, |(ahead, _)| ahead),
        behind: upstream.map_or(0, |(_, behind)| behind),
    }
}

fn remote_branch(name: &str, commit: &str) -> GitRef {
    GitRef {
        id: format!("refs/remotes/origin/{name}"),
        kind: GitRefKind::Remote,
        name: name.to_string(),
        remote: Some("origin".to_string()),
        commit: id(commit),
        current: false,
        upstream: None,
        ahead: 0,
        behind: 0,
    }
}

fn tag(name: &str, commit: &str) -> GitRef {
    GitRef {
        id: format!("refs/tags/{name}"),
        kind: GitRefKind::Tag,
        remote: None,
        ..remote_branch(name, commit)
    }
}

fn refs() -> GitRefs {
    GitRefs {
        root: "/home/beispiel/Projekte/claude-code-tower".to_string(),
        head: Some(id("c4d1e7a")),
        refs: vec![
            branch("feature/usage", "3c8b9f0", Some((0, 0))),
            branch("fix/scroll", "e8f1b64", Some((0, 2))),
            branch("main", "c4d1e7a", Some((4, 0))),
            branch("settings/layout", "6b9d0c3", None),
            remote_branch("feature/usage", "3c8b9f0"),
            remote_branch("fix/search", "5f0a6b2"),
            remote_branch("main", "7e5a1d4"),
            tag("v0.4.0", "f1b8c36"),
            tag("v0.5.0", "4c1d7e3"),
            tag("v0.6.0", "1a7c3e9"),
        ],
        unpushed: ["c4d1e7a", "9b3f2c8"].map(id).to_vec(),
        remote_only: vec![id("5f0a6b2")],
        remotes: vec!["origin".to_string()],
        fetched_seconds: Some(NEWEST + HOUR),
    }
}

fn file(path: &str, state: GitState, added: u32, removed: u32) -> CommitFile {
    CommitFile {
        path: path.to_string(),
        before: None,
        state,
        added: Some(added),
        removed: Some(removed),
    }
}

/// What the commits changed. One that is not told apart changed the changelog.
fn files(short: &str) -> Vec<CommitFile> {
    match short {
        "c4d1e7a" => vec![
            file("CHANGELOG.md", GitState::Modified, 1, 0),
            file("crates/tower-core/src/project.rs", GitState::Modified, 4, 1),
            CommitFile {
                before: Some("ui/src/lib/ProjectPage.svelte".to_string()),
                ..file(
                    "ui/src/lib/ProjectOverview.svelte",
                    GitState::Modified,
                    12,
                    3,
                )
            },
            file("ui/src/lib/RecentChanges.svelte", GitState::Added, 48, 0),
            file("ui/src/lib/oldChanges.ts", GitState::Deleted, 0, 22),
        ],
        "9b3f2c8" | "3c8b9f0" | "8d2e4a6" => vec![
            file("src/usage.ts", GitState::Modified, 5, 1),
            file("src/UsageBar.svelte", GitState::Added, 31, 0),
        ],
        _ => vec![file("CHANGELOG.md", GitState::Modified, 1, 0)],
    }
}

fn detail(commit: &GitLogCommit, short: &str) -> CommitDetail {
    let author = (commit.author.as_str(), commit.email.as_str());
    let body = match short {
        "c4d1e7a" => {
            "\n\nDie Übersicht nennt die zehn Dateien, die zuletzt geändert wurden, und wer es war.\nEin Klick öffnet die Datei im Betrachter."
        }
        _ => "",
    };
    let branches: &[&str] = match short {
        "c4d1e7a" | "9b3f2c8" => &["main"],
        "5f0a6b2" => &["origin/fix/search"],
        "6b9d0c3" => &["settings/layout"],
        "3c8b9f0" | "8d2e4a6" => &["feature/usage", "main", "origin/feature/usage"],
        "7e5a1d4" => &["main", "origin/main"],
        _ => &[
            "main",
            "feature/usage",
            "origin/feature/usage",
            "origin/fix/search",
            "origin/main",
        ],
    };

    CommitDetail {
        id: commit.id.clone(),
        parents: commit.parents.clone(),
        author: signature(author, commit.at_seconds),
        // Grace's commits came in through Ada.
        committer: (short == "5f0a6b2").then(|| signature(ADA, commit.at_seconds + HOUR)),
        message: format!("{}{body}", commit.subject),
        branches: branches.iter().map(ToString::to_string).collect(),
        files: files(short),
    }
}

fn diff(language: &str, diff: &str) -> FileDiff {
    FileDiff {
        diff: diff.to_string(),
        language: language.to_string(),
        image: None,
        missing: false,
        shortened: false,
        compared: true,
        edits: Vec::new(),
    }
}

/// How the files differ, by their paths.
fn diffs() -> BTreeMap<&'static str, FileDiff> {
    BTreeMap::from([
        (
            "CHANGELOG.md",
            diff(
                "markdown",
                "diff --git a/CHANGELOG.md b/CHANGELOG.md\n--- a/CHANGELOG.md\n+++ b/CHANGELOG.md\n@@ -1,3 +1,4 @@\n ## [Unreleased]\n \n+- feat: Die Übersicht eines Projekts zeigt die letzten Änderungen\n - fix: Konsole behält beim Wechsel ihre Stelle\n",
            ),
        ),
        (
            "crates/tower-core/src/project.rs",
            diff(
                "rust",
                "diff --git a/crates/tower-core/src/project.rs b/crates/tower-core/src/project.rs\n--- a/crates/tower-core/src/project.rs\n+++ b/crates/tower-core/src/project.rs\n@@ -12,5 +12,8 @@ impl Project {\n     /// The files that changed last, the newest first.\n-    pub fn changes(&self) -> Vec<Change> {\n+    pub fn changes(&self, count: usize) -> Vec<Change> {\n+        let mut changes = self.changes.clone();\n+        changes.truncate(count);\n+        changes\n     }\n }\n",
            ),
        ),
        (
            "src/usage.ts",
            diff(
                "typescript",
                "diff --git a/src/usage.ts b/src/usage.ts\n--- a/src/usage.ts\n+++ b/src/usage.ts\n@@ -1,3 +1,7 @@\n export function percent(used: number): string {\n-  return used + '%';\n+  return `${Math.round(used)} %`;\n }\n+\n+export function isHigh(used: number): boolean {\n+  return used >= 80;\n+}\n",
            ),
        ),
    ])
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ExampleGitLog {
    refs: GitRefs,
    commits: Vec<GitLogCommit>,
    authors: Vec<GitAuthor>,
    details: BTreeMap<String, CommitDetail>,
    diffs: BTreeMap<&'static str, FileDiff>,
}

pub fn example_git_log() -> impl Serialize {
    let commits = commits();
    let details = commits
        .iter()
        .zip(HISTORY)
        .map(|(commit, row)| (commit.id.clone(), detail(commit, row.0)))
        .collect();
    let author = |(name, email): (&str, &str), me| GitAuthor {
        name: name.to_string(),
        email: email.to_string(),
        me,
    };

    ExampleGitLog {
        refs: refs(),
        commits,
        authors: vec![author(ADA, true), author(GRACE, false)],
        details,
        diffs: diffs(),
    }
}
