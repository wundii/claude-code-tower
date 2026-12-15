//! What turns speech into text, behind traits (ADR 0017): the way over the NPU and the way
//! over the graphics unit are two implementations of the same thing.

use std::io;

use serde::Serialize;
use specta::Type;

use super::model::SpeechModel;
use crate::i18n::Locale;

/// One way to recognize speech.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum EngineKind {
    /// `FastFlowLM` on the NPU of an AMD Ryzen AI
    Npu,
    /// whisper.cpp on the graphics unit or the CPU
    Whisper,
}

/// What a model computes on.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum Device {
    Npu,
    Graphics,
    Cpu,
}

/// Why a way to recognize speech is not usable.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum EngineError {
    /// The computer does not have what the engine runs on.
    NoDevice,
    /// The program is not installed.
    NotInstalled,
    /// The program is there, its speech model is not.
    ModelMissing,
    /// It did not start, or it did not answer.
    Failed { reason: String },
}

impl From<io::Error> for EngineError {
    fn from(error: io::Error) -> Self {
        if error.kind() == io::ErrorKind::NotFound {
            return Self::NotInstalled;
        }
        Self::Failed {
            reason: error.to_string(),
        }
    }
}

/// Recognizes speech once its model is loaded.
pub trait SpeechEngine: Send + Sync {
    fn kind(&self) -> EngineKind;

    /// Whether the engine has all it needs. Starts nothing. `model` is the user's choice for
    /// whisper.cpp; an engine with a model of its own does not look at it.
    ///
    /// # Errors
    ///
    /// Fails if the device, the program or its model is missing.
    fn check(&self, model: SpeechModel) -> Result<(), EngineError>;

    /// Loads the model. That takes from half a second to a few seconds.
    ///
    /// # Errors
    ///
    /// Fails if the program or its model is missing or if it does not start.
    fn load(&self, model: SpeechModel) -> Result<Box<dyn LoadedModel>, EngineError>;

    /// Ends what runs for this engine at once, even while it loads or recognizes. After
    /// that it loads nothing any more. For the end of Tower.
    fn end(&self);
}

/// A model in memory. Dropping it frees the memory.
pub trait LoadedModel: Send {
    /// What it computes on.
    fn device(&self) -> Device;

    /// The text of a WAV file in the language.
    ///
    /// # Errors
    ///
    /// Fails if the engine does not answer, e.g. because its process is gone.
    fn recognize(&mut self, wav: &[u8], language: Locale) -> Result<String, EngineError>;
}
