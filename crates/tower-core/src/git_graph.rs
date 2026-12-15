//! Lays the commits of a history out as a graph: a dot per commit and lines to its parents,
//! in lanes side by side (spec 0021, G1 and G2). A pure function of commits and parents; a
//! long history is laid out page by page, each one going on with the lanes the last one left
//! open.

use serde::{Deserialize, Serialize};
use specta::Type;

/// How many colours the lanes take turns in.
const COLOURS: u32 = 8;

/// A lane that leads down to a commit that has not come yet.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Lane {
    /// The id of the commit it leads to.
    pub commit: String,
    pub colour: u32,
}

/// A line through one half of a row, from a lane at its upper to one at its lower edge.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GraphLine {
    pub from: u32,
    pub to: u32,
    pub colour: u32,
}

/// The part of the graph beside one commit.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GraphRow {
    /// The lane of the commit's dot.
    pub lane: u32,
    pub colour: u32,
    /// The lines from the row's upper edge to its middle.
    pub above: Vec<GraphLine>,
    /// The lines from its middle to its lower edge.
    pub below: Vec<GraphLine>,
}

/// Lays out the next commits, each given by its id and its parents, and changes `open` to the
/// lanes that go on below them. A lane that ended leaves a gap, so the others stay put.
pub fn lay_out<'a>(
    commits: impl IntoIterator<Item = (&'a str, &'a [String])>,
    open: &mut Vec<Option<Lane>>,
) -> Vec<GraphRow> {
    commits
        .into_iter()
        .map(|(id, parents)| row(id, parents, open))
        .collect()
}

fn row(id: &str, parents: &[String], open: &mut Vec<Option<Lane>>) -> GraphRow {
    let leads_here = |lane: &Option<Lane>| lane.as_ref().is_some_and(|lane| lane.commit == id);
    let own = open.iter().position(leads_here);
    let lane = own.unwrap_or_else(|| free_lane(open));
    let colour = own
        .and_then(|own| open[own].as_ref())
        .map_or_else(|| free_colour(open), |lane| lane.colour);

    let above = lines(
        open,
        |index, other| {
            if other.commit == id { lane } else { index }
        },
    );

    // All lanes that lead here end here. The first parent goes on in the commit's lane.
    for other in open.iter_mut() {
        if leads_here(other) {
            *other = None;
        }
    }
    let passing = lines(open, |index, _| index);
    let mut below = passing;
    for (position, parent) in parents.iter().enumerate() {
        let known = open
            .iter()
            .position(|other| other.as_ref().is_some_and(|other| other.commit == *parent));
        let to = match known {
            // Another lane leads to this parent already: a merge joins it.
            Some(known) if position > 0 => known,
            _ => {
                let to = if position == 0 { lane } else { free_lane(open) };
                let colour = if position == 0 {
                    colour
                } else {
                    free_colour(open)
                };
                if to == open.len() {
                    open.push(None);
                }
                open[to] = Some(Lane {
                    commit: parent.clone(),
                    colour,
                });
                to
            }
        };
        let colour = open[to].as_ref().map_or(colour, |lane| lane.colour);
        below.push(line(lane, to, colour));
    }
    while open.last().is_some_and(Option::is_none) {
        open.pop();
    }

    GraphRow {
        lane: number(lane),
        colour,
        above,
        below,
    }
}

/// A line for each open lane, to where `target` says.
fn lines(open: &[Option<Lane>], target: impl Fn(usize, &Lane) -> usize) -> Vec<GraphLine> {
    open.iter()
        .enumerate()
        .filter_map(|(index, lane)| {
            let lane = lane.as_ref()?;
            Some(line(index, target(index, lane), lane.colour))
        })
        .collect()
}

fn line(from: usize, to: usize, colour: u32) -> GraphLine {
    GraphLine {
        from: number(from),
        to: number(to),
        colour,
    }
}

/// The first gap, or the place after the last lane.
fn free_lane(open: &[Option<Lane>]) -> usize {
    open.iter().position(Option::is_none).unwrap_or(open.len())
}

