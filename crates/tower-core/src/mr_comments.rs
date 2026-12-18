//! Where comments stand once a merge request moved on (spec 0027, K5, I4): a line follows
//! the commits that came since it was commented on, or is gone. And the numbers GitLab needs
//! to place a comment on several lines.

use std::cell::RefCell;
use std::collections::BTreeMap;
use std::path::Path;

use crate::forge::{CommentPlace, LinePosition, LineRef};
use crate::git_changes::run;
use crate::git_stash::GitRunner;

/// One block of a diff without context: from line `old_start` on, `old_count` lines went and
/// `new_count` came.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Hunk {
    old_start: u32,
    old_count: u32,
    new_count: u32,
}

/// The blocks of a diff written with `--unified=0`.
pub(crate) fn hunks(diff: &str) -> Vec<Hunk> {
    diff.lines()
        .filter_map(|line| line.strip_prefix("@@ -"))
        .filter_map(|rest| {
            let (old, rest) = rest.split_once(' ')?;
            let new = rest.strip_prefix('+')?.split(' ').next()?;
            let (old_start, old_count) = range(old)?;
            let (_, new_count) = range(new)?;
            Some(Hunk {
                old_start,
                old_count,
                new_count,
            })
        })
        .collect()
}

/// `12,3` or `12` (one line).
fn range(text: &str) -> Option<(u32, u32)> {
    match text.split_once(',') {
        Some((start, count)) => Some((start.parse().ok()?, count.parse().ok()?)),
        None => Some((text.parse().ok()?, 1)),
    }
}

/// Where a line of the old state stands in the new one; `None` if it changed or went.
pub(crate) fn follow(hunks: &[Hunk], line: u32) -> Option<u32> {
    let mut shift = 0_i64;
    for hunk in hunks {
        if hunk.old_count == 0 {
            // Lines came after `old_start`; the lines up to it stay where they were.
            if line <= hunk.old_start {
                break;
            }
        } else {
            if line < hunk.old_start {
                break;
            }
            if line < hunk.old_start + hunk.old_count {
                return None;
            }
        }
        shift += i64::from(hunk.new_count) - i64::from(hunk.old_count);
    }
    u32::try_from(i64::from(line) + shift).ok()
}

/// What Git said of a file between two states, by `(from, to, path)`.
type Known = BTreeMap<(String, String, String), Option<Vec<Hunk>>>;

/// How files changed between states, asked of Git once for each file and pair of states.
pub(crate) struct LineMoves<'a> {
    git: &'a dyn GitRunner,
    folder: &'a Path,
    known: RefCell<Known>,
}

impl<'a> LineMoves<'a> {
    pub(crate) fn new(git: &'a dyn GitRunner, folder: &'a Path) -> Self {
        Self {
            git,
            folder,
            known: RefCell::new(BTreeMap::new()),
        }
    }

    /// How one file changed from `from` to `to`. `None` if Git cannot tell, for instance
    /// because `from` is not on this machine; then lines are taken to stand where they stood.
    fn of(&self, (from, to): (&str, &str), path: &str) -> Option<Vec<Hunk>> {
        if from == to {
            return Some(Vec::new());
        }
        let key = (from.to_string(), to.to_string(), path.to_string());
        if let Some(known) = self.known.borrow().get(&key) {
            return known.clone();
        }
        let moves = run(
            self.git,
            self.folder,
            &[
                "diff",
                "--no-color",
                "--no-ext-diff",
                "--unified=0",
                from,
                to,
                "--",
                path,
            ],
        )
        .map(|diff| hunks(&diff));
        self.known.borrow_mut().insert(key, moves.clone());
        moves
    }
}

/// A line moved: its new number by the moves of the new side, its old one by those of the
/// old side. `None` if one of them is gone.
fn moved(line: LineRef, new_moves: Option<&[Hunk]>, old_moves: Option<&[Hunk]>) -> Option<LineRef> {
    let side = |number: Option<u32>, moves: Option<&[Hunk]>| match (number, moves) {
        (Some(number), Some(moves)) => follow(moves, number).map(Some),
        (number, _) => Some(number),
    };
    Some(LineRef {
        old_line: side(line.old_line, old_moves)?,
        new_line: side(line.new_line, new_moves)?,
    })
}

/// The states a review now compares.
#[derive(Debug, Clone, Copy)]
pub(crate) struct Shown<'a> {
    pub(crate) base: &'a str,
    pub(crate) head: &'a str,
}

/// Where a comment of the draft stands in the states shown; `None` if its lines are gone
/// (K5).
pub(crate) fn moved_place(
    moves: &LineMoves,
    place: &CommentPlace,
    shown: Shown,
) -> Option<CommentPlace> {
    let new_moves = moves.of((&place.head, shown.head), &place.path);
    let old_moves = moves.of((&place.base, shown.base), &place.old_path);
    let line = moved(place.line, new_moves.as_deref(), old_moves.as_deref())?;
    let start = match place.start {
        Some(start) => Some(moved(start, new_moves.as_deref(), old_moves.as_deref())?),
        None => None,
    };
    Some(CommentPlace {
        line,
        start,
        base: shown.base.to_string(),
        head: shown.head.to_string(),
        ..place.clone()
    })
}

