//! Which session made a stash. Git does not say; the sessions' timelines do: a session that
//! ran `git stash` at the time a stash was made is taken for its maker.

use crate::git_stash::{Stash, StashOrigin};
use crate::resume::TimelineEntry;
use crate::timeline::TimelineKind;

/// How far the clock of a transcript and the time git wrote down may be apart, in seconds.
/// The line of a transcript is written when the command starts, the stash a moment later.
const TOLERANCE_SECONDS: u32 = 120;

/// Marks each stash with the session that made it, as far as a timeline says so.
pub fn mark(stashes: &mut [Stash], timeline: &[TimelineEntry]) {
    for stash in stashes {
        stash.origin = origin(stash, timeline);
    }
}

/// The session whose `git stash` is closest in time to the stash. A stash with a message
/// only fits a command with that message.
fn origin(stash: &Stash, timeline: &[TimelineEntry]) -> Option<StashOrigin> {
    timeline
        .iter()
        .filter(|entry| entry.event.kind == TimelineKind::StashCreated && !entry.event.failed)
        .filter(|entry| {
            entry.event.subject.is_empty() || stash.message.contains(&entry.event.subject)
        })
        .filter_map(|entry| {
            let apart = entry.event.at_seconds?.abs_diff(stash.created_seconds);
            (apart <= TOLERANCE_SECONDS).then_some((apart, entry))
        })
        .min_by_key(|(apart, _)| *apart)
        .map(|(_, entry)| StashOrigin {
            session_id: entry.session_id.clone(),
            session_title: entry.session_title.clone(),
        })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::timeline::TimelineEvent;

    fn stash(message: &str, created_seconds: u32) -> Stash {
        Stash {
            index: 0,
            branch: None,
            message: message.to_string(),
            created_seconds,
            origin: None,
        }
    }

    fn stashed(session: &str, subject: &str, at_seconds: Option<u32>) -> TimelineEntry {
        TimelineEntry {
            project_path: "/work/tower".to_string(),
            session_id: session.to_string(),
            session_title: Some(format!("Title of {session}")),
            event: TimelineEvent {
                kind: TimelineKind::StashCreated,
                subject: subject.to_string(),
                at_seconds,
                tool_id: "t1".to_string(),
                failed: false,
            },
        }
    }

    fn maker(stash: &Stash, timeline: &[TimelineEntry]) -> Option<String> {
        let mut stashes = [stash.clone()];
        mark(&mut stashes, timeline);

        stashes[0]
            .origin
            .as_ref()
            .map(|origin| origin.session_id.clone())
    }

    #[test]
    fn a_stash_belongs_to_the_session_that_stashed_at_that_time() {
        let timeline = [
            stashed("s1", "", Some(1_000)),
            stashed("s2", "", Some(5_000)),
        ];

        assert_eq!(
            maker(&stash("abc Subject", 5_003), &timeline).as_deref(),
            Some("s2")
        );
    }

    #[test]
    fn a_stash_nobody_stashed_at_that_time_has_no_session() {
        let timeline = [stashed("s1", "", Some(1_000)), stashed("s2", "", None)];

        assert_eq!(maker(&stash("abc Subject", 5_000), &timeline), None);
    }

    #[test]
    fn a_command_with_a_message_only_fits_a_stash_with_that_message() {
        let timeline = [stashed("s1", "before the rebase", Some(1_000))];

        assert_eq!(maker(&stash("something else", 1_001), &timeline), None);
        assert_eq!(
            maker(&stash("before the rebase", 1_001), &timeline).as_deref(),
            Some("s1")
        );
    }

    #[test]
    fn a_stash_command_that_failed_made_no_stash() {
        let mut failed = stashed("s1", "", Some(1_000));
        failed.event.failed = true;

        assert_eq!(maker(&stash("abc", 1_000), &[failed]), None);
    }

    #[test]
    fn the_origin_names_the_title_of_the_session() {
        let mut stashes = [stash("abc", 1_000)];

        mark(&mut stashes, &[stashed("s1", "", Some(1_000))]);

        assert_eq!(
            stashes[0].origin.as_ref().unwrap().session_title.as_deref(),
            Some("Title of s1")
        );
    }
}
