//! All files of a project (spec 0028): its folders one by one as a tree, the search for a
//! file by its name, and the search for a text in the files.
//!
//! Tower walks the folder itself instead of asking Git for its files: Git does not go into
//! another repository in a folder, and there may be no repository at all. Git only says how
//! each file differs and what is ignored. There is no index; every search reads anew and
//! gives up as soon as another one starts.

pub(crate) mod marks;
mod text_search;

use std::cmp::Ordering;
use std::ops::ControlFlow;
use std::path::{Component, Path};
use std::sync::atomic::{self, AtomicU32};

use serde::Serialize;
use specta::Type;

use crate::file_system::{EntryKind, FileSystem, FolderEntry};
use crate::git_changes::{GitState, GitStatus};
pub use marks::TextPart;
pub(crate) use marks::Words;
use marks::parts;
pub use text_search::{FoundLine, FoundLines, find_text};

/// How many files a search by name gives at most (SN5).
pub const MOST_FILES: usize = 200;

/// Git's own folder, or the file that stands for it in a worktree.
const GIT_FOLDER: &str = ".git";

/// Some folders of a project with what lies in them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectTree {
    /// The folders that were asked for and are there.
    pub folders: Vec<ProjectFolder>,
    /// The project is in a Git repository: only then can files be ignored.
    pub in_repository: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectFolder {
    /// From the project folder on. Empty for that one itself.
    pub path: String,
    /// Folders first, then files, each by name.
    pub entries: Vec<ProjectEntry>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectEntry {
    /// The name. For a chain of folders that hold nothing else all of them: `crates/core/src`.
    pub name: String,
    /// From the project folder on. For a chain the path of its last folder.
    pub path: String,
    pub kind: ProjectEntryKind,
    /// How it differs from the last commit.
    pub git: GitState,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ProjectEntryKind {
    File,
    Folder,
    /// A link to a folder. Tower does not follow it.
    LinkedFolder,
}

/// What a search by name found.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FoundFiles {
    pub files: Vec<FoundFile>,
    /// There are more than the `MOST_FILES` that are given.
    pub more: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FoundFile {
    /// From the project folder on.
    pub path: String,
    pub name: Vec<TextPart>,
    /// The folder it lies in, from the project folder on. Empty in the project folder.
    pub folder: Vec<TextPart>,
    pub git: GitState,
}

/// Knows the search that was started last. An earlier one gives up when it asks.
#[derive(Debug, Default)]
pub struct RunningSearch {
    latest: AtomicU32,
}

impl RunningSearch {
    /// Starts a search and ends the one before.
    pub fn start(&self) -> SearchTurn<'_> {
        let number = self.latest.fetch_add(1, atomic::Ordering::SeqCst);

        SearchTurn {
            search: self,
            number: number.wrapping_add(1),
        }
    }

    /// Ends the search that runs, if there is one.
    pub fn cancel(&self) {
        self.latest.fetch_add(1, atomic::Ordering::SeqCst);
    }
}

/// One search among those that were started.
pub struct SearchTurn<'a> {
    search: &'a RunningSearch,
    number: u32,
}

impl SearchTurn<'_> {
    /// Another search was started since, or this one was ended.
    pub fn is_over(&self) -> bool {
        self.search.latest.load(atomic::Ordering::SeqCst) != self.number
    }
}

/// A project folder as it is read: where it lies, what Git says, and whether ignored files
/// count.
#[derive(Clone, Copy)]
pub struct Project<'a> {
    pub file_system: &'a dyn FileSystem,
    pub status: &'a GitStatus,
    pub folder: &'a Path,
    pub with_ignored: bool,
}

/// What lies in the given folders of the project. One that is not there any more is left out.
pub fn tree(project: &Project, paths: &[String]) -> ProjectTree {
    ProjectTree {
        folders: paths
            .iter()
            .filter_map(|path| project.folder_at(path))
            .collect(),
        in_repository: project.status.in_repository(),
    }
}

/// The files whose path from the project folder on holds every word, whatever its case.
/// `None` if the search was ended.
pub fn find_files(project: &Project, text: &str, turn: &SearchTurn) -> Option<FoundFiles> {
    let words = Words::of(text);
    let mut found: Vec<(Rank, String, GitState)> = Vec::new();

    let walked = project.walk(&mut |path, git| {
        if turn.is_over() {
            return ControlFlow::Break(());
        }
        if let Some(rank) = Rank::of(path, &words) {
            found.push((rank, path.to_string(), git));
        }

        ControlFlow::Continue(())
    });
    if walked.is_break() || turn.is_over() {
        return None;
    }

    found.sort_by(|(rank, path, _), (other_rank, other_path, _)| {
        (rank, path.chars().count())
            .cmp(&(other_rank, other_path.chars().count()))
            .then_with(|| path.cmp(other_path))
    });

    Some(FoundFiles {
        more: found.len() > MOST_FILES,
        files: found
            .into_iter()
            .take(MOST_FILES)
            .map(|(_, path, git)| FoundFile::of(path, git, &words))
            .collect(),
    })
}

impl FoundFile {
    /// The file with the places of the words marked in its name and in its folder.
    pub(crate) fn of(path: String, git: GitState, words: &Words) -> Self {
        let places = words.places_in(&path);
        let name_at = path.rfind('/').map_or(0, |at| at + 1);

        Self {
            name: parts(&path, name_at..path.len(), &places),
            folder: parts(&path, 0..name_at.saturating_sub(1), &places),
            path,
            git,
        }
    }
}

/// How well a path fits, the best first (SN2).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Rank {
    NameBegins,
    NameHolds,
    PathHolds,
}

