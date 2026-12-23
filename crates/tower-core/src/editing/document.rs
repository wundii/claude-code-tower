//! The rules for one file that is open in the editor (spec 0044). Nothing here reaches
//! outside: the service reads and writes and tells the document what it found.

use std::sync::Arc;
use std::sync::atomic::{AtomicU32, Ordering};

use serde::Serialize;
use specta::Type;

use super::merge::{self, ChangedLines, MergePart, MergeSide};

/// Why a file can only be looked at (SP6).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum Locked {
    /// It lies in no project, or in Git's own folder.
    Outside,
    TooLarge,
    NotText,
    /// Some lines end with `\r\n` and some do not: the editor could not keep that.
    MixedLineEnds,
}

/// Why the text is not in the file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum NotSaved {
    WriteFailed {
        reason: String,
    },
    /// The file became one that can only be looked at.
    Locked {
        reason: Locked,
    },
}

/// How a file in the editor stands.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum EditStatus {
    Saved,
    /// It will be saved within a second.
    Unsaved,
    /// Claude was let to the file; saving waits (C2).
    ClaudeWrites,
    /// The user has to decide (K2).
    Conflict {
        /// Names the conflict when the user decides, so the choice is for what they saw.
        number: u32,
        /// How many places need a choice if both are brought together.
        overlaps: u32,
        /// The file is gone.
        deleted: bool,
    },
    NotSaved {
        reason: NotSaved,
    },
    /// The file was deleted, and nothing of the user is lost by that.
    Gone,
}

/// What the user decided in a conflict.
#[derive(Debug, Clone, PartialEq, Eq, serde::Deserialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum EditDecision {
    Mine,
    Theirs,
    /// Both, with a choice for each place both changed.
    Together {
        choices: Vec<MergeSide>,
    },
}

/// Why a decision does not count.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum EditDecisionError {
    /// The file is not open in the editor.
    NotOpen,
    /// There is no conflict, or another one by now (K6).
    Outdated,
    /// The choices do not fit the places.
    ChoicesMissing,
    /// The last decision cannot be taken back any more (K5).
    NothingToTakeBack,
}

/// A text as a file holds it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiskText {
    /// With `\n` at the end of each line.
    pub text: String,
    /// The file ends its lines with `\r\n`.
    pub crlf: bool,
}

impl DiskText {
    /// `None` if the lines end in different ways.
    pub fn of(raw: &str) -> Option<Self> {
        let returns = raw.matches('\r').count();
        if returns == 0 {
            return Some(Self {
                text: raw.to_string(),
                crlf: false,
            });
        }
        let pairs = raw.matches("\r\n").count();
        let ends = raw.matches('\n').count();

        (returns == pairs && ends == pairs).then(|| Self {
            text: raw.replace("\r\n", "\n"),
            crlf: true,
        })
    }

    /// What the file holds.
    pub fn raw(&self) -> String {
        if self.crlf {
            self.text.replace('\n', "\r\n")
        } else {
            self.text.clone()
        }
    }
}

/// What lies on the disk.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Found {
    Text(DiskText),
    Gone,
    Locked(Locked),
}

#[derive(Debug, Clone)]
struct Conflict {
    number: u32,
    /// What both changes were made from.
    ancestor: String,
    /// The other text the user chooses from; `None` if the file was deleted.
    theirs: Option<DiskText>,
    /// The other text puts back what the user had changed and saved.
    takes_back: bool,
}

/// The text the UI had before the core put another in its place. What was typed on it may
/// still be on its way.
#[derive(Debug, Clone)]
struct Former {
    generation: u32,
    revision: u32,
    text: String,
}

/// What the editor shows until it is told of the present text.
#[derive(Debug, Clone)]
struct Unseen {
    text: String,
    /// Someone else wrote something of the present text.
    by_others: bool,
}

/// What is new in the text for the editor.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct News {
    pub changes: Vec<ChangedLines>,
    pub by_others: bool,
}

/// What was there before a decision.
#[derive(Debug, Clone)]
struct Undo {
    mine: String,
    conflict: Conflict,
    /// What the decision made of it.
    result: String,
}

