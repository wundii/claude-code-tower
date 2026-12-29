//! Holds back changes of conversations for a moment and passes them on as one. Claude Code
//! hands an answer over in many small pieces, and the window draws the whole answer anew with
//! each change it hears of.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, Weak};
use std::time::Duration;

use super::{ConversationChange, Session, SessionEvents};
use crate::dictation::Timer;
use crate::usage::AccountUsage;

/// How long changes of the shown conversation are gathered. Short enough to look like writing.
const SHOWN_PACE: Duration = Duration::from_millis(50);
/// The same for the other conversations. Nobody looks at them; the window drops the changes.
const HIDDEN_PACE: Duration = Duration::from_secs(1);

/// Passes everything on at once, except for changes of a conversation. Before anything else is
/// said about a session, the changes that wait for it go out, so the order stays.
pub struct PacedEvents {
    paced: Arc<Paced>,
    timer: Arc<dyn Timer>,
}

struct Paced {
    inner: Arc<dyn SessionEvents>,
    state: Mutex<State>,
}

#[derive(Default)]
struct State {
    /// The session whose conversation was asked for last. Only a hint for the pace: with a
    /// wrong one, a change comes later but still comes.
    shown: Option<String>,
    /// What waits to go out, by the id of the session.
    waiting: HashMap<String, Waiting>,
}

struct Waiting {
    change: ConversationChange,
    /// Sends the change when its time is up, unless it is dropped before.
    _timer: Box<dyn Send>,
}

impl PacedEvents {
    pub fn new(inner: Arc<dyn SessionEvents>, timer: Arc<dyn Timer>) -> Self {
        Self {
            paced: Arc::new(Paced {
                inner,
                state: Mutex::default(),
            }),
            timer,
        }
    }

    /// The conversation of this session comes into view: its changes go out quickly from now
    /// on.
    pub fn show(&self, session_id: &str) {
        let mut state = self.paced.lock();
        self.paced.pass_on(&mut state, session_id);
        state.shown = Some(session_id.to_string());
    }

    fn pass_on(&self, session_id: &str) {
        self.paced.pass_on(&mut self.paced.lock(), session_id);
    }
}

impl Paced {
    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Sends what waits for the session. The lock is held meanwhile, so a later change cannot
    /// overtake it.
    fn pass_on(&self, state: &mut State, session_id: &str) {
        if let Some(waiting) = state.waiting.remove(session_id) {
            self.inner.conversation_changed(&waiting.change);
        }
    }
}

impl SessionEvents for PacedEvents {
    fn session_changed(&self, session: &Session) {
        self.pass_on(&session.id);
        self.paced.inner.session_changed(session);
    }

    fn conversation_changed(&self, change: &ConversationChange) {
        let id = &change.session_id;
        let mut state = self.paced.lock();
        if let Some(waiting) = state.waiting.get_mut(id) {
            if merge(&mut waiting.change, change) {
                return;
            }
            self.paced.pass_on(&mut state, id);
        }

        let pace = if state.shown.as_ref() == Some(id) {
            SHOWN_PACE
        } else {
            HIDDEN_PACE
        };
        let paced: Weak<Paced> = Arc::downgrade(&self.paced);
        let due = id.clone();
        let timer = self.timer.after(
            pace,
            Box::new(move || {
                if let Some(paced) = paced.upgrade() {
                    paced.pass_on(&mut paced.lock(), &due);
                }
            }),
        );
        state.waiting.insert(
            id.clone(),
            Waiting {
                change: change.clone(),
                _timer: timer,
            },
        );
    }

    fn session_closed(&self, session_id: &str) {
        self.paced.lock().waiting.remove(session_id);
        self.paced.inner.session_closed(session_id);
    }

    fn session_renewed(&self, former_id: &str, session: &Session) {
        {
            let mut state = self.paced.lock();
            self.paced.pass_on(&mut state, former_id);
            if state.shown.as_deref() == Some(former_id) {
                state.shown = Some(session.id.clone());
            }
        }
        self.paced.inner.session_renewed(former_id, session);
    }

    fn usage_changed(&self, usage: &AccountUsage) {
        self.paced.inner.usage_changed(usage);
    }

    fn terminal_output(&self, session_id: &str, bytes: &[u8]) {
        self.paced.inner.terminal_output(session_id, bytes);
    }
}

