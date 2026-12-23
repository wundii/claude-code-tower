//! The files that are open in Tower's editor (spec 0044, ADR 0023). The core holds their
//! text and saves it by itself. It writes only over the text it knows, and stands back while
//! Claude writes. What neither side may lose is decided in [`document`].

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicU32;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, Weak};
use std::time::Duration;

use serde::Serialize;
use specta::Type;

use crate::dictation::Timer;
use crate::file_system::{FileSystem, Replaced};
use crate::file_view::language;
use crate::language_servers::editing::WorkspaceChange;
use document::{DiskText, Document, Found};
use drafts::{Draft, Drafts};
use rename::Plan;

mod document;
mod drafts;
mod merge;
pub(crate) mod rename;
#[cfg(test)]
mod tests;

pub use document::{EditDecision, EditDecisionError, EditStatus, Locked, NotSaved};
pub use merge::{ChangedLines, MergePart, MergeSide};
pub use rename::{RenameError, RenamePreview, RenamedFile, RenamedPlace};

/// How long after the first change it is saved, however much the user goes on typing (SP1).
/// The UI collects what is typed for a moment too, so this stays below a second.
const SAVE_AFTER: Duration = Duration::from_millis(700);
/// How large a file may be to be edited, in bytes (SP6).
const EDIT_LIMIT: usize = 5 * 1024 * 1024;
/// How often a text is tried to be written while others change the file at the same time.
/// After that it waits for the next occasion.
const MOST_ATTEMPTS: usize = 3;

/// A file in the editor, as the UI gets it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct EditedFile {
    /// Names the file in all commands of the editor.
    pub path: String,
    /// Counts on with each text the core puts into the editor. What the user types names
    /// the one it was typed on.
    pub generation: u32,
    pub status: EditStatus,
    /// The last decision in a conflict can be taken back.
    pub can_take_back: bool,
    /// The text for the editor, if it is a new one.
    pub text: Option<String>,
    /// What is different in it from the one before.
    pub changes: Vec<ChangedLines>,
    /// Something of that was written by someone else, like Claude.
    pub by_others: bool,
}

/// What came of opening a file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum OpenedFile {
    #[serde(rename_all = "camelCase")]
    Text {
        file: EditedFile,
        language: String,
    },
    /// It can only be looked at.
    Locked {
        reason: Locked,
    },
    Missing,
}

/// Is told how the files in the editor stand.
pub trait EditingEvents: Send + Sync {
    fn edited_file_changed(&self, file: &EditedFile);
}

/// Tells nobody.
#[derive(Debug, Clone, Copy, Default)]
pub struct NoEditingEvents;

impl EditingEvents for NoEditingEvents {
    fn edited_file_changed(&self, _file: &EditedFile) {}
}

/// Is told when Claude writes, by the sessions.
pub trait ClaudeWrites: Send + Sync {
    /// Claude is about to use a tool that writes: this file, or any if none is named. The
    /// tool runs only after this returns.
    fn before(&self, session: &str, call: &str, file: Option<&Path>);
    /// The tool call is over, whatever came of it.
    fn after(&self, session: &str, call: &str);
    /// No tool call of the session runs any more.
    fn over(&self, session: &str);
}

/// All files in the editor.
#[derive(Clone)]
pub struct Editing {
    inner: Arc<Inner>,
}

struct Inner {
    file_system: Arc<dyn FileSystem>,
    events: Arc<dyn EditingEvents>,
    timer: Arc<dyn Timer>,
    drafts: Drafts,
    numbers: Arc<AtomicU32>,
    state: Mutex<State>,
    /// The next saving. Dropping it calls it off.
    due: Mutex<Option<Box<dyn Send>>>,
}

#[derive(Default)]
struct State {
    open: BTreeMap<PathBuf, Open>,
    /// The tool calls of Claude that write right now, by session and call, with their file.
    writers: HashMap<(String, String), Option<PathBuf>>,
}

struct Open {
    document: Document,
    /// What the UI was told last, without the text.
    told: Option<EditedFile>,
    /// A copy lies in Tower's folder.
    has_draft: bool,
}

impl Editing {
    pub fn new(
        file_system: Arc<dyn FileSystem>,
        events: Arc<dyn EditingEvents>,
        timer: Arc<dyn Timer>,
        drafts_folder: PathBuf,
    ) -> Self {
        Self {
            inner: Arc::new(Inner {
                drafts: Drafts::new(file_system.clone(), drafts_folder),
                file_system,
                events,
                timer,
                numbers: Arc::new(AtomicU32::new(0)),
                state: Mutex::default(),
                due: Mutex::new(None),
            }),
        }
    }

