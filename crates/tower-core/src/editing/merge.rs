//! Brings two changes of the same text together, line by line (spec 0044, K3). Where both
//! changed the same line or lines that touch, nothing is guessed: the user chooses.

use std::ops::Range;

/// How many lines two texts may differ in before looking for the smallest difference is
/// given up. What lies between the first and the last difference then counts as one change:
/// that asks the user more often, and is never wrong.
const MOST_STEPS: usize = 1_500;

/// Whose lines the user wants where both changed the same.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub enum MergeSide {
    Mine,
    Theirs,
}

/// A piece of the text both changes make together.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, specta::Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum MergePart {
    /// Needs no choice.
    Settled { text: String },
    /// Both changed it, and not to the same.
    Overlap { mine: String, theirs: String },
}

/// Lines that became others.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Hunk {
    base: Range<usize>,
    side: Range<usize>,
}

/// Lines of a text that others stand for in the next one. Counted from 0, the end not
/// included; an empty stretch says where lines came or went.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct ChangedLines {
    pub old_from: u32,
    pub old_to: u32,
    pub new_from: u32,
    pub new_to: u32,
}

/// A stretch at least one side changed, with what it is on each side.
struct Changed<'a> {
    /// The unchanged lines before it.
    before: &'a [&'a str],
    base: &'a [&'a str],
    mine: &'a [&'a str],
    theirs: &'a [&'a str],
    by_mine: bool,
    by_theirs: bool,
}

/// What `mine` and `theirs`, both made from `base`, are together.
pub fn merge(base: &str, mine: &str, theirs: &str) -> Vec<MergePart> {
    let (base, mine, theirs) = (lines(base), lines(mine), lines(theirs));
    let mut parts = Vec::new();
    let mut settled = String::new();

    let rest = each_change(&base, &mine, &theirs, |change| {
        settled.push_str(&change.before.concat());
        if !change.by_theirs || change.mine == change.theirs {
            settled.push_str(&change.mine.concat());
        } else if !change.by_mine {
            settled.push_str(&change.theirs.concat());
        } else {
            if !settled.is_empty() {
                parts.push(MergePart::Settled {
                    text: std::mem::take(&mut settled),
                });
            }
            parts.push(MergePart::Overlap {
                mine: change.mine.concat(),
                theirs: change.theirs.concat(),
            });
        }
    });
    settled.push_str(&base[rest..].concat());
    if !settled.is_empty() {
        parts.push(MergePart::Settled { text: settled });
    }

    parts
}

/// How many choices the user has to make.
pub fn overlaps(parts: &[MergePart]) -> usize {
    parts
        .iter()
        .filter(|part| matches!(part, MergePart::Overlap { .. }))
        .count()
}

/// The text with the choices made, one for each overlap in their order. `None` if there are
/// more or fewer choices than overlaps.
pub fn with_choices(parts: &[MergePart], choices: &[MergeSide]) -> Option<String> {
    if overlaps(parts) != choices.len() {
        return None;
    }

    let mut choices = choices.iter();
    let mut text = String::new();
    for part in parts {
        match part {
            MergePart::Settled { text: settled } => text.push_str(settled),
            MergePart::Overlap { mine, theirs } => match choices.next()? {
                MergeSide::Mine => text.push_str(mine),
                MergeSide::Theirs => text.push_str(theirs),
            },
        }
    }
    Some(text)
}

/// Whether something the user changed from `before` to `mine` was put back in `now` (K1),
/// e.g. by someone who wrote the whole file from an older text.
pub fn takes_back(before: &str, mine: &str, now: &str) -> bool {
    if before == mine || mine == now {
        return false;
    }
    let (before, mine, now) = (lines(before), lines(mine), lines(now));

    let mut taken_back = false;
    // Seen from the user's text: where the older and the newer text both differ from it.
    each_change(&mine, &before, &now, |change| {
        if !change.by_mine || !change.by_theirs {
            return;
        }
        let (user, older, newer) = (change.base, change.mine, change.theirs);
        let nothing_of_the_user_is_left = !user
            .iter()
            .any(|line| !older.contains(line) && newer.contains(line));
        let what_they_took_out_is_back = older
            .iter()
            .any(|line| !line.trim().is_empty() && !user.contains(line) && newer.contains(line));
        taken_back |= older == newer || (nothing_of_the_user_is_left && what_they_took_out_is_back);
    });
    taken_back
}

