//! What a shell command line changes, as far as its text says it.

use super::shell::simple_commands;
use super::{Change, files, git};

/// Words before a command that run it in another way and are not the command itself.
/// `rtk` is the wrapper a common hook puts before the commands of Claude Code.
const WRAPPERS: [&str; 11] = [
    "sudo", "command", "exec", "time", "nohup", "rtk", "then", "do", "else", "{", "!",
];

/// The changes of all commands of a command line, in the order they are written.
pub(super) fn changes(command_line: &str) -> Vec<Change> {
    simple_commands(command_line)
        .iter()
        .flat_map(|words| changes_of_command(words))
        .collect()
}

fn changes_of_command(words: &[String]) -> Vec<Change> {
    let Some((program, arguments)) = without_prefix(words).split_first() else {
        return Vec::new();
    };

    // `/usr/bin/git` is `git`.
    let name = program.rsplit('/').next().unwrap_or(program);
    match name {
        "rm" => files::removed(arguments),
        "mv" => files::moved(arguments),
        "git" => git::changes(arguments),
        _ => Vec::new(),
    }
}

/// Drops what stands before the command: assignments like `FOO=bar` and wrappers like
/// `sudo` with their options.
fn without_prefix(words: &[String]) -> &[String] {
    let mut rest = words;
    let mut after_wrapper = false;

    while let Some((first, others)) = rest.split_first() {
        let is_wrapper = WRAPPERS.contains(&first.as_str());
        // `rtk bypass <command>` runs the command untouched.
        let is_option_of_wrapper = after_wrapper && (first.starts_with('-') || first == "bypass");
        if !is_wrapper && !is_option_of_wrapper && !is_assignment(first) {
            break;
        }

        after_wrapper = is_wrapper || is_option_of_wrapper;
        rest = others;
    }

    rest
}

fn is_assignment(word: &str) -> bool {
    let Some((name, _)) = word.split_once('=') else {
        return false;
    };

    let starts_like_a_name = name
        .chars()
        .next()
        .is_some_and(|first| first.is_ascii_alphabetic() || first == '_');
    starts_like_a_name
        && name
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || character == '_')
}

#[cfg(test)]
mod tests {
    use super::super::TimelineKind;
    use super::*;

    fn deleted(path: &str) -> Change {
        Change::new(TimelineKind::FileDeleted, path)
    }

    #[test]
    fn reads_every_command_of_a_line() {
        let found = changes("rm a.txt && git rm b.txt; ls | rm c.txt\nrm d.txt");

        assert_eq!(
            found,
            vec![
                deleted("a.txt"),
                deleted("b.txt"),
                deleted("c.txt"),
                deleted("d.txt")
            ]
        );
    }

    #[test]
    fn reads_the_command_after_a_change_of_folder() {
        let found = changes("cd /work/project && rm a.txt");

        assert_eq!(found, vec![deleted("a.txt")]);
    }

    #[test]
    fn reads_a_quoted_path_as_one_path() {
        let found = changes(r#"rm "my file.txt""#);

        assert_eq!(found, vec![deleted("my file.txt")]);
    }

    #[test]
    fn skips_assignments_before_a_command() {
        let found = changes("LC_ALL=C GIT_PAGER= rm a.txt");

        assert_eq!(found, vec![deleted("a.txt")]);
    }

    #[test]
    fn skips_wrappers_and_their_options() {
        assert_eq!(changes("sudo -n rm a.txt"), vec![deleted("a.txt")]);
        assert_eq!(changes("rtk bypass rm a.txt"), vec![deleted("a.txt")]);
        assert_eq!(changes("for f in a b; do rm $f; done"), vec![deleted("$f")]);
    }

    #[test]
    fn knows_a_command_by_its_name_whatever_its_folder() {
        let found = changes("/usr/bin/rm a.txt");

        assert_eq!(found, vec![deleted("a.txt")]);
    }

    #[test]
    fn hands_git_commands_to_git() {
        let found = changes("FOO=bar git -C repo switch main");

        assert_eq!(
            found,
            vec![Change::new(TimelineKind::BranchUpdated, "main")]
        );
    }

    #[test]
    fn commands_that_change_nothing_known_yield_nothing() {
        let found = changes("ls -la; echo rm a.txt; grep -r 'git commit' .; cat x=1");

        assert_eq!(found, Vec::new());
    }

    #[test]
    fn does_not_read_the_text_of_a_heredoc_as_commands() {
        let found = changes("python3 - <<'EOF'\nrm a.txt\ngit commit -m x\nEOF");

        assert_eq!(found, Vec::new());
    }

    #[test]
    fn an_empty_command_line_yields_nothing() {
        let found = changes("  \n ");

        assert_eq!(found, Vec::new());
    }
}
