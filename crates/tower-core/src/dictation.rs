//! Dictation (spec 0022): the user holds a key and speaks, Tower turns it into text. The
//! recording stays in memory and on this computer (ADR 0017).

mod engine;
mod made_up;
mod model;
mod recorder;
mod sound;
mod speech_server;
#[cfg(target_os = "linux")]
#[path = "dictation/system_linux.rs"]
mod system;

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread::JoinHandle;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::environment::Environment;
use crate::file_system::FileSystem;
use crate::i18n::{Locale, TextKey, Texts};
use crate::storage_location::data_folder;

pub use engine::{Device, EngineError, EngineKind, LoadedModel, SpeechEngine};
pub use model::{ModelError, ModelFiles, ModelStore, SpeechModel};
pub use recorder::{OnSamples, Recorder, Recording, SystemRecorder};
pub use speech_server::{NpuSpeech, WhisperSpeech};
pub use system::{AptPackages, Packages};

use sound::Content;

/// A shorter press is a slip of the finger (A5).
const SHORTEST_PRESS: Duration = Duration::from_millis(300);
/// The longest recording, in samples: five minutes (A6).
const MOST_SAMPLES: usize = 5 * 60 * sound::SAMPLE_RATE as usize;

/// The speech models for whisper.cpp in Tower's folder for large files.
const SPEECH_FOLDER: &str = "speech";

/// Where the speech models for whisper.cpp lie. `None` if the environment names no folder.
pub fn speech_folder(environment: &dyn Environment) -> Option<PathBuf> {
    Some(data_folder(environment)?.join(SPEECH_FOLDER))
}

/// What became of a recording.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Dictated {
    #[serde(rename_all = "camelCase")]
    Text {
        text: String,
        /// Said last, it sends the message. It is in the language that was recognized.
        send_word: String,
    },
    /// Nobody spoke, or nothing was understood.
    Nothing,
    /// The key was not held, only pressed.
    TooShort,
    /// The user gave it up meanwhile.
    Cancelled,
}

/// Why dictation does not work.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum DictationError {
    /// A recording or a recognition is still under way (A8).
    Busy,
    /// There is no recording to end.
    NotRecording,
    /// The system has no program to record with.
    NoRecorder,
    /// A program or the speech model is missing; [`DictationSetup`] says what (E1, E3).
    NotSetUp,
    /// The recorder did not start.
    RecorderFailed { reason: String },
    /// The microphone gives no sound, or there is none (F1).
    NoSignal,
    /// No engine recognized the speech (F2), with what kept each of them from it.
    NotRecognized { problems: Vec<EngineProblem> },
}

/// What kept one engine from recognizing speech.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct EngineProblem {
    pub engine: EngineKind,
    pub error: EngineError,
}

/// How long after the last dictation the model is freed (W5).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum Release {
    /// Not before Tower ends.
    #[default]
    Never,
    OneMinute,
    TenMinutes,
    OneHour,
}

impl Release {
    fn after(self) -> Option<Duration> {
        const MINUTE: u64 = 60;

        let seconds = match self {
            Self::Never => return None,
            Self::OneMinute => MINUTE,
            Self::TenMinutes => 10 * MINUTE,
            Self::OneHour => 60 * MINUTE,
        };
        Some(Duration::from_secs(seconds))
    }
}

/// A speech model as the dialog shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ModelChoice {
    pub model: SpeechModel,
    pub name: String,
    pub megabytes: u32,
    /// It has been loaded from the net.
    pub there: bool,
    /// The one that recognizes.
    pub chosen: bool,
}

/// What dictation has and what it lacks, for the dialog that sets it up.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DictationSetup {
    /// The command that installs the missing programs. `None` if none is missing or the
    /// system offers none of them.
    pub install: Option<String>,
    /// The missing programs the system has no package for (E6).
    pub not_offered: Vec<String>,
    /// All speech models, also those that are not loaded.
    pub models: Vec<ModelChoice>,
    /// What the last model in memory computed on. `None` before the first dictation.
    pub device: Option<Device>,
    /// The computer has an NPU that Tower cannot use yet (W3).
    pub npu_unused: bool,
    pub release: Release,
    /// The language the user speaks.
    pub language: Locale,
    /// The word that sends the message when said last, in that language.
    pub send_word: String,
}

