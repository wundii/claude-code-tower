//! The messages of a session that wait until Claude is done (spec 0003, W1 to W11).

use std::collections::VecDeque;

use serde::Serialize;
use specta::Type;

use crate::composer::{MessageImage, Outgoing};

/// The waiting message the user is writing anew.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct EditedMessage {
    /// Its place in the line.
    pub index: u32,
}

/// The line of the waiting messages. The one that is being edited does not leave it.
#[derive(Default)]
pub struct Waiting {
    messages: VecDeque<Outgoing>,
    /// The place of the message that is being edited.
    edited: Option<usize>,
}

impl Waiting {
    pub fn push(&mut self, message: Outgoing) {
        self.messages.push_back(message);
    }

    /// Takes the first message out. Gives none while that one is being edited: those behind
    /// it keep their turn.
    pub fn next(&mut self) -> Option<Outgoing> {
        if self.edited == Some(0) {
            return None;
        }

        self.remove(0)
    }

    /// Takes out the `index`-th message if it still is the one with the text `shown`.
    pub fn withdraw(&mut self, index: usize, shown: &str) -> Option<Outgoing> {
        if !self.is_at(index, shown) {
            return None;
        }

        self.remove(index)
    }

    /// Puts the `index`-th message to the place `to`, counted in the line without it, if it
    /// still is the one with the text `shown`. Says whether it was.
    pub fn move_to(&mut self, index: usize, shown: &str, to: usize) -> bool {
        let edits_it = self.edited == Some(index);
        let Some(message) = self.withdraw(index, shown) else {
            return false;
        };

        let to = to.min(self.messages.len());
        self.messages.insert(to, message);
        self.edited = match self.edited {
            _ if edits_it => Some(to),
            Some(edited) if to <= edited => Some(edited + 1),
            edited => edited,
        };

        true
    }

    /// The user edits the `index`-th message from now on, if it still is the one with the
    /// text `shown`, and gets all of it. Only one is edited at a time.
    pub fn edit(&mut self, index: usize, shown: &str) -> Option<Outgoing> {
        if !self.is_at(index, shown) {
            return None;
        }

        self.edited = Some(index);
        self.messages.get(index).cloned()
    }

    /// Puts what the user made of the edited message in its place.
    pub fn save(&mut self, message: Outgoing) {
        let edited = self.edited.take();
        if let Some(waiting) = edited.and_then(|index| self.messages.get_mut(index)) {
            *waiting = message;
        }
    }

    pub fn is_editing(&self) -> bool {
        self.edited.is_some()
    }

    /// The edited message stays as it was.
    pub fn leave(&mut self) {
        self.edited = None;
    }

    /// The messages as the conversation shows them.
    pub fn shown(&self) -> Vec<String> {
        self.messages.iter().map(Outgoing::shown).collect()
    }

    /// The ids of the images of each message, in the order of the line.
    pub fn image_ids(&self) -> Vec<Vec<String>> {
        self.messages
            .iter()
            .map(|message| {
                message
                    .kept_images()
                    .into_iter()
                    .map(|image| image.id)
                    .collect()
            })
            .collect()
    }

    /// The image with this id among those of the waiting messages.
    pub fn image(&self, id: &str) -> Option<MessageImage> {
        self.messages
            .iter()
            .flat_map(Outgoing::kept_images)
            .find(|image| image.id == id)
    }

    pub fn edited(&self) -> Option<EditedMessage> {
        Some(EditedMessage {
            index: u32::try_from(self.edited?).ok()?,
        })
    }

    fn is_at(&self, index: usize, shown: &str) -> bool {
        self.messages
            .get(index)
            .is_some_and(|message| message.shown() == shown)
    }

    fn remove(&mut self, index: usize) -> Option<Outgoing> {
        let message = self.messages.remove(index)?;
        self.edited = match self.edited {
            Some(edited) if edited == index => None,
            Some(edited) if edited > index => Some(edited - 1),
            edited => edited,
        };

        Some(message)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::composer::PastedPart;

    fn line(texts: &[&str]) -> Waiting {
        let mut waiting = Waiting::default();
        for text in texts {
            waiting.push(Outgoing::text(text));
        }

        waiting
    }

    fn edited_text(waiting: &Waiting) -> Option<String> {
        let edited = waiting.edited()?;

        waiting.shown().get(edited.index as usize).cloned()
    }

    #[test]
    fn the_edited_message_is_followed_when_one_before_it_leaves() {
        let mut waiting = line(&["One", "Two", "Three"]);
        waiting.edit(1, "Two");

        waiting.next();

        assert_eq!(edited_text(&waiting).as_deref(), Some("Two"));
    }

    #[test]
    fn the_edited_message_is_followed_when_it_is_moved() {
        let mut waiting = line(&["One", "Two", "Three"]);
        waiting.edit(0, "One");

        waiting.move_to(0, "One", 2);

        assert_eq!(waiting.shown(), ["Two", "Three", "One"]);
        assert_eq!(edited_text(&waiting).as_deref(), Some("One"));
    }

    #[test]
    fn the_edited_message_is_followed_when_others_are_moved_past_it() {
        for (from, text, to) in [(0, "One", 2), (2, "Three", 0), (0, "One", 1)] {
            let mut waiting = line(&["One", "Two", "Three"]);
            waiting.edit(1, "Two");

            waiting.move_to(from, text, to);

            assert_eq!(edited_text(&waiting).as_deref(), Some("Two"));
        }
    }

    #[test]
    fn nothing_is_edited_any_more_once_the_message_is_taken_back() {
        let mut waiting = line(&["One", "Two"]);
        waiting.edit(0, "One");

        waiting.withdraw(0, "One");

        assert_eq!(waiting.edited(), None);
    }

    #[test]
    fn a_message_is_edited_with_all_that_goes_along() {
        let mut waiting = Waiting::default();
        let message = Outgoing {
            text: "Look: long text".to_string(),
            shown_text: Some("Look: [Pasted]".to_string()),
            images: Vec::new(),
            pastes: vec![PastedPart {
                number: 1,
                placeholder: "[Pasted]".to_string(),
                text: "long text".to_string(),
            }],
        };
        waiting.push(message.clone());

        assert_eq!(waiting.edit(0, "Look: [Pasted]"), Some(message));
        assert_eq!(waiting.edit(0, "Something else"), None);

        waiting.save(Outgoing::text("Short"));
        assert_eq!(waiting.shown(), ["Short"]);
        assert!(!waiting.is_editing());
    }
}