/// Where a discussion stands in the states shown, as its last and first line; `None` if
/// its lines are gone there (I4). Without the commit it was written on, it stands where the
/// server says.
pub(crate) fn moved_position(
    moves: &LineMoves,
    position: &LinePosition,
    shown: Shown,
) -> Option<(LineRef, Option<LineRef>)> {
    let line = LineRef {
        old_line: position.old_line,
        new_line: position.new_line,
    };
    let new_moves = position
        .head
        .as_deref()
        .and_then(|head| moves.of((head, shown.head), &position.path));
    let old_moves = position
        .base
        .as_deref()
        .and_then(|base| moves.of((base, shown.base), &position.old_path));
    let line = moved(line, new_moves.as_deref(), old_moves.as_deref())?;
    let start = match position.start {
        Some(start) => Some(moved(start, new_moves.as_deref(), old_moves.as_deref())?),
        None => None,
    };
    Some((line, start))
}

/// The numbers of both sides a diff counts at a line, as `(old, new)`: an added line counts
/// the old line that follows it, a removed one the new line that follows it. GitLab builds
/// the code of a line from them. `None` if the diff has no such line.
pub(crate) fn counters(diff: &str, line: LineRef) -> Option<(u32, u32)> {
    let (mut old, mut new) = (0_u32, 0_u32);
    for text in diff.lines() {
        if let Some(rest) = text.strip_prefix("@@ -") {
            let (old_range, rest) = rest.split_once(' ')?;
            let new_range = rest.strip_prefix('+')?.split(' ').next()?;
            old = range(old_range)?.0;
            new = range(new_range)?.0;
            continue;
        }
        if old == 0 && new == 0 {
            continue;
        }
        let (this_old, this_new) = match text.chars().next() {
            Some('+') => (None, Some(new)),
            Some('-') => (Some(old), None),
            Some(' ') => (Some(old), Some(new)),
            _ => continue,
        };
        if this_old == line.old_line && this_new == line.new_line {
            return Some((old, new));
        }
        if this_old.is_some() {
            old += 1;
        }
        if this_new.is_some() {
            new += 1;
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(old_line: Option<u32>, new_line: Option<u32>) -> LineRef {
        LineRef { old_line, new_line }
    }

    #[test]
    fn reads_blocks_of_a_diff_without_context() {
        let diff = "diff --git a/x b/x\n@@ -3 +3,2 @@\n-a\n+b\n+c\n@@ -10,0 +12,4 @@\n+d\n";
        assert_eq!(
            hunks(diff),
            vec![
                Hunk {
                    old_start: 3,
                    old_count: 1,
                    new_count: 2
                },
                Hunk {
                    old_start: 10,
                    old_count: 0,
                    new_count: 4
                },
            ]
        );
    }

    #[test]
    fn a_line_follows_what_came_before_it_and_is_gone_if_it_changed() {
        // Line 3 became two lines, after line 10 four lines came.
        let blocks = hunks("@@ -3 +3,2 @@\n@@ -10,0 +12,4 @@\n");
        assert_eq!(follow(&blocks, 2), Some(2));
        assert_eq!(follow(&blocks, 3), None);
        assert_eq!(follow(&blocks, 4), Some(5));
        assert_eq!(follow(&blocks, 10), Some(11));
        assert_eq!(follow(&blocks, 11), Some(16));
    }

    #[test]
    fn lines_removed_before_a_line_move_it_up() {
        let blocks = hunks("@@ -2,3 +1,0 @@\n");
        assert_eq!(follow(&blocks, 1), Some(1));
        assert_eq!(follow(&blocks, 3), None);
        assert_eq!(follow(&blocks, 5), Some(2));
    }

    #[test]
    fn a_line_with_both_numbers_is_gone_if_one_side_is() {
        let new_moves = hunks("@@ -1,0 +2 @@\n");
        let old_moves = hunks("@@ -4 +4 @@\n");
        assert_eq!(
            moved(at(Some(3), Some(3)), Some(&new_moves), Some(&[])),
            Some(at(Some(3), Some(4)))
        );
        assert_eq!(
            moved(at(Some(4), Some(4)), Some(&[]), Some(&old_moves)),
            None
        );
        assert_eq!(
            moved(at(None, Some(7)), None, None),
            Some(at(None, Some(7)))
        );
    }

    #[test]
    fn counts_both_sides_at_each_line() {
        let diff = "@@ -1,3 +1,3 @@\n a\n-b\n+B\n+C\n c\n";
        assert_eq!(counters(diff, at(Some(1), Some(1))), Some((1, 1)));
        assert_eq!(counters(diff, at(Some(2), None)), Some((2, 2)));
        assert_eq!(counters(diff, at(None, Some(2))), Some((3, 2)));
        assert_eq!(counters(diff, at(None, Some(3))), Some((3, 3)));
        assert_eq!(counters(diff, at(Some(3), Some(4))), Some((3, 4)));
        assert_eq!(counters(diff, at(None, Some(9))), None);
    }
}