/// What the user set for dictation, as it lies in its file.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize)]
#[serde(default)]
struct Settings {
    model: SpeechModel,
    release: Release,
    /// The language the user speaks. `None` for the one of Tower.
    language: Option<Locale>,
}

/// The settings could not be written. Nothing has changed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub struct NotStored;

/// Is told how a recording goes, from a thread of its own.
pub trait DictationEvents: Send + Sync {
    /// The microphone gives sound now (S1).
    fn listening(&self);
    /// How loud it is, from 0 to 1.
    fn level(&self, level: f64);
    /// The recording is as long as it can get (A6). What comes after is not kept.
    fn full(&self);
    /// How far the speech model is loaded, in percent. At 100 it is being checked.
    fn model_progress(&self, percent: u32);
}

/// Does something later.
pub trait Timer: Send + Sync {
    /// Runs the task after the time, unless what this returns is dropped before.
    fn after(&self, time: Duration, task: Box<dyn FnOnce() + Send>) -> Box<dyn Send>;
}

/// Waits in a thread.
#[derive(Debug, Clone, Copy, Default)]
pub struct ThreadTimer;

impl Timer for ThreadTimer {
    fn after(&self, time: Duration, task: Box<dyn FnOnce() + Send>) -> Box<dyn Send> {
        let (pending, dropped) = std::sync::mpsc::channel::<()>();
        // Without a thread the task never runs; the model then stays in memory, as it does
        // without a time set.
        let _ = std::thread::Builder::new()
            .name("timer".to_string())
            .spawn(move || {
                let waited = dropped.recv_timeout(time);
                if waited == Err(std::sync::mpsc::RecvTimeoutError::Timeout) {
                    task();
                }
            });
        Box::new(pending)
    }
}

/// What dictation reaches for outside of Tower.
pub struct DictationOutside {
    pub recorder: Arc<dyn Recorder>,
    /// The ways to recognize speech, the preferred one first (W1).
    pub engines: Vec<Arc<dyn SpeechEngine>>,
    pub model: Arc<dyn ModelStore>,
    pub packages: Arc<dyn Packages>,
    pub events: Arc<dyn DictationEvents>,
    pub timer: Arc<dyn Timer>,
    pub file_system: Arc<dyn FileSystem>,
}

/// Dictation while Tower runs: one recording or recognition at a time.
pub struct Dictation {
    recorder: Arc<dyn Recorder>,
    model: Arc<dyn ModelStore>,
    packages: Arc<dyn Packages>,
    events: Arc<dyn DictationEvents>,
    timer: Arc<dyn Timer>,
    file_system: Arc<dyn FileSystem>,
    settings_file: PathBuf,
    settings: Mutex<Settings>,
    /// The language of Tower.
    language: Locale,
    phase: Mutex<Phase>,
    speech: Arc<Speech>,
    /// The coming release of the model. Dropping it calls it off.
    release: Mutex<Option<Box<dyn Send>>>,
}

enum Phase {
    Ready,
    Recording {
        recording: Box<dyn Recording>,
        samples: Arc<Mutex<Vec<i16>>>,
    },
    /// The mark tells this recognition from one that was cancelled before.
    Recognizing(Arc<()>),
}

impl Dictation {
    /// Reads the settings from the file. A missing or broken file means nothing is set.
    pub fn new(outside: DictationOutside, settings_file: &Path, language: Locale) -> Self {
        let DictationOutside {
            recorder,
            engines,
            model,
            packages,
            events,
            timer,
            file_system,
        } = outside;
        let settings: Settings = file_system
            .read_text(settings_file)
            .ok()
            .flatten()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();

        Self {
            recorder,
            model,
            packages,
            events,
            timer,
            file_system,
            settings_file: settings_file.to_path_buf(),
            settings: Mutex::new(settings),
            language,
            phase: Mutex::new(Phase::Ready),
            speech: Arc::new(Speech {
                engines,
                model: Mutex::new(settings.model),
                loaded: Mutex::new(None),
                loading: Mutex::new(None),
                device: Mutex::new(None),
            }),
            release: Mutex::new(None),
        }
    }

