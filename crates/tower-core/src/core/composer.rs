//! What the core does for the composer of the console: the user's templates, the mentions of
//! files dragged onto it, and the images that go along with a message and can be looked at
//! again.

use std::fs;
use std::path::{Path, PathBuf};

use super::Core;
use super::pdf::UNPACKED_FOLDER;
use crate::composer::{self, AttachmentError, Outgoing, SendError};
use crate::templates::{Template, TemplateError};

/// Where the images of messages lie as files, below the unpacked ones.
const IMAGES_FOLDER: &str = "images";

impl Core {
    /// The user's templates, in the order they were added.
    pub fn templates(&self) -> Vec<Template> {
        self.templates.list()
    }

    /// Keeps the text as a template under the name and returns all templates.
    ///
    /// # Errors
    ///
    /// Fails if the name or the text is blank, the name is too long or taken, or the
    /// templates cannot be written down.
    pub fn add_template(&self, name: &str, text: &str) -> Result<Vec<Template>, TemplateError> {
        self.templates.add(name, text)
    }

    /// Gives the template another name and returns all templates.
    ///
    /// # Errors
    ///
    /// Fails if there is no such template, the new name is blank, too long or taken, or the
    /// templates cannot be written down.
    pub fn rename_template(
        &self,
        name: &str,
        new_name: &str,
    ) -> Result<Vec<Template>, TemplateError> {
        self.templates.rename(name, new_name)
    }

    /// Removes the template and returns the ones that are left.
    ///
    /// # Errors
    ///
    /// Fails if there is no such template or the templates cannot be written down.
    pub fn remove_template(&self, name: &str) -> Result<Vec<Template>, TemplateError> {
        self.templates.remove(name)
    }

    /// The text that mentions the files in a message to a session of the project: `@path`
    /// each, relative to the project folder where the file lies in it.
    pub fn mention_files(&self, project: &Path, paths: &[String]) -> String {
        composer::mentions(project, paths)
    }

    /// Says whether an image of this kind and size can be added to a message that already
    /// has `already` images.
    ///
    /// # Errors
    ///
    /// Fails with the reason the image cannot go along.
    pub fn check_image(
        &self,
        media_type: &str,
        bytes: u32,
        already: u32,
    ) -> Result<(), AttachmentError> {
        composer::check_image(media_type, bytes, already)
    }

    /// Sends a message as the composer put it together: with images (then the text can be
    /// blank), or with a large pasted text that the conversation shows as a placeholder.
    ///
    /// # Errors
    ///
    /// Fails if an image cannot go along, or as [`Core::send_message`] does.
    pub fn send_composed_message(
        &self,
        session_id: &str,
        message: Outgoing,
    ) -> Result<(), SendError> {
        composer::check_images(&message.images).map_err(|error| SendError::Attachment { error })?;

        self.sessions
            .send_composed(session_id, message)
            .map_err(|error| SendError::Session { error })
    }

    /// Puts what the user made of a waiting message in its place.
    ///
    /// # Errors
    ///
    /// Fails if an image cannot go along, if there is no such session, or if the message
    /// would be blank.
    pub fn save_queued(&self, session_id: &str, message: Outgoing) -> Result<(), SendError> {
        composer::check_images(&message.images).map_err(|error| SendError::Attachment { error })?;

        self.sessions
            .save_queued(session_id, message)
            .map_err(|error| SendError::Session { error })
    }

    /// An image the user sent along with a message of the session, or one that waits to go,
    /// as a `data:` URL. `None` if the session has no image with this id.
    pub fn message_image(&self, session_id: &str, image_id: &str) -> Option<String> {
        self.sessions
            .message_image(session_id, image_id)
            .map(|image| image.data_url())
    }

