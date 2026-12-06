//! The user's templates: texts with a name that they write to sessions again and again. The
//! composer puts one into the message on a click. They are kept in a file of Tower's folder.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::file_system::FileSystem;

/// The longest name a template can have, in characters.
const NAME_LENGTH: usize = 60;

/// A text the user kept under a name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct Template {
    pub name: String,
    pub text: String,
}

/// Why a template could not be kept, renamed or removed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum TemplateError {
    /// A template needs a name.
    BlankName,
    /// The name has more than `most` characters.
    NameTooLong { most: u32 },
    /// A template needs text.
    BlankText,
    /// Another template has this name already.
    NameTaken,
    /// There is no template with this name.
    Unknown,
    /// The file of the templates could not be written. Nothing has changed.
    Storage,
}

/// The templates while Tower runs. Every change is written to the file at once.
pub struct KeptTemplates {
    file_system: Arc<dyn FileSystem>,
    file: PathBuf,
    list: Mutex<Vec<Template>>,
}

impl KeptTemplates {
    /// Reads the templates from the file. A missing or broken file means there are none.
    pub fn load(file_system: Arc<dyn FileSystem>, file: &Path) -> Self {
        let list = file_system
            .read_text(file)
            .ok()
            .flatten()
            .and_then(|text| serde_json::from_str::<Vec<Template>>(&text).ok())
            .unwrap_or_default();

        Self {
            file_system,
            file: file.to_path_buf(),
            list: Mutex::new(list),
        }
    }

    /// All templates, in the order they were added.
    pub fn list(&self) -> Vec<Template> {
        self.lock().clone()
    }

    /// Keeps the text under the name and returns all templates.
    ///
    /// # Errors
    ///
    /// Fails if the name or the text is blank, the name is too long or taken, or the file
    /// cannot be written.
    pub fn add(&self, name: &str, text: &str) -> Result<Vec<Template>, TemplateError> {
        let mut list = self.lock();
        let name = sound_name(name)?;
        if text.trim().is_empty() {
            return Err(TemplateError::BlankText);
        }
        if position(&list, &name).is_some() {
            return Err(TemplateError::NameTaken);
        }

        let mut changed = list.clone();
        changed.push(Template {
            name,
            text: text.to_string(),
        });
        self.keep(&mut list, changed)
    }

    /// Gives the template another name and returns all templates.
    ///
    /// # Errors
    ///
    /// Fails if there is no such template, the new name is blank, too long or taken by
    /// another template, or the file cannot be written.
    pub fn rename(&self, name: &str, new_name: &str) -> Result<Vec<Template>, TemplateError> {
        let mut list = self.lock();
        let at = position(&list, name).ok_or(TemplateError::Unknown)?;
        let new_name = sound_name(new_name)?;
        if position(&list, &new_name).is_some_and(|other| other != at) {
            return Err(TemplateError::NameTaken);
        }

        let mut changed = list.clone();
        changed[at].name = new_name;
        self.keep(&mut list, changed)
    }

    /// Removes the template and returns the ones that are left.
    ///
    /// # Errors
    ///
    /// Fails if there is no such template or the file cannot be written.
    pub fn remove(&self, name: &str) -> Result<Vec<Template>, TemplateError> {
        let mut list = self.lock();
        let at = position(&list, name).ok_or(TemplateError::Unknown)?;

        let mut changed = list.clone();
        changed.remove(at);
        self.keep(&mut list, changed)
    }

    /// Writes the changed list to the file and only then takes it over, so the list never
    /// says something the file does not.
    fn keep(
        &self,
        list: &mut Vec<Template>,
        changed: Vec<Template>,
    ) -> Result<Vec<Template>, TemplateError> {
        let text = serde_json::to_string_pretty(&changed).map_err(|_| TemplateError::Storage)?;
        self.file_system
            .write_text(&self.file, &text)
            .map_err(|_| TemplateError::Storage)?;

        list.clone_from(&changed);
        Ok(changed)
    }

    fn lock(&self) -> MutexGuard<'_, Vec<Template>> {
        self.list.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// The name without blanks around it, if a template can have it.
fn sound_name(name: &str) -> Result<String, TemplateError> {
    let name = name.trim();
    if name.is_empty() {
        return Err(TemplateError::BlankName);
    }
    if name.chars().count() > NAME_LENGTH {
        return Err(TemplateError::NameTooLong {
            most: u32::try_from(NAME_LENGTH).unwrap_or(u32::MAX),
        });
    }

    Ok(name.to_string())
}

/// Where the template with this name stands. Upper and lower case make no difference.
fn position(list: &[Template], name: &str) -> Option<usize> {
    let wanted = name.trim().to_lowercase();

    list.iter()
        .position(|template| template.name.to_lowercase() == wanted)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::file_system::MemoryFileSystem;

    const FILE: &str = "/home/me/.config/tower/templates.json";

    fn kept(files: &Arc<MemoryFileSystem>) -> KeptTemplates {
        KeptTemplates::load(files.clone(), Path::new(FILE))
    }

    fn names(list: &[Template]) -> Vec<&str> {
        list.iter().map(|template| template.name.as_str()).collect()
    }

    #[test]
    fn there_are_no_templates_without_a_file() {
        let files = Arc::new(MemoryFileSystem::new());

        assert_eq!(kept(&files).list(), []);
    }

    #[test]
    fn a_broken_file_means_no_templates() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(FILE, "not json");

        assert_eq!(kept(&files).list(), []);
    }