/// Takes the later change into the one that waits. Both reach to the end of the conversation,
/// so the later one replaces all from its first entry on. `false` if entries between the two
/// are missing; then they cannot be one change.
fn merge(waiting: &mut ConversationChange, later: &ConversationChange) -> bool {
    let Some(kept) = later.from.checked_sub(waiting.from) else {
        waiting.clone_from(later);
        return true;
    };
    let kept = kept as usize;
    if kept > waiting.entries.len() {
        return false;
    }

    waiting.entries.truncate(kept);
    waiting.entries.extend_from_slice(&later.entries);
    true
}

#[cfg(test)]
mod tests {
    use super::super::testing::RecordedEvents;
    use super::*;
    use crate::conversation::Entry;

    type Task = Box<dyn FnOnce() + Send>;

    /// Runs what is due when the test says so, and notes the times it was asked for.
    #[derive(Default)]
    struct HandTimer {
        tasks: Mutex<Vec<Task>>,
        times: Mutex<Vec<Duration>>,
    }

    impl HandTimer {
        fn ring(&self) {
            let tasks = std::mem::take(&mut *self.tasks.lock().unwrap());
            for task in tasks {
                task();
            }
        }
    }

    impl Timer for HandTimer {
        fn after(&self, time: Duration, task: Task) -> Box<dyn Send> {
            self.times.lock().unwrap().push(time);
            self.tasks.lock().unwrap().push(task);
            Box::new(())
        }
    }

    fn setup() -> (PacedEvents, Arc<RecordedEvents>, Arc<HandTimer>) {
        let told = Arc::new(RecordedEvents::default());
        let timer = Arc::new(HandTimer::default());

        (PacedEvents::new(told.clone(), timer.clone()), told, timer)
    }

    fn change(session: &str, from: u32, texts: &[&str]) -> ConversationChange {
        ConversationChange {
            session_id: session.to_string(),
            from,
            entries: texts
                .iter()
                .map(|text| Entry::Assistant {
                    text: (*text).to_string(),
                    streaming: true,
                })
                .collect(),
        }
    }

    #[test]
    fn the_pieces_of_an_answer_go_out_as_one_change() {
        let (events, told, timer) = setup();

        events.conversation_changed(&change("a", 3, &["Hal"]));
        events.conversation_changed(&change("a", 3, &["Hallo"]));
        events.conversation_changed(&change("a", 4, &["Neu"]));
        assert!(told.conversations.lock().unwrap().is_empty());

        timer.ring();
        assert_eq!(
            *told.conversations.lock().unwrap(),
            [change("a", 3, &["Hallo", "Neu"])]
        );
    }

    #[test]
    fn a_change_further_up_replaces_all_that_waits() {
        let (events, told, timer) = setup();

        events.conversation_changed(&change("a", 5, &["alt"]));
        events.conversation_changed(&change("a", 1, &["x", "y"]));
        timer.ring();

        assert_eq!(
            *told.conversations.lock().unwrap(),
            [change("a", 1, &["x", "y"])]
        );
    }

    #[test]
    fn changes_with_a_gap_between_them_stay_two() {
        let (events, told, timer) = setup();

        events.conversation_changed(&change("a", 1, &["x"]));
        events.conversation_changed(&change("a", 5, &["y"]));
        timer.ring();

        assert_eq!(
            *told.conversations.lock().unwrap(),
            [change("a", 1, &["x"]), change("a", 5, &["y"])]
        );
    }

    #[test]
    fn only_the_shown_conversation_is_quick() {
        let (events, _, timer) = setup();
        events.show("a");

        events.conversation_changed(&change("a", 0, &["x"]));
        events.conversation_changed(&change("b", 0, &["y"]));

        assert_eq!(*timer.times.lock().unwrap(), [SHOWN_PACE, HIDDEN_PACE]);
    }

    #[test]
    fn what_waits_goes_out_when_the_session_comes_into_view() {
        let (events, told, _) = setup();

        events.conversation_changed(&change("a", 0, &["x"]));
        events.show("a");

        assert_eq!(told.conversations.lock().unwrap().len(), 1);
    }

    #[test]
    fn nothing_goes_out_for_a_closed_session() {
        let (events, told, timer) = setup();

        events.conversation_changed(&change("a", 0, &["x"]));
        events.session_closed("a");
        timer.ring();

        assert!(told.conversations.lock().unwrap().is_empty());
        assert_eq!(*told.closed.lock().unwrap(), ["a"]);
    }
}