    /// Opens a file for editing. The path is one without links. What the user typed before a
    /// crash is there again (A2).
    pub fn open(&self, path: &Path) -> OpenedFile {
        let inner = &self.inner;
        let mut state = inner.lock();
        let found = inner.read(path);

        if !state.open.contains_key(path) {
            let draft = inner.drafts.of(path);
            let has_draft = draft.is_some();
            let document = match (draft, &found) {
                (_, Found::Locked(reason)) => return OpenedFile::Locked { reason: *reason },
                (Some(draft), _) => {
                    Document::from_draft(inner.numbers.clone(), draft.known(), draft.text)
                }
                (None, Found::Text(text)) => Document::open(inner.numbers.clone(), text.clone()),
                (None, Found::Gone) => return OpenedFile::Missing,
            };
            state.open.insert(
                path.to_path_buf(),
                Open {
                    document,
                    told: None,
                    has_draft,
                },
            );
        }
        let held = state.is_written(path);
        let Some(open) = state.open.get_mut(path) else {
            return OpenedFile::Missing;
        };
        open.document.hold(held);
        open.document.take_disk(found);
        inner.save(path, open);

        // Whoever opens it needs the text, also if the file was open already.
        open.document.take_news();
        let mut file = view(path, &open.document);
        open.told = Some(file.clone());
        file.text = Some(open.document.text().to_string());
        OpenedFile::Text {
            file,
            language: language(path).to_string(),
        }
    }

    /// The user typed: `text` is all of it now. See [`Document::typed`] for the numbers.
    pub fn edit(&self, path: &Path, generation: u32, revision: u32, text: String) {
        let mut state = self.inner.lock();
        let Some(open) = state.open.get_mut(path) else {
            return;
        };

        if !open.document.typed(generation, revision, text) {
            // The editor shows a text that is long gone: it gets the present one.
            open.told = None;
        }
        self.inner.tell(path, open);
        if open.document.is_dirty() {
            Inner::save_soon(&self.inner);
        }
    }

    /// Saves the file now, if it may be.
    pub fn save_now(&self, path: &Path) {
        self.with(path, |inner, open| inner.save(path, open));
    }

    /// The editor of the file is closed. What cannot be saved stays as a copy.
    pub fn close(&self, path: &Path) {
        let mut state = self.inner.lock();
        if let Some(mut open) = state.open.remove(path) {
            // Someone may have put back what the user had saved, unnoticed so far.
            open.document.take_disk(self.inner.read(path));
            self.inner.save(path, &mut open);
        }
    }

    /// Saves all files, e.g. before Tower quits.
    pub fn save_all(&self) {
        self.inner.save_all();
    }

    /// Reads all files again: something in their folders changed.
    pub fn refresh(&self) {
        self.inner.refresh_all(&mut self.inner.lock());
    }

    /// The folders of the files in the editor, for watching them.
    pub fn folders(&self) -> Vec<PathBuf> {
        let mut folders: Vec<PathBuf> = self
            .inner
            .lock()
            .open
            .keys()
            .filter_map(|path| path.parent().map(Path::to_path_buf))
            .collect();
        folders.sort();
        folders.dedup();
        folders
    }

    /// Both texts of a conflict brought together, with the places that need a choice.
    pub fn conflict(&self, path: &Path, number: u32) -> Option<Vec<MergePart>> {
        self.inner.lock().open.get(path)?.document.parts(number)
    }

    /// The user decided a conflict (K2 to K4).
    ///
    /// # Errors
    ///
    /// Fails if the conflict is not the present one or a choice is missing.
    pub fn decide(
        &self,
        path: &Path,
        number: u32,
        decision: &EditDecision,
    ) -> Result<(), EditDecisionError> {
        self.change(path, |document| document.decide(number, decision))
    }

    /// Takes the last decision back (K5).
    ///
    /// # Errors
    ///
    /// Fails if the text or the file changed since.
    pub fn take_back_decision(&self, path: &Path) -> Result<(), EditDecisionError> {
        self.change(path, Document::take_back)
    }

    /// Changes a document as it stands with the file read anew.
    fn change(
        &self,
        path: &Path,
        change: impl FnOnce(&mut Document) -> Result<(), EditDecisionError>,
    ) -> Result<(), EditDecisionError> {
        self.with(path, |inner, open| {
            open.document.take_disk(inner.read(path));
            let result = change(&mut open.document);
            inner.save(path, open);
            result
        })
        .unwrap_or(Err(EditDecisionError::NotOpen))
    }

    /// Saves a file that is about to be renamed in, if it is open.
    ///
    /// # Errors
    ///
    /// Fails if Claude writes the file or if it holds something that cannot be saved.
    pub fn settle(&self, path: &Path) -> Result<(), RenameError> {
        self.inner.settle(&mut self.inner.lock(), path)
    }