    #[test]
    fn a_template_is_back_after_a_restart_with_its_text_as_written() {
        let files = Arc::new(MemoryFileSystem::new());
        kept(&files)
            .add("  Review ", "Sieh dir den Diff an.\n\nWas fehlt?")
            .unwrap();

        let after = kept(&files).list();

        assert_eq!(
            after,
            [Template {
                name: "Review".to_string(),
                text: "Sieh dir den Diff an.\n\nWas fehlt?".to_string(),
            }]
        );
    }

    #[test]
    fn templates_stay_in_the_order_they_were_added() {
        let files = Arc::new(MemoryFileSystem::new());
        let templates = kept(&files);
        templates.add("Zweitens", "b").unwrap();

        let list = templates.add("Erstens", "a").unwrap();

        assert_eq!(names(&list), ["Zweitens", "Erstens"]);
    }

    #[test]
    fn a_template_needs_a_name_and_a_text() {
        let files = Arc::new(MemoryFileSystem::new());
        let templates = kept(&files);

        assert_eq!(templates.add("  ", "text"), Err(TemplateError::BlankName));
        assert_eq!(templates.add("Name", " \n"), Err(TemplateError::BlankText));
        assert_eq!(templates.list(), []);
    }

    #[test]
    fn a_name_that_is_too_long_is_refused() {
        let files = Arc::new(MemoryFileSystem::new());
        let templates = kept(&files);

        assert_eq!(
            templates.add(&"ä".repeat(61), "text"),
            Err(TemplateError::NameTooLong { most: 60 })
        );
        assert!(templates.add(&"ä".repeat(60), "text").is_ok());
    }

    #[test]
    fn a_name_can_be_taken_only_once_whatever_its_case() {
        let files = Arc::new(MemoryFileSystem::new());
        let templates = kept(&files);
        templates.add("Review", "a").unwrap();

        assert_eq!(templates.add("review", "b"), Err(TemplateError::NameTaken));
        assert_eq!(templates.list().len(), 1);
    }

    #[test]
    fn a_template_can_be_renamed_and_keeps_its_place_and_text() {
        let files = Arc::new(MemoryFileSystem::new());
        let templates = kept(&files);
        templates.add("Review", "a").unwrap();
        templates.add("Tests", "b").unwrap();

        let list = templates.rename("Review", " Durchsicht ").unwrap();

        assert_eq!(names(&list), ["Durchsicht", "Tests"]);
        assert_eq!(list[0].text, "a");
        assert_eq!(names(&kept(&files).list()), ["Durchsicht", "Tests"]);
    }

    #[test]
    fn renaming_can_change_only_the_case_but_not_take_the_name_of_another() {
        let files = Arc::new(MemoryFileSystem::new());
        let templates = kept(&files);
        templates.add("Review", "a").unwrap();
        templates.add("Tests", "b").unwrap();

        assert_eq!(
            templates.rename("Review", "tests"),
            Err(TemplateError::NameTaken)
        );
        assert_eq!(
            templates.rename("Review", ""),
            Err(TemplateError::BlankName)
        );
        assert_eq!(
            templates.rename("Gibt es nicht", "Neu"),
            Err(TemplateError::Unknown)
        );
        assert_eq!(
            names(&templates.rename("Review", "REVIEW").unwrap()),
            ["REVIEW", "Tests"]
        );
    }

    #[test]
    fn a_removed_template_is_gone_after_a_restart() {
        let files = Arc::new(MemoryFileSystem::new());
        let templates = kept(&files);
        templates.add("Review", "a").unwrap();
        templates.add("Tests", "b").unwrap();

        let list = templates.remove("Review").unwrap();

        assert_eq!(names(&list), ["Tests"]);
        assert_eq!(names(&kept(&files).list()), ["Tests"]);
        assert_eq!(templates.remove("Review"), Err(TemplateError::Unknown));
    }

    #[test]
    fn nothing_changes_if_the_file_cannot_be_written() {
        let files = Arc::new(MemoryFileSystem::new());
        let templates = kept(&files);
        templates.add("Review", "a").unwrap();
        files.refuse_writes();

        assert_eq!(templates.add("Tests", "b"), Err(TemplateError::Storage));
        assert_eq!(templates.remove("Review"), Err(TemplateError::Storage));
        assert_eq!(names(&templates.list()), ["Review"]);
    }
}