/// Which lines have to change in `old` to become `new`, in order.
pub fn changed_lines(old: &str, new: &str) -> Vec<ChangedLines> {
    let number = |line: usize| u32::try_from(line).unwrap_or(u32::MAX);
    hunks(&lines(old), &lines(new))
        .into_iter()
        .map(|hunk| ChangedLines {
            old_from: number(hunk.base.start),
            old_to: number(hunk.base.end),
            new_from: number(hunk.side.start),
            new_to: number(hunk.side.end),
        })
        .collect()
}

/// The lines of a text, each with its end, so the last one may have none.
fn lines(text: &str) -> Vec<&str> {
    text.split_inclusive('\n').collect()
}

/// Calls `take` for each stretch that one or both sides changed, in order. Changes that
/// touch count as one. Returns the line of `base` after the last of them.
fn each_change(
    base: &[&str],
    mine: &[&str],
    theirs: &[&str],
    mut take: impl FnMut(&Changed),
) -> usize {
    let (my_hunks, their_hunks) = (hunks(base, mine), hunks(base, theirs));
    let (mut my_next, mut their_next) = (0, 0);
    let (mut at, mut my_at, mut their_at) = (0, 0, 0);

    loop {
        let starts = [my_hunks.get(my_next), their_hunks.get(their_next)];
        let Some(start) = starts.iter().flatten().map(|hunk| hunk.base.start).min() else {
            return at;
        };
        my_at += start - at;
        their_at += start - at;

        let (my_first, their_first) = (my_next, their_next);
        let mut end = start;
        loop {
            if let Some(hunk) = my_hunks.get(my_next).filter(|hunk| hunk.base.start <= end) {
                end = end.max(hunk.base.end);
                my_next += 1;
            } else if let Some(hunk) = their_hunks
                .get(their_next)
                .filter(|hunk| hunk.base.start <= end)
            {
                end = end.max(hunk.base.end);
                their_next += 1;
            } else {
                break;
            }
        }

        let my_end = end_on_side(&my_hunks[my_first..my_next], end, my_at + end - start);
        let their_end = end_on_side(
            &their_hunks[their_first..their_next],
            end,
            their_at + end - start,
        );
        take(&Changed {
            before: &base[at..start],
            base: &base[start..end],
            mine: &mine[my_at..my_end],
            theirs: &theirs[their_at..their_end],
            by_mine: my_next > my_first,
            by_theirs: their_next > their_first,
        });
        (at, my_at, their_at) = (end, my_end, their_end);
    }
}

/// Where a side is when the base is at `end`, after these hunks of a stretch.
fn end_on_side(hunks: &[Hunk], end: usize, unchanged: usize) -> usize {
    hunks
        .last()
        .map_or(unchanged, |last| last.side.end + (end - last.base.end))
}

/// What has to change in `base` to become `side`, in order. Between two hunks there is
/// always at least one line both have.
fn hunks(base: &[&str], side: &[&str]) -> Vec<Hunk> {
    let start = base.iter().zip(side).take_while(|(a, b)| a == b).count();
    let end = base[start..]
        .iter()
        .rev()
        .zip(side[start..].iter().rev())
        .take_while(|(a, b)| a == b)
        .count();
    let middle = Hunk {
        base: start..base.len() - end,
        side: start..side.len() - end,
    };
    if middle.base.is_empty() && middle.side.is_empty() {
        return Vec::new();
    }
    if middle.base.is_empty() || middle.side.is_empty() {
        return vec![middle];
    }

    let Some(same) = same_lines(&base[middle.base.clone()], &side[middle.side.clone()]) else {
        return vec![middle];
    };
    let mut found = Vec::new();
    let (mut base_at, mut side_at) = (middle.base.start, middle.side.start);
    let ends = (middle.base.len(), middle.side.len());
    for (in_base, in_side) in same.into_iter().chain([ends]) {
        let (in_base, in_side) = (in_base + start, in_side + start);
        if in_base > base_at || in_side > side_at {
            found.push(Hunk {
                base: base_at..in_base,
                side: side_at..in_side,
            });
        }
        (base_at, side_at) = (in_base + 1, in_side + 1);
    }

    found
}