/// The colour the fewest open lanes have, the first of several.
fn free_colour(open: &[Option<Lane>]) -> u32 {
    (0..COLOURS)
        .min_by_key(|colour| {
            open.iter()
                .flatten()
                .filter(|lane| lane.colour == *colour)
                .count()
        })
        .unwrap_or_default()
}

fn number(index: usize) -> u32 {
    u32::try_from(index).unwrap_or(u32::MAX)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Commits as `id: parent parent`, the newest first.
    fn commits(lines: &[&str]) -> Vec<(String, Vec<String>)> {
        lines
            .iter()
            .map(|line| {
                let (id, parents) = line.split_once(':').unwrap();
                let parents = parents.split_whitespace().map(str::to_string).collect();
                (id.to_string(), parents)
            })
            .collect()
    }

    fn rows(lines: &[&str], open: &mut Vec<Option<Lane>>) -> Vec<GraphRow> {
        let commits = commits(lines);
        lay_out(
            commits
                .iter()
                .map(|(id, parents)| (id.as_str(), parents.as_slice())),
            open,
        )
    }

    fn ends(lines: &[GraphLine]) -> Vec<(u32, u32)> {
        lines.iter().map(|line| (line.from, line.to)).collect()
    }

    #[test]
    fn a_straight_history_is_one_lane_that_ends_at_the_root() {
        let mut open = Vec::new();
        let rows = rows(&["c: b", "b: a", "a:"], &mut open);

        assert!(rows.iter().all(|row| row.lane == 0 && row.colour == 0));
        assert_eq!(ends(&rows[0].above), []);
        assert_eq!(ends(&rows[0].below), [(0, 0)]);
        assert_eq!(ends(&rows[2].above), [(0, 0)]);
        assert_eq!(ends(&rows[2].below), []);
        assert_eq!(open, []);
    }

    #[test]
    fn a_merge_opens_a_lane_that_comes_back_at_the_fork() {
        let mut open = Vec::new();
        let rows = rows(&["m: b f", "f: a", "b: a", "a:"], &mut open);

        assert_eq!(ends(&rows[0].below), [(0, 0), (0, 1)]);
        assert_eq!(rows[1].lane, 1);
        assert_ne!(rows[1].colour, rows[0].colour);
        assert_eq!(rows[2].lane, 0);
        // Both lanes lead to the commit they forked at.
        assert_eq!(ends(&rows[3].above), [(0, 0), (1, 0)]);
        assert_eq!(open, []);
    }

    #[test]
    fn a_merge_joins_a_lane_that_leads_to_the_parent_already() {
        let mut open = Vec::new();
        let rows = rows(&["x: f", "m: b f", "f: a"], &mut open);

        assert_eq!(rows[1].lane, 1);
        assert_eq!(ends(&rows[1].below), [(0, 0), (1, 1), (1, 0)]);
    }

    #[test]
    fn branches_side_by_side_have_lanes_and_colours_of_their_own() {
        let mut open = Vec::new();
        let rows = rows(&["a: root", "b: root", "c: root"], &mut open);

        assert_eq!(
            rows.iter().map(|row| row.lane).collect::<Vec<_>>(),
            [0, 1, 2]
        );
        assert_eq!(
            rows.iter().map(|row| row.colour).collect::<Vec<_>>(),
            [0, 1, 2]
        );
    }

    #[test]
    fn a_lane_that_ended_leaves_a_gap_the_next_branch_takes() {
        let mut open = Vec::new();
        let rows = rows(&["a:", "b: x", "c: y", "x:", "d: z"], &mut open);

        assert_eq!(
            rows.iter().map(|row| row.lane).collect::<Vec<_>>(),
            [0, 0, 1, 0, 0]
        );
    }

    #[test]
    fn the_next_page_goes_on_where_the_last_one_ended() {
        let all = ["m: b f", "f: a", "b: a", "a:"];
        let whole = rows(&all, &mut Vec::new());

        let mut open = Vec::new();
        let mut paged = rows(&all[..2], &mut open);
        paged.extend(rows(&all[2..], &mut open));

        assert_eq!(paged, whole);
    }
}
