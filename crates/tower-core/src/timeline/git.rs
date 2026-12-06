//! What a `git` command changes: branches, commits, pushes, stashes and files.
//!
//! Git cannot be asked here, so a word is taken for a branch only where the command leaves
//! little doubt. A change that is not reported is better than one that did not happen.

use super::files;
use super::shell::positionals;
use super::{Change, TimelineKind};

/// Options before the subcommand whose next word is their value, as in `git -C dir status`.
const GLOBAL_OPTIONS_WITH_VALUE: [&str; 5] =
    ["-C", "-c", "--git-dir", "--work-tree", "--namespace"];
const CHECKOUT_OPTIONS_WITH_VALUE: [&str; 2] = ["--conflict", "--pathspec-from-file"];
const PUSH_OPTIONS_WITH_VALUE: [&str; 5] =
    ["-o", "--push-option", "--repo", "--receive-pack", "--exec"];
/// The options with which `git branch <name>` still creates a branch. With any other option
/// it lists branches or configures one.
const BRANCH_CREATION_OPTIONS: [&str; 6] = ["-f", "--force", "-t", "--track", "--no-track", "-q"];
/// With one of these a merge or rebase in progress is given up or only looked at.
const NOT_CONTINUING: [&str; 4] = ["--abort", "--quit", "--show-current-patch", "--edit-todo"];
const RESET_MODES: [&str; 5] = ["--hard", "--soft", "--mixed", "--keep", "--merge"];

/// The changes of one `git` command, given the words after `git`.
pub(super) fn changes(arguments: &[String]) -> Vec<Change> {
    let Some((subcommand, arguments)) = subcommand(arguments) else {
        return Vec::new();
    };

    match subcommand {
        "rm" => removed(arguments),
        "mv" => files::moved(arguments),
        "checkout" => checkout(arguments),
        "switch" => switch(arguments),
        "branch" => branch(arguments),
        "merge" | "rebase" => continued(subcommand, arguments),
        "pull" => pull(arguments),
        "reset" => reset(arguments),
        "commit" => commit(arguments),
        "push" => push(arguments),
        "stash" => stash(arguments),
        _ => Vec::new(),
    }
}

/// Skips the options before the subcommand.
fn subcommand(arguments: &[String]) -> Option<(&str, &[String])> {
    let mut rest = arguments;

    loop {
        let (first, others) = rest.split_first()?;
        if !first.starts_with('-') {
            return Some((first, others));
        }

        rest = if GLOBAL_OPTIONS_WITH_VALUE.contains(&first.as_str()) {
            others.get(1..)?
        } else {
            others
        };
    }
}

/// One of the options is among the arguments, before any `--`.
fn has_option(arguments: &[String], options: &[&str]) -> bool {
    arguments
        .iter()
        .take_while(|argument| *argument != "--")
        .any(|argument| options.contains(&argument.as_str()))
}

/// One of the one-letter options is given, alone or in a group like `-dr`, or its long form.
fn has_flag(arguments: &[String], letters: [char; 2], long_form: &str) -> bool {
    arguments
        .iter()
        .take_while(|argument| *argument != "--")
        .any(|argument| {
            let is_group_of_letters = argument.starts_with('-') && !argument.starts_with("--");
            argument == long_form || (is_group_of_letters && argument.contains(letters))
        })
}

/// The word after the first of the options.
fn value_of<'a>(arguments: &'a [String], options: &[&str]) -> Option<&'a str> {
    let position = arguments
        .iter()
        .position(|argument| options.contains(&argument.as_str()))?;
    let value = arguments.get(position + 1)?;

    Some(value.as_str())
}

/// The subcommand with its arguments as written, for changes whose kind does not say what
/// was done to the branch.
fn described(subcommand: &str, arguments: &[String]) -> String {
    let mut words = vec![subcommand];
    words.extend(arguments.iter().map(String::as_str));
    words.join(" ")
}

fn one(kind: TimelineKind, subject: &str) -> Vec<Change> {
    vec![Change::new(kind, subject)]
}