    /// Opens the microphone. The model is loaded meanwhile, so it is there when the user
    /// has spoken.
    ///
    /// # Errors
    ///
    /// Fails if a recording or a recognition is under way, if something is missing, or if the
    /// recorder does not start.
    pub fn start(&self) -> Result<(), DictationError> {
        let mut phase = lock(&self.phase);
        if !matches!(*phase, Phase::Ready) {
            return Err(DictationError::Busy);
        }
        // Told before the user speaks, not after.
        if !self.recorder.is_installed() || !self.speech.is_usable() {
            return Err(DictationError::NotSetUp);
        }

        let samples = Arc::new(Mutex::new(Vec::new()));
        let recording = self
            .recorder
            .start(keep_samples(samples.clone(), self.events.clone()))
            .map_err(|error| match error.kind() {
                std::io::ErrorKind::NotFound => DictationError::NoRecorder,
                _ => DictationError::RecorderFailed {
                    reason: error.to_string(),
                },
            })?;
        *phase = Phase::Recording { recording, samples };
        drop(phase);

        // The model is in use again.
        *lock(&self.release) = None;
        Speech::load_ahead(&self.speech);
        Ok(())
    }

    /// Closes the microphone and gives what was said. `held` is how long the user held the
    /// key. Takes as long as the recognition does.
    ///
    /// # Errors
    ///
    /// Fails if there is no recording, the microphone gave no sound, or no engine
    /// recognized anything.
    pub fn stop(&self, held: Duration) -> Result<Dictated, DictationError> {
        let mark = Arc::new(());
        let (recording, samples) = {
            let mut phase = lock(&self.phase);
            match std::mem::replace(&mut *phase, Phase::Recognizing(mark.clone())) {
                Phase::Recording { recording, samples } => (recording, samples),
                other => {
                    *phase = other;
                    return Err(DictationError::NotRecording);
                }
            }
        };
        // Closed first: what the recorder still has comes in before this returns.
        drop(recording);

        let samples = std::mem::take(&mut *lock(&samples));
        let dictated = self.recognize(&samples, held);

        let cancelled = {
            let mut phase = lock(&self.phase);
            let same = matches!(&*phase, Phase::Recognizing(now) if Arc::ptr_eq(now, &mark));
            if same {
                *phase = Phase::Ready;
            }
            !same
        };
        if cancelled {
            return Ok(Dictated::Cancelled);
        }
        self.release_later();
        dictated
    }

    /// Gives up the recording or the recognition (A4). A recognition goes on until its
    /// engine is done, but its text is thrown away.
    pub fn cancel(&self) {
        let before = std::mem::replace(&mut *lock(&self.phase), Phase::Ready);

        if !matches!(before, Phase::Ready) {
            self.release_later();
        }
    }

    /// What dictation has and what it lacks.
    pub fn setup(&self) -> DictationSetup {
        let chosen = lock(&self.settings).model;
        let lacks = |kind, error: &EngineError| {
            self.speech
                .engines
                .iter()
                .any(|engine| engine.kind() == kind && engine.check(chosen).as_ref() == Err(error))
        };
        let speech_missing = lacks(EngineKind::Whisper, &EngineError::NotInstalled);
        let npu_unused = lacks(EngineKind::Npu, &EngineError::NotInstalled)
            || lacks(EngineKind::Npu, &EngineError::ModelMissing);

        let help = system::install_help(
            self.packages.as_ref(),
            !self.recorder.is_installed(),
            speech_missing,
        );

        DictationSetup {
            install: help.command,
            not_offered: help.not_offered,
            models: SpeechModel::ALL
                .into_iter()
                .map(|model| ModelChoice {
                    model,
                    name: model.name().to_string(),
                    megabytes: model.megabytes(),
                    there: self.model.is_there(model),
                    chosen: model == chosen,
                })
                .collect(),
            device: *lock(&self.speech.device),
            npu_unused,
            release: self.release(),
            language: self.language(),
            send_word: self.send_word(),
        }
    }

    /// Loads a speech model from the net and recognizes with it from then on. Takes minutes.
    ///
    /// # Errors
    ///
    /// Fails if a model is being loaded already, if the user cancels, or if it does not
    /// arrive whole.
    pub fn load_model(&self, model: SpeechModel) -> Result<(), ModelError> {
        self.model
            .load(model, &|percent| self.events.model_progress(percent))?;
        // If that cannot be written down, the model is still there to be chosen.
        let _ = self.choose_model(model);
        Ok(())
    }