/// The pairs of lines that stay the same, found with the algorithm of Myers. `None` if the
/// texts differ too much to look for them.
fn same_lines(base: &[&str], side: &[&str]) -> Option<Vec<(usize, usize)>> {
    let most = (base.len() + side.len()).min(MOST_STEPS);
    // For each diagonal (line of the base minus line of the side) how far it was followed.
    // Shifted by `most + 1`, so no index is below zero.
    let zero = most + 1;
    let mut reached = vec![0_usize; 2 * most + 3];
    let mut history = Vec::new();

    for steps in 0..=most {
        history.push(reached[zero - steps..=zero + steps].to_vec());
        for diagonal in (zero - steps..=zero + steps).step_by(2) {
            let down = diagonal == zero - steps
                || (diagonal != zero + steps && reached[diagonal - 1] < reached[diagonal + 1]);
            let mut in_base = if down {
                reached[diagonal + 1]
            } else {
                reached[diagonal - 1] + 1
            };
            // A diagonal may leave the texts; it is of no use then.
            let Some(mut in_side) = (in_base + zero).checked_sub(diagonal) else {
                continue;
            };
            while in_base < base.len() && in_side < side.len() && base[in_base] == side[in_side] {
                in_base += 1;
                in_side += 1;
            }
            reached[diagonal] = in_base;
            if in_base >= base.len() && in_side >= side.len() {
                return Some(way_back(&history, zero, base.len(), side.len()));
            }
        }
    }

    None
}

/// Follows the shortest way from the end of both texts to their beginning.
fn way_back(history: &[Vec<usize>], zero: usize, base: usize, side: usize) -> Vec<(usize, usize)> {
    let (mut in_base, mut in_side) = (base, side);
    let mut same = Vec::new();

    for (steps, reached) in history.iter().enumerate().skip(1).rev() {
        let at = |diagonal: usize| {
            (diagonal + steps)
                .checked_sub(zero)
                .and_then(|index| reached.get(index))
                .copied()
                .unwrap_or(0)
        };
        let diagonal = in_base + zero - in_side;
        let down = diagonal == zero - steps
            || (diagonal != zero + steps && at(diagonal - 1) < at(diagonal + 1));
        let from = if down { diagonal + 1 } else { diagonal - 1 };
        let from_base = at(from);
        let from_side = from_base + zero - from;
        while in_base > from_base && in_side > from_side {
            in_base -= 1;
            in_side -= 1;
            same.push((in_base, in_side));
        }
        (in_base, in_side) = (from_base, from_side);
    }
    while in_base > 0 && in_side > 0 {
        in_base -= 1;
        in_side -= 1;
        same.push((in_base, in_side));
    }

    same.reverse();
    same
}

#[cfg(test)]
mod tests {
    use super::*;

    const BASE: &str = "one\ntwo\nthree\nfour\nfive\n";

    fn together(mine: &str, theirs: &str) -> Option<String> {
        with_choices(&merge(BASE, mine, theirs), &[])
    }

    #[test]
    fn changes_at_different_places_go_together() {
        let text = together(
            "ONE\ntwo\nthree\nfour\nfive\n",
            "one\ntwo\nthree\nfour\nfive\nsix\n",
        );

        assert_eq!(text.unwrap(), "ONE\ntwo\nthree\nfour\nfive\nsix\n");
    }

    #[test]
    fn the_same_change_on_both_sides_needs_no_choice() {
        let changed = "one\ntwo\nTHREE\nfour\nfive\n";

        assert_eq!(together(changed, changed).unwrap(), changed);
    }

    #[test]
    fn the_same_line_changed_to_different_ones_is_the_users_choice() {
        let parts = merge(
            BASE,
            "one\ntwo\nmine\nfour\nfive\n",
            "one\ntwo\ntheirs\nfour\nfive\n",
        );

        assert_eq!(
            parts,
            [
                MergePart::Settled {
                    text: "one\ntwo\n".into()
                },
                MergePart::Overlap {
                    mine: "mine\n".into(),
                    theirs: "theirs\n".into()
                },
                MergePart::Settled {
                    text: "four\nfive\n".into()
                },
            ]
        );
        assert_eq!(
            with_choices(&parts, &[MergeSide::Theirs]).unwrap(),
            "one\ntwo\ntheirs\nfour\nfive\n"
        );
    }

    #[test]
    fn lines_that_touch_are_the_users_choice_too() {
        let parts = merge(
            BASE,
            "one\nTWO\nthree\nfour\nfive\n",
            "one\ntwo\nTHREE\nfour\nfive\n",
        );

        assert_eq!(overlaps(&parts), 1);
    }

