//! A sound file for playing it in Tower (spec 0051).

use std::path::Path;

use serde::Serialize;
use specta::Type;

use crate::file_system::FileSystem;
use crate::file_view::{base64, is_missing, whole_path};

/// The largest sound Tower plays, in bytes. Decoded it takes many times as much memory.
pub const AUDIO_LIMIT: u64 = 20 * 1024 * 1024;

/// The endings of the files Tower tries to play.
const ENDINGS: [&str; 8] = ["wav", "mp3", "ogg", "oga", "opus", "flac", "m4a", "aac"];

/// What there is to hear of a file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum AudioFile {
    /// The bytes of the file as base64.
    Sound { data: String },
    /// There is no such file (any more).
    Missing,
    /// The file is larger than Tower plays.
    TooLarge,
    /// The file is no sound by its name, or it cannot be read.
    NotAudio,
}

/// The sound at `path`. A relative path is taken from `base`.
pub fn audio_file(file_system: &dyn FileSystem, base: Option<&Path>, path: &str) -> AudioFile {
    let whole = whole_path(base, path);
    if !is_audio(&whole) {
        return AudioFile::NotAudio;
    }

    match file_system.read_bytes(&whole, AUDIO_LIMIT) {
        Ok(Some(bytes)) => AudioFile::Sound {
            data: base64(&bytes),
        },
        Ok(None) if is_missing(file_system, &whole.to_string_lossy()) => AudioFile::Missing,
        Ok(None) => AudioFile::TooLarge,
        Err(_) => AudioFile::NotAudio,
    }
}

/// Whether the file's name says it is a sound.
pub(crate) fn is_audio(path: &Path) -> bool {
    path.extension().is_some_and(|extension| {
        ENDINGS.contains(&extension.to_string_lossy().to_lowercase().as_str())
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::file_system::MemoryFileSystem;

    #[test]
    fn gives_the_bytes_of_a_sound_in_the_project() {
        let files = MemoryFileSystem::new();
        files.add_file("/work/tower/creak.WAV", "Man");

        let sound = audio_file(&files, Some(Path::new("/work/tower")), "creak.WAV");

        assert_eq!(
            sound,
            AudioFile::Sound {
                data: "TWFu".to_string()
            }
        );
    }

    #[test]
    fn says_that_a_sound_is_missing() {
        let sound = audio_file(&MemoryFileSystem::new(), None, "/work/creak.wav");

        assert_eq!(sound, AudioFile::Missing);
    }

    #[test]
    fn says_that_a_sound_is_too_large() {
        let files = MemoryFileSystem::new();
        let length = usize::try_from(AUDIO_LIMIT).unwrap() + 1;
        files.add_file("/work/creak.wav", &"a".repeat(length));

        let sound = audio_file(&files, None, "/work/creak.wav");

        assert_eq!(sound, AudioFile::TooLarge);
    }

    #[test]
    fn reads_no_file_that_is_no_sound_by_its_name() {
        let files = MemoryFileSystem::new();
        files.add_file("/home/me/.ssh/id_rsa", "secret");

        let sound = audio_file(&files, None, "/home/me/.ssh/id_rsa");

        assert_eq!(sound, AudioFile::NotAudio);
    }
}
