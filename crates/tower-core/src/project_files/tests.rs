use std::path::PathBuf;

use super::text_search::{MOST_LINES, MOST_LINES_PER_FILE};
use super::*;
use crate::file_system::MemoryFileSystem;
use crate::git_changes;
use crate::git_stash::FakeGit;

const FOLDER: &str = "/work/station";

/// What Git says, as the entries of `git status` would.
fn status(entries: &[&str]) -> GitStatus {
    let mut git = FakeGit::new();
    git.answer(&["rev-parse", "--show-prefix"], "\n");
    git.answer(
        &["status", "--porcelain=v1", "-z", "--ignored"],
        &[entries, &[""]].concat().join("\0"),
    );

    git_changes::status(&git, Path::new(FOLDER))
}

fn no_repository() -> GitStatus {
    git_changes::status(&FakeGit::new(), Path::new(FOLDER))
}

fn files(of: &[(&str, &str)]) -> MemoryFileSystem {
    let files = MemoryFileSystem::new();
    for (path, text) in of {
        files.add_file(PathBuf::from(FOLDER).join(path), text);
    }

    files
}

fn project<'a>(files: &'a MemoryFileSystem, status: &'a GitStatus) -> Project<'a> {
    Project {
        file_system: files,
        status,
        folder: Path::new(FOLDER),
        with_ignored: false,
    }
}

fn names(project: &Project, path: &str) -> Vec<String> {
    tree(project, &[path.to_string()])
        .folders
        .into_iter()
        .flat_map(|folder| folder.entries)
        .map(|entry| entry.name)
        .collect()
}

fn found_paths(project: &Project, text: &str) -> Vec<String> {
    find_files(project, text, &RunningSearch::default().start())
        .unwrap()
        .files
        .into_iter()
        .map(|file| file.path)
        .collect()
}

fn lines(project: &Project, text: &str) -> FoundLines {
    find_text(project, text, &RunningSearch::default().start()).unwrap()
}

fn joined(parts: &[TextPart]) -> String {
    parts.iter().map(|part| part.text.as_str()).collect()
}

#[test]
fn a_folder_lists_folders_first_and_numbers_by_their_value() {
    let files = files(&[
        ("page 10.txt", ""),
        ("page 9.txt", ""),
        ("Makefile", ""),
        ("ui/App.svelte", ""),
        ("Docs/a.md", ""),
        (".git/HEAD", ""),
    ]);

    let found = names(&project(&files, &no_repository()), "");

    assert_eq!(
        found,
        ["Docs", "ui", "Makefile", "page 9.txt", "page 10.txt"]
    );
}

#[test]
fn a_chain_of_folders_with_nothing_else_is_one_entry() {
    let files = files(&[
        ("crates/core/src/lib.rs", ""),
        ("crates/core/src/a/b.rs", ""),
    ]);
    let status = no_repository();
    let project = project(&files, &status);

    let top = tree(&project, &[String::new(), "crates/core/src".to_string()]);

    assert_eq!(top.folders[0].entries[0].name, "crates/core/src");
    assert_eq!(top.folders[0].entries[0].path, "crates/core/src");
    assert_eq!(top.folders[1].entries.len(), 2);
    assert!(!top.in_repository);
}

#[test]
fn entries_carry_what_git_says_and_ignored_ones_are_left_out() {
    let files = files(&[
        ("a.rs", ""),
        ("b.rs", ""),
        ("new/c.rs", ""),
        ("target/build.log", ""),
    ]);
    let status = status(&[" M a.rs", "?? new/", "!! target/", " D gone.rs"]);
    let without = project(&files, &status);
    let with = Project {
        with_ignored: true,
        ..without
    };

    let listed: Vec<(String, GitState)> = tree(&without, &[String::new(), "new".to_string()])
        .folders
        .into_iter()
        .flat_map(|folder| folder.entries)
        .map(|entry| (entry.path, entry.git))
        .collect();

    assert_eq!(
        listed,
        [
            ("new".to_string(), GitState::Untracked),
            ("a.rs".to_string(), GitState::Modified),
            ("b.rs".to_string(), GitState::Unchanged),
            ("new/c.rs".to_string(), GitState::Untracked),
        ]
    );
    assert_eq!(names(&with, ""), ["new", "target", "a.rs", "b.rs"]);
}

#[test]
fn a_link_to_a_folder_is_listed_but_not_searched() {
    let files = files(&[("a.txt", "wanted")]);
    files.add_linked_folder("/work/station/link");
    let status = no_repository();
    let project = project(&files, &status);

    let entries = tree(&project, &[String::new()]).folders.remove(0).entries;

    assert_eq!(entries[0].kind, ProjectEntryKind::LinkedFolder);
    assert_eq!(lines(&project, "wanted").files, 1);
}

#[test]
fn nothing_outside_the_project_is_read() {
    let files = files(&[("a.txt", "")]);
    files.add_file("/work/other/secret.txt", "");
    files.add_file("/etc/passwd", "");
    let status = no_repository();

    let found = tree(
        &project(&files, &status),
        &[
            "../other".to_string(),
            "/etc".to_string(),
            "gone".to_string(),
        ],
    );

    assert_eq!(found.folders, []);
}

