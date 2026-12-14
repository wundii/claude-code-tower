//! Projects: the folders the user works in with Claude Code (spec 0001, P1 to P5).

mod project_file;

use std::fmt;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::Serialize;
use specta::Type;

use crate::file_system::FileSystem;
use crate::git_branch;

/// A folder the user added to Tower.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    /// The folder. A project is identified by it: no folder is a project twice.
    pub path: String,
    /// The folder's name.
    pub name: String,
    /// The folder is gone. The project stays visible, but nothing can be started in it.
    pub folder_missing: bool,
    /// The Git branch that is checked out in the folder, if it is a repository.
    pub branch: Option<String>,
    /// How many Git stashes the folder's repository has.
    pub stashes: u32,
}

/// Why a project could not be added or removed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ProjectError {
    /// The path is not an existing folder.
    NotAFolder { path: String },
    /// Tower's own file with the projects could not be read or written.
    Storage { reason: String },
    /// The project still has sessions. They have to be closed first.
    HasSessions,
}

impl fmt::Display for ProjectError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ProjectError::NotAFolder { path } => write!(formatter, "`{path}` is not a folder"),
            ProjectError::HasSessions => write!(formatter, "the project still has sessions"),
            ProjectError::Storage { reason } => {
                write!(formatter, "the projects cannot be stored: {reason}")
            }
        }
    }
}

impl std::error::Error for ProjectError {}

/// The user's projects, in the order they were added or the user put them in. Every change is written to Tower's
/// file at once, so the projects are still there after a restart.
pub struct Projects {
    file_system: Arc<dyn FileSystem>,
    file: PathBuf,
    folders: Vec<PathBuf>,
}

impl Projects {
    /// Reads the projects from Tower's file. No file means no projects yet.
    ///
    /// # Errors
    ///
    /// Fails if the file exists but cannot be read.
    pub fn load(file_system: Arc<dyn FileSystem>, file: PathBuf) -> Result<Self, ProjectError> {
        let text = file_system.read_text(&file).map_err(storage_error)?;
        let folders = match text {
            Some(text) => project_file::parse(&text).map_err(storage_error)?,
            None => Vec::new(),
        };

        Ok(Self {
            file_system,
            file,
            folders,
        })
    }

    /// All projects. Whether a folder is missing is checked now, on every call.
    pub fn list(&self) -> Vec<Project> {
        self.folders
            .iter()
            .map(|folder| self.project(folder))
            .collect()
    }

    /// Makes the folder a project. If it already is one, nothing changes and that project is
    /// returned.
    ///
    /// # Errors
    ///
    /// Fails if the path is not an existing folder or the projects cannot be stored.
    pub fn add(&mut self, folder: &Path) -> Result<Project, ProjectError> {
        // One spelling per folder: without a slash at the end.
        let folder: PathBuf = folder.components().collect();
        let folder = folder.as_path();

        if !folder.is_absolute() || !self.file_system.is_folder(folder) {
            return Err(ProjectError::NotAFolder {
                path: display(folder),
            });
        }

        if self.folders.iter().any(|known| known == folder) {
            return Ok(self.project(folder));
        }

        self.folders.push(folder.to_path_buf());
        if let Err(error) = self.save() {
            self.folders.pop();
            return Err(error);
        }

        Ok(self.project(folder))
    }

    /// Takes the project out of Tower. The folder itself is not touched. Removing a folder
    /// that is no project changes nothing.
    ///
    /// # Errors
    ///
    /// Fails if the projects cannot be stored.
    pub fn remove(&mut self, folder: &Path) -> Result<(), ProjectError> {
        let Some(position) = self.folders.iter().position(|known| known == folder) else {
            return Ok(());
        };

        let removed = self.folders.remove(position);
        if let Err(error) = self.save() {
            self.folders.insert(position, removed);
            return Err(error);
        }

        Ok(())
    }

    /// Puts the project at `position` in the list (counted from 0, after it was taken out of
    /// its old place). A position beyond the end puts it last. Moving a folder that is no
    /// project changes nothing.
    ///
    /// # Errors
    ///
    /// Fails if the projects cannot be stored; the order is then as before.
    pub fn move_to(&mut self, folder: &Path, position: usize) -> Result<(), ProjectError> {
        let Some(from) = self.folders.iter().position(|known| known == folder) else {
            return Ok(());
        };
        let before = self.folders.clone();

        let moved = self.folders.remove(from);
        let position = position.min(self.folders.len());
        self.folders.insert(position, moved);
        if self.folders == before {
            return Ok(());
        }
        if let Err(error) = self.save() {
            self.folders = before;
            return Err(error);
        }

        Ok(())
    }