    /// Works out what a rename writes, on the files as they are on the disk.
    ///
    /// # Errors
    ///
    /// Fails if one of the files cannot be changed as the language server wants it.
    pub fn plan_rename(
        &self,
        root: &Path,
        change: &WorkspaceChange,
        old_name: &str,
    ) -> Result<(Plan, Vec<RenamedFile>), RenameError> {
        let mut state = self.inner.lock();
        for (path, _) in &change.edits {
            self.inner.settle(&mut state, path)?;
        }
        let (plan, files) = rename::plan(self.inner.file_system.as_ref(), root, change, old_name)?;
        self.inner.settle_folders(&mut state, &plan)?;
        Ok((plan, files))
    }

    /// Writes all files of a rename or none. Those in the editor show the new text; one that
    /// got another path is closed, to be opened there.
    ///
    /// # Errors
    ///
    /// Fails if a file holds another text than when the rename was planned, if it cannot be
    /// saved before, or cannot be written.
    pub fn carry_out(&self, plan: &Plan) -> Result<(), RenameError> {
        // Held until all is done: nobody types into half a rename, and Claude waits.
        let mut state = self.inner.lock();
        for file in &plan.files {
            self.inner.settle(&mut state, &file.path)?;
        }
        self.inner.settle_folders(&mut state, plan)?;
        rename::carry_out(self.inner.file_system.as_ref(), plan)?;

        for file in &plan.files {
            if file.new_path.is_some() {
                state.open.remove(&file.path);
            } else if let Some(open) = state.open.get_mut(&file.path) {
                match DiskText::of(&file.new) {
                    Some(now) => open.document.renamed(now),
                    None => open.document.take_disk(self.inner.read(&file.path)),
                }
                self.inner.tell(&file.path, open);
            }
        }
        state.open.retain(|path, _| !plan.moves_folder_of(path));
        Ok(())
    }

    fn with<T>(&self, path: &Path, act: impl FnOnce(&Inner, &mut Open) -> T) -> Option<T> {
        let mut state = self.inner.lock();
        let open = state.open.get_mut(path)?;

        Some(act(&self.inner, open))
    }
}

impl ClaudeWrites for Editing {
    fn before(&self, session: &str, call: &str, file: Option<&Path>) {
        let inner = &self.inner;
        let file = file.map(|file| inner.resolved(file));
        let mut state = inner.lock();

        match &file {
            // C1: Claude finds what the user typed so far.
            Some(file) => {
                if let Some(open) = state.open.get_mut(file) {
                    inner.save(file, open);
                    open.document.hold(true);
                    inner.tell(file, open);
                }
            }
            // C4
            None => inner.save_open(&mut state),
        }
        state
            .writers
            .insert((session.to_string(), call.to_string()), file);
    }

    fn after(&self, session: &str, call: &str) {
        let mut state = self.inner.lock();
        let key = (session.to_string(), call.to_string());
        if let Some(file) = state.writers.remove(&key) {
            self.inner.written_by_claude(&mut state, file.as_deref());
        }
    }

    fn over(&self, session: &str) {
        let mut state = self.inner.lock();
        let ended: Vec<_> = state
            .writers
            .extract_if(|(of, _), _| of == session)
            .collect();
        for (_, file) in ended {
            self.inner.written_by_claude(&mut state, file.as_deref());
        }
    }
}

impl State {
    /// Claude was let to the file and is not done.
    fn is_written(&self, path: &Path) -> bool {
        self.writers
            .values()
            .any(|file| file.as_deref() == Some(path))
    }
}

impl Inner {
    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn resolved(&self, path: &Path) -> PathBuf {
        // A file that is about to be made has no path without links yet, but its folder may.
        self.file_system.resolve(path).unwrap_or_else(|_| {
            path.parent()
                .and_then(|folder| self.file_system.resolve(folder).ok())
                .zip(path.file_name())
                .map_or_else(|| path.to_path_buf(), |(folder, name)| folder.join(name))
        })
    }

    fn read(&self, path: &Path) -> Found {
        match self.file_system.read_text(path) {
            Ok(Some(text)) if text.len() > EDIT_LIMIT => Found::Locked(Locked::TooLarge),
            Ok(Some(text)) => {
                DiskText::of(&text).map_or(Found::Locked(Locked::MixedLineEnds), Found::Text)
            }
            Ok(None) => Found::Gone,
            Err(_) => Found::Locked(Locked::NotText),
        }
    }