/// `git rm --cached` only stops tracking a file and leaves it where it is.
fn removed(arguments: &[String]) -> Vec<Change> {
    if has_option(arguments, &["--cached", "--dry-run", "-n"]) {
        return Vec::new();
    }
    files::removed(arguments)
}

fn checkout(arguments: &[String]) -> Vec<Change> {
    if let Some(name) = value_of(arguments, &["-b", "-B", "--orphan"]) {
        return one(TimelineKind::BranchCreated, name);
    }

    // These forms restore files and leave the branch alone.
    let restores_files = arguments.iter().any(|argument| argument == "--")
        || has_option(arguments, &["-p", "--patch", "--ours", "--theirs"]);
    if restores_files {
        return Vec::new();
    }

    match positionals(arguments, &CHECKOUT_OPTIONS_WITH_VALUE).as_slice() {
        [target] if !looks_like_path(target) => one(TimelineKind::BranchUpdated, target),
        _ => Vec::new(),
    }
}

/// `git checkout <word>` restores a file if the word is no branch. A word that could be a
/// path is not reported as a branch, even though a branch may be named like this.
fn looks_like_path(word: &str) -> bool {
    let names_a_place = word == "."
        || word.starts_with(['/', '~'])
        || word.starts_with("./")
        || word.starts_with("../");
    if names_a_place || word.ends_with('/') || word.contains('*') {
        return true;
    }

    let name = word.rsplit('/').next().unwrap_or(word);
    let Some((_, extension)) = name.rsplit_once('.') else {
        return false;
    };

    // `v1.2` is a version, `main.rs` a file.
    extension
        .chars()
        .all(|character| character.is_ascii_alphanumeric())
        && extension
            .chars()
            .any(|character| character.is_ascii_alphabetic())
}

fn switch(arguments: &[String]) -> Vec<Change> {
    let creating = ["-c", "-C", "--create", "--force-create", "--orphan"];
    if let Some(name) = value_of(arguments, &creating) {
        return one(TimelineKind::BranchCreated, name);
    }

    match positionals(arguments, &[]).first() {
        Some(target) => one(TimelineKind::BranchUpdated, target),
        None => Vec::new(),
    }
}

fn branch(arguments: &[String]) -> Vec<Change> {
    let names = positionals(arguments, &[]);

    if has_flag(arguments, ['d', 'D'], "--delete") {
        return names
            .into_iter()
            .map(|name| Change::new(TimelineKind::BranchDeleted, name))
            .collect();
    }
    if has_flag(arguments, ['m', 'M'], "--move") {
        return one(TimelineKind::BranchUpdated, &described("branch", arguments));
    }

    let created = if has_flag(arguments, ['c', 'C'], "--copy") {
        names.last()
    } else if has_only_creation_options(arguments) {
        names.first()
    } else {
        None
    };
    match created {
        Some(name) => one(TimelineKind::BranchCreated, name),
        None => Vec::new(),
    }
}

fn has_only_creation_options(arguments: &[String]) -> bool {
    arguments.iter().all(|argument| {
        !argument.starts_with('-') || BRANCH_CREATION_OPTIONS.contains(&argument.as_str())
    })
}

/// `git merge` and `git rebase`, also when they continue after a conflict.
fn continued(subcommand: &str, arguments: &[String]) -> Vec<Change> {
    if has_option(arguments, &NOT_CONTINUING) {
        return Vec::new();
    }
    one(
        TimelineKind::BranchUpdated,
        &described(subcommand, arguments),
    )
}

fn pull(arguments: &[String]) -> Vec<Change> {
    if has_option(arguments, &["--dry-run"]) {
        return Vec::new();
    }
    one(TimelineKind::BranchUpdated, &described("pull", arguments))
}