    /// Recognizes with this model from now on.
    ///
    /// # Errors
    ///
    /// Fails if the choice cannot be written down.
    pub fn choose_model(&self, model: SpeechModel) -> Result<(), NotStored> {
        let before = lock(&self.settings).model;
        if model == before {
            return Ok(());
        }

        self.store(|settings| settings.model = model)?;
        *lock(&self.speech.model) = model;
        self.speech.free();
        Ok(())
    }

    /// Stops loading the speech model, if it is under way.
    pub fn cancel_model(&self) {
        self.model.cancel();
    }

    /// Removes a speech model, from memory too. If it was the chosen one, another that is
    /// there takes its place.
    ///
    /// # Errors
    ///
    /// Fails if its file cannot be removed.
    pub fn remove_model(&self, model: SpeechModel) -> Result<(), ModelError> {
        let chosen = lock(&self.settings).model == model;
        if chosen {
            self.speech.free();
        }
        self.model.remove(model)?;

        let other = SpeechModel::ALL
            .into_iter()
            .find(|other| self.model.is_there(*other));
        if let Some(other) = other
            && chosen
        {
            // If that cannot be written down, the user chooses in the dialog.
            let _ = self.choose_model(other);
        }
        Ok(())
    }

    /// How long after the last dictation the model is freed.
    pub fn release(&self) -> Release {
        lock(&self.settings).release
    }

    /// Sets how long after the last dictation the model is freed, from now on.
    ///
    /// # Errors
    ///
    /// Fails if the setting cannot be written down.
    pub fn set_release(&self, release: Release) -> Result<(), NotStored> {
        self.store(|settings| settings.release = release)?;

        if matches!(*lock(&self.phase), Phase::Ready) {
            self.release_later();
        }
        Ok(())
    }

    /// The language the user speaks: the one set, else the one of Tower.
    pub fn language(&self) -> Locale {
        lock(&self.settings).language.unwrap_or(self.language)
    }

    /// Sets the language the user speaks, from the next recognition on.
    ///
    /// # Errors
    ///
    /// Fails if the setting cannot be written down.
    pub fn set_language(&self, language: Locale) -> Result<(), NotStored> {
        self.store(|settings| settings.language = Some(language))
    }

    /// The word that sends the message. The texts of Tower may be in another language.
    fn send_word(&self) -> String {
        Texts::embedded(self.language())
            .map_or_default(|texts| texts.text(TextKey::DictationSendWord).to_string())
    }

    /// Changes the settings, in their file first.
    fn store(&self, change: impl FnOnce(&mut Settings)) -> Result<(), NotStored> {
        let mut settings = lock(&self.settings);
        let mut changed = *settings;
        change(&mut changed);

        let text = serde_json::to_string_pretty(&changed).map_err(|_| NotStored)?;
        self.file_system
            .write_text(&self.settings_file, &text)
            .map_err(|_| NotStored)?;
        *settings = changed;
        Ok(())
    }

    /// Closes the microphone and frees the model. For the end of Tower.
    pub fn end(&self) {
        self.model.cancel();
        self.speech.end();
        self.cancel();
        *lock(&self.release) = None;
    }

    fn recognize(&self, samples: &[i16], held: Duration) -> Result<Dictated, DictationError> {
        if held < SHORTEST_PRESS {
            return Ok(Dictated::TooShort);
        }
        match sound::content(samples) {
            Content::NoSignal => return Err(DictationError::NoSignal),
            Content::Silence => return Ok(Dictated::Nothing),
            Content::Speech => {}
        }

        let text = self
            .speech
            .recognize(&sound::wav(samples), self.language())
            .map_err(|problems| DictationError::NotRecognized { problems })?;
        // Noise without speech can still pass as speech; the model then makes up thanks.
        if text.is_empty() || made_up::is_made_up(&text) {
            return Ok(Dictated::Nothing);
        }
        Ok(Dictated::Text {
            text,
            send_word: self.send_word(),
        })
    }

    /// Starts the time after which the model is freed anew, if the user wants it freed.
    fn release_later(&self) {
        let pending = self.release().after().map(|time| {
            let speech = self.speech.clone();
            self.timer.after(time, Box::new(move || speech.free()))
        });
        *lock(&self.release) = pending;
    }
}