impl Rank {
    /// `None` if a word is missing in the path.
    fn of(path: &str, words: &Words) -> Option<Self> {
        let path = marks::lower(path);
        if !words.all_in(&path) {
            return None;
        }

        let name = path.rsplit('/').next().unwrap_or(&path);
        Some(if !words.all_in(name) {
            Rank::PathHolds
        } else if words.one_begins(name) {
            Rank::NameBegins
        } else {
            Rank::NameHolds
        })
    }
}

impl Project<'_> {
    fn folder_at(&self, path: &str) -> Option<ProjectFolder> {
        // Nothing above the project folder is read, whoever asks.
        let inside = Path::new(path)
            .components()
            .all(|part| matches!(part, Component::Normal(_)));
        if !inside {
            return None;
        }

        let entries = self
            .entries(path)?
            .into_iter()
            .map(|entry| self.with_chain(entry))
            .collect();

        Some(ProjectFolder {
            path: path.to_string(),
            entries,
        })
    }

    /// What lies in a folder and is to be shown, in the order of the tree. `None` if the
    /// folder cannot be read.
    fn entries(&self, path: &str) -> Option<Vec<ProjectEntry>> {
        let mut listed = self.file_system.list_folder(&self.folder.join(path)).ok()?;
        listed.sort_by(in_tree_order);

        Some(
            listed
                .into_iter()
                .filter(|entry| entry.name != GIT_FOLDER)
                .map(|entry| self.entry(path, entry))
                .filter(|entry| self.with_ignored || entry.git != GitState::Ignored)
                .collect(),
        )
    }

    fn entry(&self, folder: &str, entry: FolderEntry) -> ProjectEntry {
        let path = if folder.is_empty() {
            entry.name.clone()
        } else {
            format!("{folder}/{}", entry.name)
        };
        let (kind, git) = match entry.kind {
            EntryKind::File => (ProjectEntryKind::File, self.status.state_of(&path)),
            // Git takes a link for a file, whatever it leads to.
            EntryKind::LinkedFolder => {
                (ProjectEntryKind::LinkedFolder, self.status.state_of(&path))
            }
            EntryKind::Folder => (
                ProjectEntryKind::Folder,
                self.status.state_of(&format!("{path}/")),
            ),
        };

        ProjectEntry {
            name: entry.name,
            path,
            kind,
            git,
        }
    }

    /// A folder with nothing but one folder in it becomes one entry with that one.
    fn with_chain(&self, mut entry: ProjectEntry) -> ProjectEntry {
        while entry.kind == ProjectEntryKind::Folder {
            let Some(inner) = self.entries(&entry.path) else {
                break;
            };
            let [only] = inner.as_slice() else {
                break;
            };
            if only.kind != ProjectEntryKind::Folder {
                break;
            }

            entry = ProjectEntry {
                name: format!("{}/{}", entry.name, only.name),
                ..only.clone()
            };
        }

        entry
    }

    /// Goes through all files in the order of the tree. Links to folders are not followed.
    fn walk(&self, visit: &mut dyn FnMut(&str, GitState) -> ControlFlow<()>) -> ControlFlow<()> {
        self.walk_folder("", visit)
    }

    fn walk_folder(
        &self,
        path: &str,
        visit: &mut dyn FnMut(&str, GitState) -> ControlFlow<()>,
    ) -> ControlFlow<()> {
        // A folder that cannot be read is passed over.
        for entry in self.entries(path).unwrap_or_default() {
            match entry.kind {
                ProjectEntryKind::Folder => self.walk_folder(&entry.path, visit)?,
                ProjectEntryKind::File => visit(&entry.path, entry.git)?,
                ProjectEntryKind::LinkedFolder => {}
            }
        }

        ControlFlow::Continue(())
    }
}

/// Folders before files, each by name. A link to a folder stands among the folders.
fn in_tree_order(one: &FolderEntry, other: &FolderEntry) -> Ordering {
    let is_file = |entry: &FolderEntry| entry.kind == EntryKind::File;

    is_file(one)
        .cmp(&is_file(other))
        .then_with(|| by_name(&one.name, &other.name))
}

/// By name without regard to case, and numbers by their value: `page 9` before `page 10`.
fn by_name(one: &str, other: &str) -> Ordering {
    let (low, other_low) = (marks::lower(one), marks::lower(other));
    let (mut rest, mut other_rest) = (low.as_str(), other_low.as_str());

    while !rest.is_empty() && !other_rest.is_empty() {
        let (piece, after) = piece(rest);
        let (other_piece, other_after) = self::piece(other_rest);
        let order = if starts_with_digit(piece) && starts_with_digit(other_piece) {
            let number = piece.trim_start_matches('0');
            let other_number = other_piece.trim_start_matches('0');
            (number.len(), number).cmp(&(other_number.len(), other_number))
        } else {
            piece.cmp(other_piece)
        };
        if order != Ordering::Equal {
            return order;
        }
        (rest, other_rest) = (after, other_after);
    }

    rest.len()
        .cmp(&other_rest.len())
        .then_with(|| one.cmp(other))
}

/// The digits or the other characters the text starts with, and what follows them.
fn piece(text: &str) -> (&str, &str) {
    let digits = starts_with_digit(text);
    let end = text
        .find(|character: char| character.is_ascii_digit() != digits)
        .unwrap_or(text.len());

    text.split_at(end)
}

fn starts_with_digit(text: &str) -> bool {
    text.starts_with(|character: char| character.is_ascii_digit())
}

#[cfg(test)]
mod tests;