pub struct Document {
    /// Counts on for each text the core puts into the editor, and for each conflict.
    numbers: Arc<AtomicU32>,
    generation: u32,
    revision: u32,
    former: Option<Former>,
    unseen: Option<Unseen>,
    /// What the user sees in the editor.
    text: String,
    /// The text that was last the same in the editor and in the file.
    saved: String,
    /// What the file holds, as far as Tower knows. `None` if it is gone.
    disk: Option<DiskText>,
    /// The file ends its lines with `\r\n`, or did so before it was deleted.
    crlf: bool,
    /// The user's changes are counted from this text on: that of the opening, or what
    /// someone else wrote last.
    since: String,
    /// Claude was let to the file.
    held: bool,
    conflict: Option<Conflict>,
    undo: Option<Undo>,
    not_saved: Option<NotSaved>,
    /// The user wants the deleted file back.
    create: bool,
}

impl Document {
    pub fn open(numbers: Arc<AtomicU32>, disk: DiskText) -> Self {
        Self {
            generation: next(&numbers),
            numbers,
            revision: 0,
            former: None,
            unseen: None,
            text: disk.text.clone(),
            saved: disk.text.clone(),
            since: disk.text.clone(),
            crlf: disk.crlf,
            disk: Some(disk),
            held: false,
            conflict: None,
            undo: None,
            not_saved: None,
            create: false,
        }
    }

    /// The file with a text of the user that did not make it into the file before (A2).
    /// `known` is the file as it was then.
    pub fn from_draft(numbers: Arc<AtomicU32>, known: DiskText, text: String) -> Self {
        let mut document = Self::open(numbers, known);
        document.text = text;
        document
    }

    pub fn generation(&self) -> u32 {
        self.generation
    }

    pub fn text(&self) -> &str {
        &self.text
    }

    /// There is something of the user's that is not in the file, or not for certain.
    pub fn is_dirty(&self) -> bool {
        self.text != self.saved || self.create || self.conflict.is_some()
    }

    /// The text the user's unsaved changes were made from.
    pub fn ancestor(&self) -> DiskText {
        DiskText {
            text: self
                .conflict
                .as_ref()
                .map_or(&self.saved, |conflict| &conflict.ancestor)
                .clone(),
            crlf: self.crlf,
        }
    }

    pub fn can_take_back(&self) -> bool {
        self.conflict.is_none()
            && self
                .undo
                .as_ref()
                // Tower deletes no file, so a deletion cannot be chosen a second time.
                .is_some_and(|undo| undo.result == self.text && undo.conflict.theirs.is_some())
    }

    pub fn status(&self) -> EditStatus {
        if let Some(conflict) = &self.conflict {
            let parts = self.parts_of(conflict);
            return EditStatus::Conflict {
                number: conflict.number,
                overlaps: u32::try_from(merge::overlaps(&parts)).unwrap_or(u32::MAX),
                deleted: conflict.theirs.is_none(),
            };
        }
        if let Some(reason) = &self.not_saved {
            return EditStatus::NotSaved {
                reason: reason.clone(),
            };
        }
        if self.held {
            return EditStatus::ClaudeWrites;
        }
        if self.is_dirty() {
            return EditStatus::Unsaved;
        }
        if self.disk.is_none() {
            return EditStatus::Gone;
        }
        EditStatus::Saved
    }

    /// The user typed. `generation` says on which text of the core, `revision` counts on
    /// with each change. `false` if this is about a text nobody has any more.
    pub fn typed(&mut self, generation: u32, revision: u32, text: String) -> bool {
        if generation == self.generation {
            if revision > self.revision {
                self.revision = revision;
                self.set_text(text);
            }
            return true;
        }

        let Some(former) = self
            .former
            .take_if(|former| former.generation == generation)
        else {
            return false;
        };
        if revision <= former.revision || text == former.text {
            self.former = Some(former);
            return true;
        }
        // Typed on the text before, while the other one was on its way to the editor: the
        // user has something of their own that the present text does not have.
        let theirs = DiskText {
            text: std::mem::replace(&mut self.text, text.clone()),
            crlf: self.crlf,
        };
        if self.conflict.is_none() {
            self.conflict = Some(Conflict {
                number: next(&self.numbers),
                ancestor: former.text,
                theirs: Some(theirs),
                takes_back: false,
            });
        }
        self.undo = None;
        self.generation = next(&self.numbers);
        self.revision = 0;
        // More may follow on the same text.
        self.former = Some(Former {
            generation,
            revision,
            text,
        });
        true
    }