    /// Saves the file for a rename. Fine if it is not open.
    fn settle(&self, state: &mut State, path: &Path) -> Result<(), RenameError> {
        let named = || path.to_string_lossy().into_owned();
        if state.is_written(path) {
            return Err(RenameError::ClaudeWrites { path: named() });
        }
        let Some(open) = state.open.get_mut(path) else {
            return Ok(());
        };
        open.document.take_disk(self.read(path));
        self.save(path, open);
        if open.document.is_dirty() {
            return Err(RenameError::Unsaved { path: named() });
        }
        Ok(())
    }

    /// Saves what is open in the folders a rename moves.
    fn settle_folders(&self, state: &mut State, plan: &Plan) -> Result<(), RenameError> {
        let concerned: Vec<PathBuf> = state
            .open
            .keys()
            .chain(state.writers.values().flatten())
            .filter(|path| plan.moves_folder_of(path))
            .cloned()
            .collect();
        concerned
            .iter()
            .try_for_each(|path| self.settle(state, path))
    }

    /// Writes the text into the file if it may be written now, keeps a copy if not, and says
    /// how the file stands.
    fn save(&self, path: &Path, open: &mut Open) {
        for _ in 0..MOST_ATTEMPTS {
            let Some((expected, text)) = open.document.to_write() else {
                break;
            };
            let expected = expected.map(|expected| expected.raw());
            match self
                .file_system
                .replace_text(path, expected.as_deref(), &text.raw())
            {
                Ok(Replaced::Written) => open.document.written(text),
                Ok(Replaced::OtherText) => open.document.take_disk(self.read(path)),
                Err(error) => {
                    open.document.write_failed(error.to_string());
                    break;
                }
            }
        }

        self.keep_draft(path, open);
        self.tell(path, open);
    }

    fn keep_draft(&self, path: &Path, open: &mut Open) {
        if open.document.is_dirty() {
            let known = open.document.ancestor();
            let kept = self.drafts.keep(&Draft {
                path: path.to_path_buf(),
                text: open.document.text().to_string(),
                ancestor: known.text,
                crlf: known.crlf,
            });
            match kept {
                Ok(()) => open.has_draft = true,
                Err(error) => eprintln!(
                    "tower: no copy of the unsaved text of {}: {error}",
                    path.display()
                ),
            }
        } else if open.has_draft {
            match self.drafts.forget(path) {
                Ok(()) => open.has_draft = false,
                Err(error) => eprintln!(
                    "tower: the copy of the text of {} stays: {error}",
                    path.display()
                ),
            }
        }
    }

    fn save_open(&self, state: &mut State) {
        for (path, open) in &mut state.open {
            self.save(path, open);
        }
    }

    fn save_all(&self) {
        self.save_open(&mut self.lock());
    }

    /// Saves in a moment. If that is planned already, it stays at that time.
    fn save_soon(this: &Arc<Self>) {
        let mut due = this.due.lock().unwrap_or_else(PoisonError::into_inner);
        if due.is_some() {
            return;
        }
        let later: Weak<Self> = Arc::downgrade(this);
        *due = Some(this.timer.after(
            SAVE_AFTER,
            Box::new(move || {
                if let Some(inner) = later.upgrade() {
                    // First, so that what is typed from now on plans the next saving.
                    let done = inner
                        .due
                        .lock()
                        .unwrap_or_else(PoisonError::into_inner)
                        .take();
                    drop(done);
                    inner.save_all();
                }
            }),
        ));
    }

    /// Takes in what Claude wrote and lets saving go on.
    fn written_by_claude(&self, state: &mut State, file: Option<&Path>) {
        let Some(file) = file else {
            self.refresh_all(state);
            return;
        };
        let held = state.is_written(file);
        if let Some(open) = state.open.get_mut(file) {
            open.document.hold(held);
            open.document.take_disk(self.read(file));
            self.save(file, open);
        }
    }

    fn refresh_all(&self, state: &mut State) {
        for (path, open) in &mut state.open {
            open.document.take_disk(self.read(path));
            self.save(path, open);
        }
    }

    /// Tells the UI how the file stands, if that is new, and its text if the core changed it.
    fn tell(&self, path: &Path, open: &mut Open) {
        let now = view(path, &open.document);
        if open.told.as_ref() == Some(&now) {
            return;
        }
        let new_text = open
            .told
            .as_ref()
            .is_none_or(|told| told.generation != now.generation);

        let mut file = now.clone();
        if new_text {
            let news = open.document.take_news();
            file.text = Some(open.document.text().to_string());
            file.changes = news.changes;
            file.by_others = news.by_others;
        }
        self.events.edited_file_changed(&file);
        open.told = Some(now);
    }
}

fn view(path: &Path, document: &Document) -> EditedFile {
    EditedFile {
        path: path.to_string_lossy().into_owned(),
        generation: document.generation(),
        status: document.status(),
        can_take_back: document.can_take_back(),
        text: None,
        changes: Vec::new(),
        by_others: false,
    }
}