/// Takes in what the microphone hears and tells how it goes.
fn keep_samples(samples: Arc<Mutex<Vec<i16>>>, events: Arc<dyn DictationEvents>) -> OnSamples {
    let mut listening = false;
    let mut full = false;

    Box::new(move |heard| {
        // Until a headset has woken up it gives only zeros.
        if !listening && heard.iter().any(|sample| *sample != 0) {
            listening = true;
            events.listening();
        }
        if listening {
            events.level(sound::level(heard));
        }

        let mut samples = lock(&samples);
        let room = MOST_SAMPLES - samples.len();
        samples.extend_from_slice(&heard[..heard.len().min(room)]);
        let reached = samples.len() == MOST_SAMPLES;
        drop(samples);

        if reached && !full {
            full = true;
            events.full();
        }
    })
}

/// The engines and the one model that is in memory.
struct Speech {
    engines: Vec<Arc<dyn SpeechEngine>>,
    /// What whisper.cpp is to load
    model: Mutex<SpeechModel>,
    loaded: Mutex<Option<Loaded>>,
    /// Loads the model while the user speaks
    loading: Mutex<Option<JoinHandle<()>>>,
    /// What the last loaded model computes on
    device: Mutex<Option<Device>>,
}

struct Loaded {
    /// The place of its engine among the engines
    engine: usize,
    model: Box<dyn LoadedModel>,
}

impl Speech {
    fn is_usable(&self) -> bool {
        let model = *lock(&self.model);
        self.engines
            .iter()
            .any(|engine| engine.check(model).is_ok())
    }

    fn load_with(&self, engine: &dyn SpeechEngine) -> Result<Box<dyn LoadedModel>, EngineError> {
        let chosen = *lock(&self.model);
        let model = engine.load(chosen)?;
        *lock(&self.device) = Some(model.device());
        Ok(model)
    }

    /// Loads the model in a thread of its own. Without the thread it is loaded once the
    /// user has spoken.
    fn load_ahead(speech: &Arc<Self>) {
        let in_thread = speech.clone();
        let thread = std::thread::Builder::new()
            .name("speech-model".to_string())
            .spawn(move || in_thread.load());

        *lock(&speech.loading) = thread.ok();
    }

    /// Loads the model of the first engine that can, if none is loaded.
    fn load(&self) {
        let mut loaded = lock(&self.loaded);
        if loaded.is_some() {
            return;
        }

        *loaded = self.engines.iter().enumerate().find_map(|(engine, way)| {
            self.load_with(way.as_ref())
                .ok()
                .map(|model| Loaded { engine, model })
        });
    }

    /// Recognizes with the loaded model. If that fails, the engines are asked in their
    /// order, so the user need not speak again (W2).
    fn recognize(&self, wav: &[u8], language: Locale) -> Result<String, Vec<EngineProblem>> {
        let loading = lock(&self.loading).take();
        if let Some(loading) = loading {
            // If it failed, the engines are asked anew below.
            let _ = loading.join();
        }
        let mut loaded = lock(&self.loaded);

        // A model that is loaded for long may have lost its process. Then its engine gets
        // another chance below.
        if let Some(Loaded { model, .. }) = loaded.as_mut()
            && let Ok(text) = model.recognize(wav, language)
        {
            return Ok(text);
        }
        let first = loaded.take().map_or(0, |failed| failed.engine);

        let mut problems = Vec::new();
        for (engine, way) in self.engines.iter().enumerate().skip(first) {
            let recognized = self.load_with(way.as_ref()).and_then(|mut model| {
                let text = model.recognize(wav, language)?;
                Ok((text, model))
            });
            match recognized {
                Ok((text, model)) => {
                    *loaded = Some(Loaded { engine, model });
                    return Ok(text);
                }
                Err(error) => problems.push(EngineProblem {
                    engine: way.kind(),
                    error,
                }),
            }
        }
        Err(problems)
    }

    fn free(&self) {
        *lock(&self.loaded) = None;
    }

    fn end(&self) {
        // Not through the loaded model: it is locked as long as an engine works.
        for engine in &self.engines {
            engine.end();
        }
    }
}

fn lock<T>(value: &Mutex<T>) -> MutexGuard<'_, T> {
    value.lock().unwrap_or_else(PoisonError::into_inner)
}

#[cfg(test)]
mod tests;