    fn set_text(&mut self, text: String) {
        if text == self.text {
            return;
        }
        self.text = text;
        self.undo = None;
        if matches!(self.not_saved, Some(NotSaved::WriteFailed { .. })) {
            // The next attempt says whether it works again (SP5).
            self.not_saved = None;
        }
        if self.disk.is_none() && !self.create && self.conflict.is_none() {
            // Typed into a file that is gone (K8).
            self.conflict = Some(Conflict {
                number: next(&self.numbers),
                ancestor: self.saved.clone(),
                theirs: None,
                takes_back: false,
            });
        }
    }

    /// Claude may write now, or is done.
    pub fn hold(&mut self, held: bool) {
        self.held = held;
    }

    /// What to write over what, if the text is to be saved now.
    pub fn to_write(&self) -> Option<(Option<DiskText>, DiskText)> {
        let locked = matches!(self.not_saved, Some(NotSaved::Locked { .. }));
        if self.held || locked || self.conflict.is_some() || !self.is_dirty() {
            return None;
        }

        let text = DiskText {
            text: self.text.clone(),
            crlf: self.crlf,
        };
        Some((self.disk.clone(), text))
    }

    /// The text is in the file now.
    pub fn written(&mut self, text: DiskText) {
        self.saved.clone_from(&text.text);
        self.disk = Some(text);
        self.not_saved = None;
        self.create = false;
    }

    pub fn write_failed(&mut self, reason: String) {
        self.not_saved = Some(NotSaved::WriteFailed { reason });
    }

    /// Takes in what lies on the disk now.
    pub fn take_disk(&mut self, found: Found) {
        let now = match found {
            Found::Locked(reason) => {
                self.not_saved = Some(NotSaved::Locked { reason });
                return;
            }
            Found::Text(text) => Some(text),
            Found::Gone => None,
        };
        if matches!(self.not_saved, Some(NotSaved::Locked { .. })) {
            self.not_saved = None;
        }
        if now == self.disk {
            return;
        }

        let known = std::mem::replace(&mut self.disk, now.clone());
        if let Some(now) = &now {
            self.crlf = now.crlf;
        }
        self.undo = None;
        self.create = false;
        if let Some(now) = &now
            && now.text == self.text
        {
            // It holds what the user wants already (K7).
            self.settle_at(now.text.clone());
            return;
        }

        if let Some(conflict) = &mut self.conflict {
            let other_change_is_gone = !conflict.takes_back
                && now
                    .as_ref()
                    .is_some_and(|now| now.text == conflict.ancestor);
            if other_change_is_gone {
                // K7
                self.saved.clone_from(&conflict.ancestor);
                self.since.clone_from(&conflict.ancestor);
                self.conflict = None;
                return;
            }
            conflict.theirs = now;
            conflict.number = next(&self.numbers);
            return;
        }

        let Some(now) = now else {
            if self.is_dirty() {
                self.conflict = Some(Conflict {
                    number: next(&self.numbers),
                    ancestor: self.saved.clone(),
                    theirs: None,
                    takes_back: false,
                });
            }
            return;
        };
        if known.is_some_and(|known| known.text == now.text) {
            // Only the ends of the lines changed.
            return;
        }

        let taken_back = merge::takes_back(&self.since, &self.saved, &now.text);
        if self.is_dirty() || taken_back {
            self.conflict = Some(Conflict {
                number: next(&self.numbers),
                ancestor: if taken_back {
                    self.since.clone()
                } else {
                    self.saved.clone()
                },
                theirs: Some(now),
                takes_back: taken_back,
            });
            return;
        }

        self.show(now.text.clone(), true);
        self.settle_at(now.text);
    }