/// `git reset` moves the branch, or only takes files out of the index. The second is no
/// change to a branch: with paths, or without a mode and without a commit to move to.
fn reset(arguments: &[String]) -> Vec<Change> {
    let names_paths = arguments.iter().any(|argument| argument == "--")
        || has_option(arguments, &["-p", "--patch"]);
    if names_paths {
        return Vec::new();
    }

    let targets = positionals(arguments, &[]);
    let moves_the_branch = match targets.as_slice() {
        [] | ["HEAD"] => has_option(arguments, &RESET_MODES),
        [target] => !looks_like_path(target),
        _ => false,
    };
    if !moves_the_branch {
        return Vec::new();
    }

    one(TimelineKind::BranchUpdated, &described("reset", arguments))
}

fn commit(arguments: &[String]) -> Vec<Change> {
    if has_option(arguments, &["--dry-run"]) {
        return Vec::new();
    }
    one(TimelineKind::Commit, &first_line(message(arguments)))
}

/// The value of `-m`, also at the end of a group like `-am`, of `--message` or `--message=`.
fn message(arguments: &[String]) -> &str {
    for (index, argument) in arguments.iter().enumerate() {
        if let Some(message) = argument.strip_prefix("--message=") {
            return message;
        }

        let is_group_ending_in_m =
            argument.starts_with('-') && !argument.starts_with("--") && argument.ends_with('m');
        if argument == "--message" || is_group_ending_in_m {
            return arguments.get(index + 1).map_or("", String::as_str);
        }
    }

    ""
}

/// The first line of a message that is not empty. A message that is read from a heredoc,
/// `$(cat <<'EOF' ... EOF )`, is the body of that heredoc.
fn first_line(message: &str) -> String {
    let text = heredoc_body(message).unwrap_or(message);

    text.lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or_default()
        .to_string()
}

fn heredoc_body(message: &str) -> Option<&str> {
    let (opening, rest) = message.trim_start().strip_prefix("$(")?.split_once('\n')?;
    let (_, end) = opening.split_once("<<")?;
    let end = end.trim_matches(['-', ' ', '\t', '\'', '"', '\\']);

    let mut length = 0;
    for line in rest.split_inclusive('\n') {
        if line.trim() == end {
            break;
        }
        length += line.len();
    }
    rest.get(..length)
}

/// A push, and the branches it deletes on the remote (`--delete name` or `:name`). Those
/// are named `remote/name` to tell them from local branches.
fn push(arguments: &[String]) -> Vec<Change> {
    if has_option(arguments, &["--dry-run", "-n"]) {
        return Vec::new();
    }

    let names = positionals(arguments, &PUSH_OPTIONS_WITH_VALUE);
    let Some((remote, refspecs)) = names.split_first() else {
        return one(TimelineKind::Push, "");
    };
    let deletes_all = has_option(arguments, &["--delete", "-d"]);

    let mut pushed = vec![*remote];
    let mut deletions = Vec::new();
    for refspec in refspecs {
        let deleted = if deletes_all {
            Some(*refspec)
        } else {
            refspec.strip_prefix(':')
        };

        match deleted {
            Some(name) => deletions.push(Change::new(
                TimelineKind::BranchDeleted,
                &format!("{remote}/{name}"),
            )),
            None => pushed.push(*refspec),
        }
    }

    // A push that only deletes branches sends nothing.
    let only_deletes = !deletions.is_empty() && pushed.len() == 1;
    let mut changes = Vec::new();
    if !only_deletes {
        changes.push(Change::new(TimelineKind::Push, &pushed.join(" ")));
    }
    changes.append(&mut deletions);
    changes
}

