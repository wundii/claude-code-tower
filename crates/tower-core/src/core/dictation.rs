//! Dictation through the core's front door (spec 0022).

use std::time::Duration;

use super::Core;
use crate::dictation::{
    Dictated, Dictation, DictationError, DictationOutside, DictationSetup, ModelError, NotStored,
    Release, SpeechModel,
};
use crate::i18n::Locale;

/// What the user set for dictation.
const DICTATION_FILE: &str = "dictation.json";

impl Core {
    /// Gives the core a microphone and the engines that recognize speech.
    #[must_use]
    pub fn with_dictation(mut self, outside: DictationOutside) -> Self {
        let settings_file = self.data_folder.join(DICTATION_FILE);
        self.dictation = Some(Dictation::new(outside, &settings_file, self.locale));
        self
    }

    /// Opens the microphone.
    ///
    /// # Errors
    ///
    /// Fails if a recording or a recognition is under way or nothing can be recorded.
    pub fn start_dictation(&self) -> Result<(), DictationError> {
        self.dictation()?.start()
    }

    /// Closes the microphone and gives what was said. `held` is how long the user held the
    /// key. Takes as long as the recognition does.
    ///
    /// # Errors
    ///
    /// Fails if there is no recording, the microphone gave no sound, or nothing could
    /// recognize the speech.
    pub fn stop_dictation(&self, held: Duration) -> Result<Dictated, DictationError> {
        self.dictation()?.stop(held)
    }

    /// Gives up the recording or the recognition that is under way, if there is one.
    pub fn cancel_dictation(&self) {
        if let Some(dictation) = &self.dictation {
            dictation.cancel();
        }
    }

    /// What dictation has and what it lacks.
    ///
    /// # Errors
    ///
    /// Fails if this Tower has no dictation at all.
    pub fn dictation_setup(&self) -> Result<DictationSetup, DictationError> {
        Ok(self.dictation()?.setup())
    }

    /// Loads a speech model from the net and recognizes with it from then on. Takes minutes.
    ///
    /// # Errors
    ///
    /// Fails if it is being loaded already, if the user cancels, or if it does not arrive
    /// whole.
    pub fn load_speech_model(&self, model: SpeechModel) -> Result<(), ModelError> {
        match &self.dictation {
            Some(dictation) => dictation.load_model(model),
            None => Err(ModelError::NoLoader),
        }
    }

    /// Stops loading the speech model, if it is under way.
    pub fn cancel_speech_model(&self) {
        if let Some(dictation) = &self.dictation {
            dictation.cancel_model();
        }
    }

    /// Recognizes with this speech model from now on.
    ///
    /// # Errors
    ///
    /// Fails if the choice cannot be written down.
    pub fn choose_speech_model(&self, model: SpeechModel) -> Result<(), NotStored> {
        match &self.dictation {
            Some(dictation) => dictation.choose_model(model),
            None => Err(NotStored),
        }
    }

    /// Removes a speech model.
    ///
    /// # Errors
    ///
    /// Fails if its file cannot be removed.
    pub fn remove_speech_model(&self, model: SpeechModel) -> Result<(), ModelError> {
        match &self.dictation {
            Some(dictation) => dictation.remove_model(model),
            None => Ok(()),
        }
    }

    /// Sets how long after the last dictation the model leaves the memory.
    ///
    /// # Errors
    ///
    /// Fails if the setting cannot be written down.
    pub fn set_dictation_release(&self, release: Release) -> Result<(), NotStored> {
        match &self.dictation {
            Some(dictation) => dictation.set_release(release),
            None => Err(NotStored),
        }
    }

    /// Sets the language the user speaks.
    ///
    /// # Errors
    ///
    /// Fails if the setting cannot be written down.
    pub fn set_dictation_language(&self, language: Locale) -> Result<(), NotStored> {
        match &self.dictation {
            Some(dictation) => dictation.set_language(language),
            None => Err(NotStored),
        }
    }

    fn dictation(&self) -> Result<&Dictation, DictationError> {
        self.dictation.as_ref().ok_or(DictationError::NoRecorder)
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use super::*;
    use crate::core::Outside;
    use crate::environment::Environment;
    use crate::file_system::MemoryFileSystem;
    use crate::running_sessions::FixedRunningSessions;
    use crate::session::testing::{FakeClaude, RecordedEvents};

    struct Home;

    impl Environment for Home {
        fn variable(&self, name: &str) -> Option<String> {
            (name == "HOME").then(|| "/home/me".to_string())
        }
    }

    #[test]
    fn without_a_microphone_dictation_says_so() {
        let outside = Outside {
            file_system: Arc::new(MemoryFileSystem::new()),
            running_sessions: Arc::new(FixedRunningSessions::default()),
            claude: Arc::new(FakeClaude::new()),
            git: Arc::new(crate::git_stash::FakeGit::new()),
            programs: Arc::new(crate::programs::RecordingPrograms::default()),
            terminals: Arc::new(crate::terminal::NoTerminals),
            session_events: Arc::new(RecordedEvents::default()),
            new_session_id: Arc::new(|| "new-id".to_string()),
            now: Arc::new(|| 0),
        };
        let core = Core::start(&Home, outside, "1.0.0").unwrap();

        assert_eq!(core.start_dictation(), Err(DictationError::NoRecorder));
        assert_eq!(core.dictation_setup(), Err(DictationError::NoRecorder));
        core.cancel_dictation();
    }
}