    /// The editor and the file hold this text, and nobody disagrees.
    fn settle_at(&mut self, text: String) {
        self.since.clone_from(&text);
        self.saved = text;
        self.conflict = None;
        self.not_saved = None;
    }

    /// The user renamed something, which wrote this text over the saved one.
    pub fn renamed(&mut self, now: DiskText) {
        self.show(now.text.clone(), false);
        self.undo = None;
        self.written(now);
    }

    /// What is new since this was asked last.
    pub fn take_news(&mut self) -> News {
        self.unseen
            .take()
            .map_or_else(News::default, |unseen| News {
                changes: merge::changed_lines(&unseen.text, &self.text),
                by_others: unseen.by_others,
            })
    }

    /// Puts another text into the editor.
    fn show(&mut self, text: String, by_others: bool) {
        if text == self.text {
            return;
        }
        self.unseen
            .get_or_insert_with(|| Unseen {
                text: self.text.clone(),
                by_others: false,
            })
            .by_others |= by_others;
        self.former = Some(Former {
            generation: self.generation,
            revision: self.revision,
            text: std::mem::replace(&mut self.text, text),
        });
        self.generation = next(&self.numbers);
        self.revision = 0;
    }

    /// What both texts of the conflict are together, to look at and to choose from.
    pub fn parts(&self, number: u32) -> Option<Vec<MergePart>> {
        self.conflict
            .as_ref()
            .filter(|conflict| conflict.number == number)
            .map(|conflict| self.parts_of(conflict))
    }

    fn parts_of(&self, conflict: &Conflict) -> Vec<MergePart> {
        let theirs = conflict.theirs.as_ref().map_or("", |theirs| &theirs.text);
        merge::merge(&conflict.ancestor, &self.text, theirs)
    }

    /// The user decided the conflict. Saving goes on with the result (K4).
    pub fn decide(
        &mut self,
        number: u32,
        decision: &EditDecision,
    ) -> Result<(), EditDecisionError> {
        let conflict = self
            .conflict
            .as_ref()
            .filter(|conflict| conflict.number == number)
            .ok_or(EditDecisionError::Outdated)?
            .clone();
        let theirs = conflict.theirs.as_ref().map(|theirs| theirs.text.clone());
        let result = match (decision, &theirs) {
            (EditDecision::Mine, _) => self.text.clone(),
            (EditDecision::Theirs, Some(theirs)) => theirs.clone(),
            // The file stays deleted; the editor keeps showing what was in it.
            (EditDecision::Theirs, None) => self.saved.clone(),
            (EditDecision::Together { choices }, _) => {
                merge::with_choices(&self.parts_of(&conflict), choices)
                    .ok_or(EditDecisionError::ChoicesMissing)?
            }
        };

        // From here on the user's changes are counted from the text of the others.
        self.since = theirs.unwrap_or_else(|| self.saved.clone());
        if let Some(disk) = &self.disk {
            self.saved.clone_from(&disk.text);
        }
        self.create = self.disk.is_none() && !matches!(decision, EditDecision::Theirs);
        self.undo = Some(Undo {
            mine: self.text.clone(),
            conflict,
            result: result.clone(),
        });
        self.conflict = None;
        self.show(result, !matches!(decision, EditDecision::Mine));
        Ok(())
    }

    /// Takes the last decision back: the conflict is there again (K5).
    pub fn take_back(&mut self) -> Result<(), EditDecisionError> {
        if !self.can_take_back() {
            return Err(EditDecisionError::NothingToTakeBack);
        }
        let undo = self
            .undo
            .take()
            .ok_or(EditDecisionError::NothingToTakeBack)?;

        self.show(undo.mine, false);
        self.create = false;
        self.conflict = Some(Conflict {
            number: next(&self.numbers),
            ..undo.conflict
        });
        Ok(())
    }
}

fn next(numbers: &AtomicU32) -> u32 {
    numbers.fetch_add(1, Ordering::Relaxed) + 1
}