    fn project(&self, folder: &Path) -> Project {
        let name = folder
            .file_name()
            .map_or_else(|| display(folder), |name| display(name.as_ref()));

        Project {
            path: display(folder),
            name,
            folder_missing: !self.file_system.is_folder(folder),
            branch: git_branch::current_branch(self.file_system.as_ref(), folder),
            stashes: git_branch::stash_count(self.file_system.as_ref(), folder),
        }
    }

    fn save(&self) -> Result<(), ProjectError> {
        let text = project_file::render(&self.folders).map_err(storage_error)?;

        self.file_system
            .write_text(&self.file, &text)
            .map_err(storage_error)
    }
}

fn display(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

fn storage_error(error: impl fmt::Display) -> ProjectError {
    ProjectError::Storage {
        reason: error.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::file_system::MemoryFileSystem;

    const FILE: &str = "/config/tower/projects.toml";

    fn files_with_folders(folders: &[&str]) -> Arc<MemoryFileSystem> {
        let files = Arc::new(MemoryFileSystem::new());
        for folder in folders {
            files.add_folder(*folder);
        }
        files
    }

    fn load(files: &Arc<MemoryFileSystem>) -> Projects {
        Projects::load(files.clone(), PathBuf::from(FILE)).unwrap()
    }

    #[test]
    fn starts_without_projects_if_there_is_no_file() {
        let files = files_with_folders(&[]);

        assert_eq!(load(&files).list(), []);
    }

    #[test]
    fn a_project_is_named_after_its_folder() {
        let files = files_with_folders(&["/work/tower"]);
        let mut projects = load(&files);

        let project = projects.add(Path::new("/work/tower")).unwrap();

        assert_eq!(project.name, "tower");
        assert_eq!(project.path, "/work/tower");
        assert!(!project.folder_missing);
    }

    #[test]
    fn a_project_shows_the_branch_of_its_repository() {
        let files = files_with_folders(&["/work/tower", "/work/plain"]);
        files.add_file("/work/tower/.git/HEAD", "ref: refs/heads/main\n");
        let mut projects = load(&files);

        let with_git = projects.add(Path::new("/work/tower")).unwrap();
        let without_git = projects.add(Path::new("/work/plain")).unwrap();

        assert_eq!(with_git.branch.as_deref(), Some("main"));
        assert_eq!(without_git.branch, None);
    }

    #[test]
    fn projects_keep_the_order_they_were_added_in() {
        let files = files_with_folders(&["/work/b", "/work/a"]);
        let mut projects = load(&files);

        projects.add(Path::new("/work/b")).unwrap();
        projects.add(Path::new("/work/a")).unwrap();

        let names: Vec<String> = projects
            .list()
            .into_iter()
            .map(|project| project.name)
            .collect();
        assert_eq!(names, ["b", "a"]);
    }

    fn names(projects: &Projects) -> Vec<String> {
        projects
            .list()
            .into_iter()
            .map(|project| project.name)
            .collect()
    }

    #[test]
    fn a_project_moves_to_another_place_and_stays_there() {
        let files = files_with_folders(&["/work/a", "/work/b", "/work/c"]);
        let mut projects = load(&files);
        for folder in ["/work/a", "/work/b", "/work/c"] {
            projects.add(Path::new(folder)).unwrap();
        }

        projects.move_to(Path::new("/work/c"), 0).unwrap();
        assert_eq!(names(&projects), ["c", "a", "b"]);
        projects.move_to(Path::new("/work/c"), 9).unwrap();
        assert_eq!(names(&projects), ["a", "b", "c"]);
        projects.move_to(Path::new("/work/a"), 1).unwrap();
        assert_eq!(names(&projects), ["b", "a", "c"]);
        projects.move_to(Path::new("/work/gone"), 0).unwrap();
        assert_eq!(names(&projects), ["b", "a", "c"]);

        assert_eq!(names(&load(&files)), ["b", "a", "c"]);
    }

    #[test]
    fn the_same_folder_is_a_project_only_once() {
        let files = files_with_folders(&["/work/tower"]);
        let mut projects = load(&files);

        let first = projects.add(Path::new("/work/tower")).unwrap();
        let second = projects.add(Path::new("/work/tower/")).unwrap();

        assert_eq!(first, second);
        assert_eq!(projects.list().len(), 1);
    }

    #[test]
    fn rejects_a_path_that_is_not_a_folder() {
        let files = files_with_folders(&[]);
        let mut projects = load(&files);

        let error = projects.add(Path::new("/work/nothing")).unwrap_err();

        assert_eq!(
            error,
            ProjectError::NotAFolder {
                path: "/work/nothing".to_string()
            }
        );
        assert_eq!(projects.list(), []);
    }

    #[test]
    fn rejects_a_path_that_is_not_absolute() {
        let files = files_with_folders(&["tower"]);
        let mut projects = load(&files);

        assert!(projects.add(Path::new("tower")).is_err());
    }

    #[test]
    fn projects_are_still_there_after_a_restart() {
        let files = files_with_folders(&["/work/a", "/work/b"]);
        let mut projects = load(&files);
        projects.add(Path::new("/work/a")).unwrap();
        projects.add(Path::new("/work/b")).unwrap();

        let restarted = load(&files);

        assert_eq!(restarted.list(), projects.list());
    }

    #[test]
    fn a_removed_project_is_gone_also_after_a_restart() {
        let files = files_with_folders(&["/work/a", "/work/b"]);
        let mut projects = load(&files);
        projects.add(Path::new("/work/a")).unwrap();
        projects.add(Path::new("/work/b")).unwrap();

        projects.remove(Path::new("/work/a")).unwrap();

        let names: Vec<String> = load(&files)
            .list()
            .into_iter()
            .map(|project| project.name)
            .collect();
        assert_eq!(names, ["b"]);
    }

    #[test]
    fn removing_a_folder_that_is_no_project_changes_nothing() {
        let files = files_with_folders(&["/work/a"]);
        let mut projects = load(&files);
        projects.add(Path::new("/work/a")).unwrap();

        projects.remove(Path::new("/work/other")).unwrap();

        assert_eq!(projects.list().len(), 1);
    }

    #[test]
    fn a_project_whose_folder_is_gone_stays_and_is_marked() {
        let files = files_with_folders(&["/work/a"]);
        let mut projects = load(&files);
        projects.add(Path::new("/work/a")).unwrap();

        files.remove_folder(Path::new("/work/a"));

        let listed = projects.list();
        assert_eq!(listed.len(), 1);
        assert!(listed[0].folder_missing);
    }

    #[test]
    fn a_project_that_cannot_be_stored_is_not_added() {
        let files = files_with_folders(&["/work/a"]);
        let mut projects = load(&files);
        files.refuse_writes();

        let error = projects.add(Path::new("/work/a")).unwrap_err();

        assert!(matches!(error, ProjectError::Storage { .. }));
        assert_eq!(projects.list(), []);
    }

    #[test]
    fn a_project_whose_removal_cannot_be_stored_stays() {
        let files = files_with_folders(&["/work/a", "/work/b"]);
        let mut projects = load(&files);
        projects.add(Path::new("/work/a")).unwrap();
        projects.add(Path::new("/work/b")).unwrap();
        files.refuse_writes();

        assert!(projects.remove(Path::new("/work/a")).is_err());

        let names: Vec<String> = projects
            .list()
            .into_iter()
            .map(|project| project.name)
            .collect();
        assert_eq!(names, ["a", "b"]);
    }

    #[test]
    fn a_broken_file_is_an_error() {
        let files = files_with_folders(&[]);
        files.add_file(FILE, "projects = 3");

        let result = Projects::load(files, PathBuf::from(FILE));

        assert!(matches!(result, Err(ProjectError::Storage { .. })));
    }

    #[test]
    fn the_ui_gets_an_error_with_its_kind() {
        let error = ProjectError::NotAFolder {
            path: "/x".to_string(),
        };

        let json = serde_json::to_value(&error).unwrap();

        assert_eq!(json["kind"], "notAFolder");
        assert_eq!(json["path"], "/x");
    }
}
