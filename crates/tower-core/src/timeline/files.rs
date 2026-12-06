//! The files a command deletes or moves: `rm`, `mv` and their Git forms.

use super::shell::positionals;
use super::{Change, TimelineKind};

/// `rm` and `git rm`: every path is deleted. `rm -r folder` reports the folder.
pub(super) fn removed(arguments: &[String]) -> Vec<Change> {
    positionals(arguments, &[])
        .into_iter()
        .map(|path| Change::new(TimelineKind::FileDeleted, path))
        .collect()
}

/// `mv` and `git mv`: the source is deleted, the target created.
///
/// Whether the target is an existing folder cannot be known from the text. It is taken for
/// one only where the command says so: several sources, or a target that ends in `/`.
pub(super) fn moved(arguments: &[String]) -> Vec<Change> {
    // With this option the target comes first; too rare to be worth reading.
    let names_target_first = arguments
        .iter()
        .any(|argument| argument == "-t" || argument.starts_with("--target-directory"));
    if names_target_first {
        return Vec::new();
    }

    let paths = positionals(arguments, &[]);
    let Some((target, sources)) = paths.split_last() else {
        return Vec::new();
    };
    let target_is_folder = sources.len() > 1 || target.ends_with('/');

    let mut changes = Vec::new();
    for source in sources {
        let created = if target_is_folder {
            inside(target, source)
        } else {
            (*target).to_string()
        };

        changes.push(Change::new(TimelineKind::FileDeleted, source));
        changes.push(Change::new(TimelineKind::FileCreated, &created));
    }
    changes
}

/// Where a path ends up when it is moved into a folder.
fn inside(folder: &str, path: &str) -> String {
    let path = path.trim_end_matches('/');
    let name = path.rsplit('/').next().unwrap_or(path);

    format!("{}/{name}", folder.trim_end_matches('/'))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn arguments(words: &[&str]) -> Vec<String> {
        words.iter().map(ToString::to_string).collect()
    }

    #[test]
    fn rm_deletes_every_path_it_names() {
        let changes = removed(&arguments(&["a.txt", "dir/b.txt"]));

        assert_eq!(
            changes,
            vec![
                Change::new(TimelineKind::FileDeleted, "a.txt"),
                Change::new(TimelineKind::FileDeleted, "dir/b.txt"),
            ]
        );
    }

    #[test]
    fn rm_does_not_take_its_options_for_paths() {
        let changes = removed(&arguments(&["-rf", "--verbose", "build"]));

        assert_eq!(
            changes,
            vec![Change::new(TimelineKind::FileDeleted, "build")]
        );
    }

    #[test]
    fn rm_takes_everything_after_two_dashes_for_a_path() {
        let changes = removed(&arguments(&["--", "-odd-name"]));

        assert_eq!(
            changes,
            vec![Change::new(TimelineKind::FileDeleted, "-odd-name")]
        );
    }

    #[test]
    fn mv_deletes_the_source_and_creates_the_target() {
        let changes = moved(&arguments(&["-f", "old.txt", "new.txt"]));

        assert_eq!(
            changes,
            vec![
                Change::new(TimelineKind::FileDeleted, "old.txt"),
                Change::new(TimelineKind::FileCreated, "new.txt"),
            ]
        );
    }

    #[test]
    fn mv_of_several_sources_creates_them_in_the_target_folder() {
        let changes = moved(&arguments(&["a.txt", "src/b.txt", "dir"]));

        assert_eq!(
            changes,
            vec![
                Change::new(TimelineKind::FileDeleted, "a.txt"),
                Change::new(TimelineKind::FileCreated, "dir/a.txt"),
                Change::new(TimelineKind::FileDeleted, "src/b.txt"),
                Change::new(TimelineKind::FileCreated, "dir/b.txt"),
            ]
        );
    }

    #[test]
    fn mv_into_a_target_that_ends_in_a_slash_creates_the_file_inside() {
        let changes = moved(&arguments(&["a.txt", "dir/"]));

        assert_eq!(
            changes,
            vec![
                Change::new(TimelineKind::FileDeleted, "a.txt"),
                Change::new(TimelineKind::FileCreated, "dir/a.txt"),
            ]
        );
    }

    #[test]
    fn mv_without_a_target_changes_nothing() {
        let changes = moved(&arguments(&["a.txt"]));

        assert_eq!(changes, Vec::new());
    }

    #[test]
    fn mv_with_the_target_named_first_is_not_read() {
        let changes = moved(&arguments(&["-t", "dir", "a.txt", "b.txt"]));

        assert_eq!(changes, Vec::new());
    }
}