#[test]
fn files_are_found_by_all_words_the_best_fit_first() {
    let files = files(&[
        ("ui/src/lib/GitLog.svelte", ""),
        ("ui/git/helper.svelte", ""),
        ("ui/git.svelte", ""),
        ("ui/MyGit.svelte", ""),
        ("git.rs", ""),
    ]);
    let status = no_repository();
    let project = project(&files, &status);

    assert_eq!(
        found_paths(&project, "GIT svelte"),
        [
            "ui/git.svelte",
            "ui/src/lib/GitLog.svelte",
            "ui/MyGit.svelte",
            "ui/git/helper.svelte",
        ]
    );
    assert_eq!(found_paths(&project, "nothing"), Vec::<String>::new());
}

#[test]
fn a_found_file_has_the_places_marked_in_name_and_folder() {
    let files = files(&[("ui/git/GitLog.svelte", "")]);
    let status = no_repository();

    let turns = RunningSearch::default();
    let found = find_files(&project(&files, &status), "git", &turns.start()).unwrap();

    let file = &found.files[0];
    assert_eq!(joined(&file.name), "GitLog.svelte");
    assert_eq!(joined(&file.folder), "ui/git");
    assert!(file.name[0].found);
    assert!(file.folder[1].found);
}

#[test]
fn only_so_many_files_are_given() {
    let files = MemoryFileSystem::new();
    for number in 0..=MOST_FILES {
        files.add_file(format!("{FOLDER}/file{number}.txt"), "");
    }
    let status = no_repository();

    let turns = RunningSearch::default();
    let found = find_files(&project(&files, &status), "file", &turns.start()).unwrap();

    assert_eq!(found.files.len(), MOST_FILES);
    assert!(found.more);
}

#[test]
fn a_text_is_found_line_by_line_in_the_order_of_the_tree() {
    let files = files(&[
        ("z.txt", "one\r\n  Über uns, über alle\r\n"),
        ("a/b.txt", "ÜBER"),
        ("c.txt", "nothing"),
    ]);
    let status = no_repository();

    let found = lines(&project(&files, &status), " über ");

    let places: Vec<(&str, u32, String)> = found
        .lines
        .iter()
        .map(|line| (line.path.as_str(), line.line, joined(&line.text)))
        .collect();
    assert_eq!(
        places,
        [
            ("a/b.txt", 1, "ÜBER".to_string()),
            ("z.txt", 2, "Über uns, über alle".to_string()),
        ]
    );
    assert_eq!(found.files, 2);
    let marked = found.lines[1].text.iter().filter(|part| part.found);
    assert_eq!(marked.count(), 2);
}

#[test]
fn pictures_pdfs_and_files_that_are_no_text_are_passed_over() {
    let files = files(&[
        ("a.svg", "wanted"),
        ("b.pdf", "wanted"),
        ("c.bin", "wanted\0"),
        ("d.txt", "wanted"),
    ]);
    let status = no_repository();

    let found = lines(&project(&files, &status), "wanted");

    assert_eq!(found.lines.len(), 1);
    assert_eq!(found.lines[0].path, "d.txt");
}

#[test]
fn ignored_files_are_searched_only_when_asked() {
    let files = files(&[("target/a.txt", "wanted")]);
    let status = status(&["!! target/"]);
    let without = project(&files, &status);

    assert_eq!(lines(&without, "wanted").files, 0);
    let with = Project {
        with_ignored: true,
        ..without
    };
    assert_eq!(lines(&with, "wanted").files, 1);
}

#[test]
fn a_long_line_is_cut_around_the_first_place() {
    let line = format!("{}wanted{}", "a ".repeat(400), " b".repeat(400));
    let files = files(&[("a.txt", &line)]);
    let status = no_repository();

    let found = lines(&project(&files, &status), "wanted");

    let text = joined(&found.lines[0].text);
    assert!(text.starts_with('…') && text.ends_with('…'));
    assert!(text.contains("wanted"));
    assert!(text.chars().count() < 250);
}

#[test]
fn a_file_and_the_whole_search_give_only_so_many_lines() {
    let many = "wanted\n".repeat(MOST_LINES_PER_FILE + 1);
    let one = files(&[("a.txt", &many)]);
    let all = MemoryFileSystem::new();
    for number in 0..=(MOST_LINES / MOST_LINES_PER_FILE) {
        all.add_file(
            format!("{FOLDER}/{number}.txt"),
            &"wanted\n".repeat(MOST_LINES_PER_FILE),
        );
    }
    let status = no_repository();

    let in_one = lines(&project(&one, &status), "wanted");
    let in_all = lines(&project(&all, &status), "wanted");

    assert_eq!(
        (in_one.lines.len(), in_one.more),
        (MOST_LINES_PER_FILE, true)
    );
    assert_eq!((in_all.lines.len(), in_all.more), (MOST_LINES, true));
}

#[test]
fn one_letter_is_too_short_for_the_content() {
    let files = files(&[("a.txt", "a")]);
    let status = no_repository();

    assert!(lines(&project(&files, &status), " a ").too_short);
}

#[test]
fn a_search_gives_up_when_another_one_starts_or_it_is_ended() {
    let files = files(&[("a.txt", "wanted")]);
    let status = no_repository();
    let project = project(&files, &status);
    let running = RunningSearch::default();

    let first = running.start();
    let second = running.start();

    assert_eq!(find_text(&project, "wanted", &first), None);
    assert_eq!(find_files(&project, "a", &first), None);
    assert!(find_text(&project, "wanted", &second).is_some());
    running.cancel();
    assert_eq!(find_text(&project, "wanted", &second), None);
}