fn stash(arguments: &[String]) -> Vec<Change> {
    // `git stash` and `git stash -u` are short for `git stash push`.
    let (action, arguments) = match arguments.split_first() {
        Some((first, rest)) if !first.starts_with('-') => (first.as_str(), rest),
        _ => ("push", arguments),
    };
    let names = positionals(arguments, &[]);
    let reference = names.first().copied().unwrap_or_default();

    match action {
        "push" => one(TimelineKind::StashCreated, &first_line(message(arguments))),
        // The older form takes its message as plain words.
        "save" => one(TimelineKind::StashCreated, &names.join(" ")),
        "apply" => one(TimelineKind::StashUpdated, reference),
        // A pop applies the stash and then drops it: both happen, so both are reported.
        "pop" => vec![
            Change::new(TimelineKind::StashUpdated, reference),
            Change::new(TimelineKind::StashDeleted, reference),
        ],
        "drop" => one(TimelineKind::StashDeleted, reference),
        "clear" => one(TimelineKind::StashDeleted, ""),
        // Creates a branch from the stash and drops the stash.
        "branch" => vec![
            Change::new(TimelineKind::BranchCreated, reference),
            Change::new(
                TimelineKind::StashDeleted,
                names.get(1).copied().unwrap_or_default(),
            ),
        ],
        _ => Vec::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::super::shell::simple_commands;
    use super::*;

    /// The changes of a `git` command line, as kind and subject.
    fn changes_of(command_line: &str) -> Vec<(TimelineKind, String)> {
        simple_commands(command_line)
            .iter()
            .flat_map(|words| changes(words.get(1..).unwrap_or_default()))
            .map(|change| (change.kind, change.subject))
            .collect()
    }

    fn change(kind: TimelineKind, subject: &str) -> (TimelineKind, String) {
        (kind, subject.to_string())
    }

    #[test]
    fn checkout_with_b_creates_a_branch() {
        let changes = changes_of("git checkout -b feature/login origin/main");

        assert_eq!(
            changes,
            vec![change(TimelineKind::BranchCreated, "feature/login")]
        );
    }

    #[test]
    fn switch_with_c_creates_a_branch() {
        let changes = changes_of("git switch -c fix-typo");

        assert_eq!(
            changes,
            vec![change(TimelineKind::BranchCreated, "fix-typo")]
        );
    }

    #[test]
    fn branch_with_a_name_creates_a_branch() {
        let changes = changes_of("git branch backup main");

        assert_eq!(changes, vec![change(TimelineKind::BranchCreated, "backup")]);
    }

    #[test]
    fn branch_that_only_lists_changes_nothing() {
        assert_eq!(changes_of("git branch"), Vec::new());
        assert_eq!(changes_of("git branch -a"), Vec::new());
        assert_eq!(changes_of("git branch --show-current"), Vec::new());
        assert_eq!(changes_of("git branch --contains abc123"), Vec::new());
        assert_eq!(changes_of("git branch --list 'feature/*'"), Vec::new());
    }

    #[test]
    fn branch_with_d_deletes_every_branch_it_names() {
        let changes = changes_of("git branch -D old older");

        assert_eq!(
            changes,
            vec![
                change(TimelineKind::BranchDeleted, "old"),
                change(TimelineKind::BranchDeleted, "older"),
            ]
        );
    }

    #[test]
    fn branch_with_m_updates_a_branch_and_says_how() {
        let changes = changes_of("git branch -m old new");

        assert_eq!(
            changes,
            vec![change(TimelineKind::BranchUpdated, "branch -m old new")]
        );
    }

    #[test]
    fn branch_with_c_creates_the_copy() {
        let changes = changes_of("git branch -c main copy");

        assert_eq!(changes, vec![change(TimelineKind::BranchCreated, "copy")]);
    }

    #[test]
    fn checkout_of_a_branch_updates_it() {
        let changes = changes_of("git checkout -q main");

        assert_eq!(changes, vec![change(TimelineKind::BranchUpdated, "main")]);
    }

    #[test]
    fn switch_to_a_branch_updates_it() {
        let changes = changes_of("git switch release/1.2.x");

        assert_eq!(
            changes,
            vec![change(TimelineKind::BranchUpdated, "release/1.2.x")]
        );
    }

    #[test]
    fn checkout_of_files_is_no_change_to_a_branch() {
        assert_eq!(changes_of("git checkout -- src/main.rs"), Vec::new());
        assert_eq!(changes_of("git checkout main -- src/main.rs"), Vec::new());
        assert_eq!(changes_of("git checkout src/main.rs"), Vec::new());
        assert_eq!(changes_of("git checkout ."), Vec::new());
        assert_eq!(changes_of("git checkout main README"), Vec::new());
        assert_eq!(changes_of("git checkout --theirs conflicted"), Vec::new());
    }

    #[test]
    fn checkout_of_a_version_is_not_taken_for_a_file() {
        let changes = changes_of("git checkout v1.2");

        assert_eq!(changes, vec![change(TimelineKind::BranchUpdated, "v1.2")]);
    }

    #[test]
    fn merge_rebase_and_pull_update_a_branch_and_say_how() {
        let changes = changes_of("git merge --no-ff feature; git rebase main; git pull");

        assert_eq!(
            changes,
            vec![
                change(TimelineKind::BranchUpdated, "merge --no-ff feature"),
                change(TimelineKind::BranchUpdated, "rebase main"),
                change(TimelineKind::BranchUpdated, "pull"),
            ]
        );
    }

    #[test]
    fn an_aborted_merge_or_rebase_changes_nothing() {
        assert_eq!(changes_of("git merge --abort"), Vec::new());
        assert_eq!(changes_of("git rebase --abort"), Vec::new());
    }

    #[test]
    fn reset_to_a_commit_updates_a_branch() {
        let changes = changes_of("git reset --hard HEAD~1");

        assert_eq!(
            changes,
            vec![change(TimelineKind::BranchUpdated, "reset --hard HEAD~1")]
        );
    }

    #[test]
    fn reset_that_only_unstages_is_no_change_to_a_branch() {
        assert_eq!(changes_of("git reset"), Vec::new());
        assert_eq!(changes_of("git reset HEAD"), Vec::new());
        assert_eq!(changes_of("git reset HEAD src/main.rs"), Vec::new());
        assert_eq!(changes_of("git reset -- src"), Vec::new());
        assert_eq!(changes_of("git reset -q src/main.rs"), Vec::new());
    }

    #[test]
    fn commit_is_named_after_its_message() {
        let changes = changes_of(r#"git commit -m "Add the timeline""#);

        assert_eq!(
            changes,
            vec![change(TimelineKind::Commit, "Add the timeline")]
        );
    }

    #[test]
    fn commit_reads_the_message_in_its_other_forms() {
        assert_eq!(
            changes_of("git commit -am 'One'"),
            vec![change(TimelineKind::Commit, "One")]
        );
        assert_eq!(
            changes_of("git commit --message 'Two'"),
            vec![change(TimelineKind::Commit, "Two")]
        );
        assert_eq!(
            changes_of("git commit --message='Three'"),
            vec![change(TimelineKind::Commit, "Three")]
        );
    }

    #[test]
    fn commit_is_named_after_the_first_line_of_a_long_message() {
        let changes = changes_of("git commit -m '\nSubject\n\nBody'");

        assert_eq!(changes, vec![change(TimelineKind::Commit, "Subject")]);
    }

    #[test]
    fn commit_reads_a_message_from_a_heredoc() {
        let line = "git commit -m \"$(cat <<'EOF'\n\nDon't lose \"quotes\"\n\nBody (long\nEOF\n)\"";

        let changes = changes_of(line);

        assert_eq!(
            changes,
            vec![change(TimelineKind::Commit, "Don't lose \"quotes\"")]
        );
    }

    #[test]
    fn commit_without_a_message_has_no_subject() {
        let changes = changes_of("git commit --amend --no-edit");

        assert_eq!(changes, vec![change(TimelineKind::Commit, "")]);
    }

    #[test]
    fn push_is_named_after_remote_and_branch() {
        let changes = changes_of("git push -u origin feature/login");

        assert_eq!(
            changes,
            vec![change(TimelineKind::Push, "origin feature/login")]
        );
    }

    #[test]
    fn push_without_arguments_has_no_subject() {
        let changes = changes_of("git push --force-with-lease");

        assert_eq!(changes, vec![change(TimelineKind::Push, "")]);
    }

    #[test]
    fn push_with_delete_deletes_the_branch_on_the_remote() {
        let changes = changes_of("git push origin --delete old");

        assert_eq!(
            changes,
            vec![change(TimelineKind::BranchDeleted, "origin/old")]
        );
    }

    #[test]
    fn push_of_a_colon_refspec_deletes_that_branch_beside_what_it_pushes() {
        let changes = changes_of("git push origin main :old");

        assert_eq!(
            changes,
            vec![
                change(TimelineKind::Push, "origin main"),
                change(TimelineKind::BranchDeleted, "origin/old"),
            ]
        );
    }

    #[test]
    fn push_that_is_only_tried_changes_nothing() {
        let changes = changes_of("git push --dry-run origin main");

        assert_eq!(changes, Vec::new());
    }

    #[test]
    fn stash_creates_a_stash_named_after_its_message() {
        assert_eq!(
            changes_of("git stash"),
            vec![change(TimelineKind::StashCreated, "")]
        );
        assert_eq!(
            changes_of("git stash -u"),
            vec![change(TimelineKind::StashCreated, "")]
        );
        assert_eq!(
            changes_of("git stash push -m 'half done' -- src"),
            vec![change(TimelineKind::StashCreated, "half done")]
        );
        assert_eq!(
            changes_of("git stash save half done"),
            vec![change(TimelineKind::StashCreated, "half done")]
        );
    }

    #[test]
    fn stash_apply_updates_the_stash() {
        let changes = changes_of("git stash apply stash@{1}");

        assert_eq!(
            changes,
            vec![change(TimelineKind::StashUpdated, "stash@{1}")]
        );
    }

    #[test]
    fn stash_pop_updates_and_deletes_the_stash() {
        let changes = changes_of("git stash pop");

        assert_eq!(
            changes,
            vec![
                change(TimelineKind::StashUpdated, ""),
                change(TimelineKind::StashDeleted, ""),
            ]
        );
    }

    #[test]
    fn stash_drop_and_clear_delete_stashes() {
        let changes = changes_of("git stash drop stash@{2} && git stash clear");

        assert_eq!(
            changes,
            vec![
                change(TimelineKind::StashDeleted, "stash@{2}"),
                change(TimelineKind::StashDeleted, ""),
            ]
        );
    }

    #[test]
    fn stash_branch_creates_a_branch_and_deletes_the_stash() {
        let changes = changes_of("git stash branch rescue stash@{0}");

        assert_eq!(
            changes,
            vec![
                change(TimelineKind::BranchCreated, "rescue"),
                change(TimelineKind::StashDeleted, "stash@{0}"),
            ]
        );
    }

    #[test]
    fn looking_at_stashes_changes_nothing() {
        assert_eq!(changes_of("git stash list"), Vec::new());
        assert_eq!(changes_of("git stash show -p stash@{0}"), Vec::new());
    }

    #[test]
    fn git_rm_deletes_files_unless_it_only_stops_tracking_them() {
        assert_eq!(
            changes_of("git rm -r old"),
            vec![change(TimelineKind::FileDeleted, "old")]
        );
        assert_eq!(changes_of("git rm --cached secret.env"), Vec::new());
    }

    #[test]
    fn git_mv_deletes_the_source_and_creates_the_target() {
        let changes = changes_of("git mv a.rs b.rs");

        assert_eq!(
            changes,
            vec![
                change(TimelineKind::FileDeleted, "a.rs"),
                change(TimelineKind::FileCreated, "b.rs"),
            ]
        );
    }

    #[test]
    fn skips_the_options_before_the_subcommand() {
        let changes = changes_of("git -C ../other --no-pager -c user.name=x switch main");

        assert_eq!(changes, vec![change(TimelineKind::BranchUpdated, "main")]);
    }

    #[test]
    fn commands_that_only_look_change_nothing() {
        let changes = changes_of("git status; git log -3; git diff; git fetch; git");

        assert_eq!(changes, Vec::new());
    }
}