    #[test]
    fn a_deleted_line_the_other_side_changed_is_the_users_choice() {
        let parts = merge(
            BASE,
            "one\ntwo\nfour\nfive\n",
            "one\ntwo\nTHREE\nfour\nfive\n",
        );

        assert_eq!(overlaps(&parts), 1);
    }

    #[test]
    fn the_number_of_choices_has_to_fit() {
        let parts = merge("a\n", "b\n", "c\n");

        assert_eq!(with_choices(&parts, &[]), None);
        assert_eq!(
            with_choices(&parts, &[MergeSide::Mine, MergeSide::Mine]),
            None
        );
    }

    #[test]
    fn a_missing_end_of_the_last_line_stays_missing() {
        let parts = merge("a\nb\nc\nd", "A\nb\nc\nd", "a\nb\nc\nD");

        assert_eq!(with_choices(&parts, &[]).unwrap(), "A\nb\nc\nD");
    }

    #[test]
    fn a_text_that_became_quite_another_is_still_found_right() {
        let lines = |word: &str| {
            let lines: Vec<String> = (0..2_000).map(|line| format!("{word} {line}\n")).collect();
            lines.concat()
        };
        let (base, other) = (lines("old"), lines("new"));

        let parts = merge(&base, &base, &other);

        assert_eq!(with_choices(&parts, &[]).unwrap(), other);
    }

    /// A small generator, so the test tries the same texts every time.
    fn next(seed: &mut u32) -> u32 {
        *seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        *seed >> 16
    }

    fn some_text(seed: &mut u32, from: &str) -> String {
        let mut text: Vec<String> = from.split_inclusive('\n').map(str::to_string).collect();
        for _ in 0..next(seed) % 5 {
            let at = next(seed) as usize % (text.len() + 1);
            match next(seed) % 3 {
                0 => text.insert(at, format!("{}\n", next(seed) % 4)),
                1 if at < text.len() => {
                    text.remove(at);
                }
                _ if at < text.len() => text[at] = format!("{}\n", next(seed) % 4),
                _ => {}
            }
        }
        text.concat()
    }

    /// Whatever the texts are: who changed nothing takes the other side as it is, choosing one
    /// side everywhere loses nothing of it, and both orders ask the same number of questions.
    #[test]
    fn no_text_is_lost_whatever_the_changes_are() {
        let mut seed = 7;
        for _ in 0..20_000 {
            let base = some_text(&mut seed, "0\n1\n2\n3\n0\n1\n");
            let mine = some_text(&mut seed, &base);
            let theirs = some_text(&mut seed, &base);

            assert_eq!(
                with_choices(&merge(&base, &mine, &base), &[]).as_deref(),
                Some(mine.as_str())
            );
            assert_eq!(
                with_choices(&merge(&base, &base, &theirs), &[]).as_deref(),
                Some(theirs.as_str())
            );
            let parts = merge(&base, &mine, &theirs);
            assert_eq!(
                overlaps(&parts),
                overlaps(&merge(&base, &theirs, &mine)),
                "{base:?} {mine:?} {theirs:?}"
            );
            if overlaps(&parts) == 0 {
                // Every line one side added is there.
                let text = with_choices(&parts, &[]).unwrap();
                for line in lines(&mine).iter().chain(&lines(&theirs)) {
                    assert!(lines(&base).contains(line) || lines(&text).contains(line));
                }
            }
        }
    }

    #[test]
    fn notices_when_the_users_change_was_put_back() {
        let mine = "one\ntwo\nmine\nfour\nfive\n";

        assert!(takes_back(BASE, mine, BASE));
        // Together with a change right beside it.
        assert!(takes_back(BASE, mine, "one\ntwo\nthree\nFOUR\nfive\n"));
        // A line the user had deleted is back.
        assert!(takes_back(BASE, "one\ntwo\nfour\nfive\n", BASE));
    }

    #[test]
    fn a_change_elsewhere_or_on_top_of_the_users_takes_nothing_back() {
        let mine = "one\ntwo\nmine\nfour\nfive\n";

        assert!(!takes_back(BASE, mine, "one\ntwo\nmine\nfour\nFIVE\n"));
        assert!(!takes_back(BASE, mine, "one\ntwo\nmine\nFOUR\nfive\n"));
        assert!(!takes_back(
            BASE,
            mine,
            "one\ntwo\nmine, better\nfour\nfive\n"
        ));
        assert!(!takes_back(BASE, mine, mine));
    }
}