    /// Writes an image of a message into a file, to look at it in the viewer, and gives its
    /// path. `None` if the session has no image with this id or it cannot be written.
    pub fn message_image_file(&self, session_id: &str, image_id: &str) -> Option<PathBuf> {
        let image = self.sessions.message_image(session_id, image_id)?;
        let folder = self.data_folder.join(UNPACKED_FOLDER).join(IMAGES_FOLDER);
        let file = folder.join(image.file_name());
        // The same picture has the same name: once written, it is there.
        if !file.is_file() {
            fs::create_dir_all(&folder).ok()?;
            fs::write(&file, image.bytes()?).ok()?;
        }

        Some(file)
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use super::*;
    use crate::composer::ImageAttachment;
    use crate::core::Outside;
    use crate::environment::Environment;
    use crate::file_system::{FileSystem, MemoryFileSystem};
    use crate::running_sessions::FixedRunningSessions;
    use crate::session::SessionError;
    use crate::session::testing::{FakeClaude, RecordedEvents};

    struct Home;

    impl Environment for Home {
        fn variable(&self, name: &str) -> Option<String> {
            (name == "HOME").then(|| "/home/me".to_string())
        }
    }

    fn start(files: &Arc<MemoryFileSystem>, claude: &Arc<FakeClaude>) -> Core {
        let outside = Outside {
            file_system: files.clone(),
            running_sessions: Arc::new(FixedRunningSessions::default()),
            claude: claude.clone(),
            git: Arc::new(crate::git_stash::FakeGit::new()),
            programs: Arc::new(crate::programs::RecordingPrograms::default()),
            terminals: Arc::new(crate::terminal::NoTerminals),
            session_events: Arc::new(RecordedEvents::default()),
            new_session_id: Arc::new(|| "id-1".to_string()),
            now: Arc::new(|| 0),
        };

        Core::start(&Home, outside, "1.0.0").unwrap()
    }

    fn image(media_type: &str) -> ImageAttachment {
        ImageAttachment {
            media_type: media_type.to_string(),
            data: "iVBORw0KGgo=".to_string(),
        }
    }

    #[test]
    fn templates_are_kept_in_towers_folder_across_restarts() {
        let files = Arc::new(MemoryFileSystem::new());
        let claude = Arc::new(FakeClaude::new());
        let before = start(&files, &claude);
        before
            .add_template("Review", "Sieh dir den Diff an.")
            .unwrap();
        before.add_template("Tests", "Schreib Tests dazu.").unwrap();
        before.rename_template("Tests", "Prüfen").unwrap();
        before.remove_template("Review").unwrap();

        let after = start(&files, &claude);

        assert_eq!(
            after.templates(),
            [Template {
                name: "Prüfen".to_string(),
                text: "Schreib Tests dazu.".to_string(),
            }]
        );
        assert!(
            files
                .read_text(Path::new("/home/me/.config/tower/templates.json"))
                .unwrap()
                .is_some()
        );
    }

    #[test]
    fn dragged_files_are_mentioned_relative_to_the_project() {
        let core = start(
            &Arc::new(MemoryFileSystem::new()),
            &Arc::new(FakeClaude::new()),
        );

        let text = core.mention_files(
            Path::new("/work/tower"),
            &[
                "/work/tower/Makefile".to_string(),
                "/tmp/a b.png".to_string(),
            ],
        );

        assert_eq!(text, "@Makefile @\"/tmp/a b.png\" ");
    }

    #[test]
    fn the_core_says_whether_an_image_can_go_along() {
        let core = start(
            &Arc::new(MemoryFileSystem::new()),
            &Arc::new(FakeClaude::new()),
        );

        assert_eq!(core.check_image("image/png", 1000, 0), Ok(()));
        assert_eq!(
            core.check_image("image/tiff", 1000, 0),
            Err(AttachmentError::NotAnImage)
        );
    }

    #[test]
    fn a_message_with_an_image_reaches_claude_code() {
        let claude = Arc::new(FakeClaude::new());
        let core = start(&Arc::new(MemoryFileSystem::new()), &claude);
        let session = core.start_fresh_session(Path::new("/work/tower"));

        core.send_composed_message(
            &session.id,
            Outgoing::with_images("", vec![image("image/png")]),
        )
        .unwrap();

        assert!(claude.sent()[0].contains(r#""type":"image""#));
    }

    #[test]
    fn a_pasted_text_reaches_claude_code_in_full_and_the_conversation_shows_its_placeholder() {
        let claude = Arc::new(FakeClaude::new());
        let core = start(&Arc::new(MemoryFileSystem::new()), &claude);
        let session = core.start_fresh_session(Path::new("/work/tower"));
        let pasted = crate::composer::PastedPart {
            number: 1,
            placeholder: "[Pasted #1]".to_string(),
            text: "one\ntwo".to_string(),
        };

        core.send_composed_message(
            &session.id,
            Outgoing {
                shown_text: Some("[Pasted #1]".to_string()),
                pastes: vec![pasted.clone()],
                ..Outgoing::text("one\ntwo")
            },
        )
        .unwrap();

        assert!(claude.sent()[0].contains(r#""content":"one\ntwo""#));
        // The conversation keeps the pasted text, to be looked at again.
        assert_eq!(
            core.conversation(&session.id).unwrap()[0],
            crate::conversation::Entry::User {
                text: "[Pasted #1]".to_string(),
                sent_seconds: Some(0),
                pastes: vec![pasted],
                images: Vec::new(),
            }
        );
    }

    /// A home whose folder for Tower is a real one, for what the core writes there itself.
    struct ConfigIn(PathBuf);

    impl Environment for ConfigIn {
        fn variable(&self, name: &str) -> Option<String> {
            match name {
                "HOME" => Some("/home/me".to_string()),
                "XDG_CONFIG_HOME" => Some(self.0.to_string_lossy().into_owned()),
                _ => None,
            }
        }
    }

    #[test]
    fn a_sent_image_comes_back_to_be_drawn_and_as_a_file_for_the_viewer() {
        let data = std::env::temp_dir().join(format!("tower-sent-image-{}", std::process::id()));
        let claude = Arc::new(FakeClaude::new());
        let outside = Outside {
            file_system: Arc::new(MemoryFileSystem::new()),
            running_sessions: Arc::new(FixedRunningSessions::default()),
            claude,
            git: Arc::new(crate::git_stash::FakeGit::new()),
            programs: Arc::new(crate::programs::RecordingPrograms::default()),
            terminals: Arc::new(crate::terminal::NoTerminals),
            session_events: Arc::new(RecordedEvents::default()),
            new_session_id: Arc::new(|| "id-1".to_string()),
            now: Arc::new(|| 0),
        };
        let core = Core::start(&ConfigIn(data.clone()), outside, "1.0.0").unwrap();
        let session = core.start_fresh_session(Path::new("/work/tower"));
        core.send_composed_message(
            &session.id,
            Outgoing::with_images("", vec![image("image/png")]),
        )
        .unwrap();
        let id = crate::composer::MessageImage::of(&image("image/png")).id;

        let drawn = core.message_image(&session.id, &id);
        let file = core.message_image_file(&session.id, &id);

        assert_eq!(
            drawn,
            Some("data:image/png;base64,iVBORw0KGgo=".to_string())
        );
        let file = file.unwrap();
        assert_eq!(file, data.join(format!("tower/unpacked/images/{id}.png")));
        assert_eq!(fs::read(&file).unwrap(), b"\x89PNG\r\n\x1a\n");
        assert_eq!(core.message_image_file(&session.id, "other"), None);
        fs::remove_dir_all(&data).unwrap();
    }

    #[test]
    fn an_image_that_cannot_go_along_stops_the_whole_message() {
        let claude = Arc::new(FakeClaude::new());
        let core = start(&Arc::new(MemoryFileSystem::new()), &claude);
        let session = core.start_fresh_session(Path::new("/work/tower"));

        let sent = core.send_composed_message(
            &session.id,
            Outgoing::with_images("Look", vec![image("text/plain")]),
        );

        assert_eq!(
            sent,
            Err(SendError::Attachment {
                error: AttachmentError::NotAnImage
            })
        );
        assert_eq!(claude.sent(), Vec::<String>::new());
    }

    #[test]
    fn what_the_session_refuses_is_passed_on() {
        let core = start(
            &Arc::new(MemoryFileSystem::new()),
            &Arc::new(FakeClaude::new()),
        );

        let sent = core.send_composed_message(
            "unknown",
            Outgoing::with_images("Look", vec![image("image/png")]),
        );

        assert_eq!(
            sent,
            Err(SendError::Session {
                error: SessionError::UnknownSession
            })
        );
    }
}
