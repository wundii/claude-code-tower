use std::collections::VecDeque;
use std::io;
use std::sync::atomic::{AtomicBool, Ordering};

use super::*;
use crate::file_system::MemoryFileSystem;

const SETTINGS: &str = "/config/dictation.json";
const LONG: Duration = Duration::from_secs(2);

/// Half a second of speech, as loud as the user's quiet recordings.
fn speech() -> Vec<i16> {
    [600, -600].into_iter().cycle().take(8_000).collect()
}

/// A microphone that hears what the test lets it hear.
#[derive(Default)]
struct FakeRecorder {
    microphone: Arc<Mutex<Option<OnSamples>>>,
    refuses: Mutex<Option<io::ErrorKind>>,
    missing: AtomicBool,
}

struct FakeRecording(Arc<Mutex<Option<OnSamples>>>);

impl Recording for FakeRecording {}

impl Drop for FakeRecording {
    fn drop(&mut self) {
        *lock(&self.0) = None;
    }
}

impl Recorder for FakeRecorder {
    fn is_installed(&self) -> bool {
        !self.missing.load(Ordering::SeqCst)
    }

    fn start(&self, on_samples: OnSamples) -> io::Result<Box<dyn Recording>> {
        if let Some(kind) = *lock(&self.refuses) {
            return Err(kind.into());
        }
        *lock(&self.microphone) = Some(on_samples);
        Ok(Box::new(FakeRecording(self.microphone.clone())))
    }
}

impl FakeRecorder {
    fn hear(&self, samples: &[i16]) {
        let mut microphone = lock(&self.microphone);
        microphone.as_mut().expect("the microphone is closed")(samples);
    }

    fn is_open(&self) -> bool {
        lock(&self.microphone).is_some()
    }
}

type Meanwhile = Arc<Mutex<Option<Box<dyn FnOnce() + Send>>>>;

/// An engine that gives the answers in their order. Without one left it fails.
struct FakeEngine {
    kind: EngineKind,
    missing: AtomicBool,
    answers: Arc<Mutex<VecDeque<Result<String, EngineError>>>>,
    in_memory: Arc<AtomicBool>,
    ended: AtomicBool,
    /// The model it was asked for last
    loaded: Mutex<Option<SpeechModel>>,
    /// The languages it recognized, in their order
    languages: Arc<Mutex<Vec<Locale>>>,
    /// Runs while a recognition is under way
    meanwhile: Meanwhile,
}

impl FakeEngine {
    fn new(kind: EngineKind, answers: &[Result<&str, &str>]) -> Arc<Self> {
        let answers = answers
            .iter()
            .map(|answer| match answer {
                Ok(text) => Ok((*text).to_string()),
                Err(reason) => Err(broken(reason)),
            })
            .collect();

        Arc::new(Self {
            kind,
            missing: AtomicBool::new(false),
            answers: Arc::new(Mutex::new(answers)),
            in_memory: Arc::default(),
            ended: AtomicBool::new(false),
            loaded: Mutex::default(),
            languages: Arc::default(),
            meanwhile: Arc::default(),
        })
    }

    fn missing(kind: EngineKind) -> Arc<Self> {
        let engine = Self::new(kind, &[]);
        engine.missing.store(true, Ordering::SeqCst);
        engine
    }

    fn is_in_memory(&self) -> bool {
        self.in_memory.load(Ordering::SeqCst)
    }
}

fn broken(reason: &str) -> EngineError {
    EngineError::Failed {
        reason: reason.to_string(),
    }
}

impl SpeechEngine for FakeEngine {
    fn kind(&self) -> EngineKind {
        self.kind
    }

    fn check(&self, _model: SpeechModel) -> Result<(), EngineError> {
        if self.missing.load(Ordering::SeqCst) {
            return Err(EngineError::NotInstalled);
        }
        Ok(())
    }

    fn load(&self, model: SpeechModel) -> Result<Box<dyn LoadedModel>, EngineError> {
        if self.missing.load(Ordering::SeqCst) {
            return Err(EngineError::NotInstalled);
        }
        *lock(&self.loaded) = Some(model);
        self.in_memory.store(true, Ordering::SeqCst);
        Ok(Box::new(FakeModel {
            answers: self.answers.clone(),
            in_memory: self.in_memory.clone(),
            languages: self.languages.clone(),
            meanwhile: self.meanwhile.clone(),
        }))
    }

    fn end(&self) {
        self.ended.store(true, Ordering::SeqCst);
    }
}

struct FakeModel {
    answers: Arc<Mutex<VecDeque<Result<String, EngineError>>>>,
    in_memory: Arc<AtomicBool>,
    languages: Arc<Mutex<Vec<Locale>>>,
    meanwhile: Meanwhile,
}

impl LoadedModel for FakeModel {
    fn device(&self) -> Device {
        Device::Graphics
    }

    fn recognize(&mut self, wav: &[u8], language: Locale) -> Result<String, EngineError> {
        assert_eq!(&wav[..4], b"RIFF");
        lock(&self.languages).push(language);

        if let Some(meanwhile) = lock(&self.meanwhile).take() {
            meanwhile();
        }
        lock(&self.answers)
            .pop_front()
            .unwrap_or_else(|| Err(broken("no answer left")))
    }
}

impl Drop for FakeModel {
    fn drop(&mut self) {
        self.in_memory.store(false, Ordering::SeqCst);
    }
}

#[derive(Default)]
struct Told {
    events: Mutex<Vec<&'static str>>,
}

impl DictationEvents for Told {
    fn listening(&self) {
        lock(&self.events).push("listening");
    }
    fn level(&self, _level: f64) {
        lock(&self.events).push("level");
    }
    fn full(&self) {
        lock(&self.events).push("full");
    }
    fn model_progress(&self, _percent: u32) {
        lock(&self.events).push("model");
    }
}

/// Models that arrive at once.
#[derive(Default)]
struct FakeStore {
    there: Mutex<Vec<SpeechModel>>,
    cancelled: AtomicBool,
}

impl ModelStore for FakeStore {
    fn is_there(&self, model: SpeechModel) -> bool {
        lock(&self.there).contains(&model)
    }
    fn load(&self, model: SpeechModel, on_progress: &dyn Fn(u32)) -> Result<(), ModelError> {
        on_progress(100);
        lock(&self.there).push(model);
        Ok(())
    }
    fn cancel(&self) {
        self.cancelled.store(true, Ordering::SeqCst);
    }
    fn remove(&self, model: SpeechModel) -> Result<(), ModelError> {
        lock(&self.there).retain(|there| *there != model);
        Ok(())
    }
}

/// A system that offers every package.
struct FakePackages;

impl Packages for FakePackages {
    fn offers(&self, _package: &str) -> bool {
        true
    }
}

type Task = (Duration, Box<dyn FnOnce() + Send>);

/// A timer whose time passes when the test says so.
#[derive(Default)]
struct FakeTimer {
    task: Arc<Mutex<Option<Task>>>,
}

struct Pending(Arc<AtomicBool>);

impl Drop for Pending {
    fn drop(&mut self) {
        self.0.store(true, Ordering::SeqCst);
    }
}

impl Timer for FakeTimer {
    fn after(&self, time: Duration, task: Box<dyn FnOnce() + Send>) -> Box<dyn Send> {
        let called_off = Arc::new(AtomicBool::new(false));
        let seen = called_off.clone();
        let guarded = move || {
            if !seen.load(Ordering::SeqCst) {
                task();
            }
        };
        *lock(&self.task) = Some((time, Box::new(guarded)));
        Box::new(Pending(called_off))
    }
}

impl FakeTimer {
    /// Lets the time pass and says how long it was. `None` if nothing was planned.
    fn pass(&self) -> Option<Duration> {
        let (time, task) = lock(&self.task).take()?;
        task();
        Some(time)
    }
}

struct Started {
    dictation: Arc<Dictation>,
    recorder: Arc<FakeRecorder>,
    model: Arc<FakeStore>,
    told: Arc<Told>,
    timer: Arc<FakeTimer>,
    files: Arc<MemoryFileSystem>,
}

fn start_with(engines: &[&Arc<FakeEngine>]) -> Started {
    let files = Arc::new(MemoryFileSystem::new());
    start_in(files, engines)
}

fn start_in(files: Arc<MemoryFileSystem>, engines: &[&Arc<FakeEngine>]) -> Started {
    let recorder = Arc::new(FakeRecorder::default());
    let model = Arc::new(FakeStore::default());
    let told = Arc::new(Told::default());
    let timer = Arc::new(FakeTimer::default());
    let outside = DictationOutside {
        recorder: recorder.clone(),
        engines: engines
            .iter()
            .map(|engine| Arc::clone(engine) as Arc<dyn SpeechEngine>)
            .collect(),
        model: model.clone(),
        packages: Arc::new(FakePackages),
        events: told.clone(),
        timer: timer.clone(),
        file_system: files.clone(),
    };

    Started {
        dictation: Arc::new(Dictation::new(outside, Path::new(SETTINGS), Locale::German)),
        recorder,
        model,
        told,
        timer,
        files,
    }
}

impl Started {
    fn dictate(&self, samples: &[i16]) -> Result<Dictated, DictationError> {
        self.dictation.start()?;
        self.recorder.hear(samples);
        self.dictation.stop(LONG)
    }
}

fn text(text: &str) -> Dictated {
    Dictated::Text {
        text: text.to_string(),
        send_word: "senden".to_string(),
    }
}

#[test]
fn speech_becomes_text() {
    let npu = FakeEngine::new(EngineKind::Npu, &[Ok("Mach weiter.")]);
    let started = start_with(&[&npu]);

    assert_eq!(started.dictate(&speech()), Ok(text("Mach weiter.")));
    assert!(!started.recorder.is_open());
}

#[test]
fn a_short_press_is_no_recording() {
    let npu = FakeEngine::new(EngineKind::Npu, &[Ok("unused")]);
    let started = start_with(&[&npu]);
    started.dictation.start().unwrap();
    started.recorder.hear(&speech());

    let dictated = started.dictation.stop(Duration::from_millis(299));

    assert_eq!(dictated, Ok(Dictated::TooShort));
    assert_eq!(lock(&npu.answers).len(), 1);
}

#[test]
fn silence_never_reaches_the_model() {
    let npu = FakeEngine::new(EngineKind::Npu, &[Ok("Vielen Dank.")]);
    let started = start_with(&[&npu]);

    assert_eq!(started.dictate(&vec![5; 16_000]), Ok(Dictated::Nothing));
    assert_eq!(lock(&npu.answers).len(), 1);
}

#[test]
fn a_dead_microphone_is_an_error() {
    let npu = FakeEngine::new(EngineKind::Npu, &[]);
    let started = start_with(&[&npu]);

    assert_eq!(
        started.dictate(&vec![0; 16_000]),
        Err(DictationError::NoSignal)
    );
}

#[test]
fn an_empty_text_is_nothing() {
    let npu = FakeEngine::new(EngineKind::Npu, &[Ok("")]);
    let started = start_with(&[&npu]);

    assert_eq!(started.dictate(&speech()), Ok(Dictated::Nothing));
}

#[test]
fn thanks_made_up_from_noise_is_nothing() {
    let npu = FakeEngine::new(EngineKind::Npu, &[Ok("Vielen Dank.")]);
    let started = start_with(&[&npu]);

    assert_eq!(started.dictate(&speech()), Ok(Dictated::Nothing));
}

#[test]
fn thanks_within_a_sentence_is_text() {
    let npu = FakeEngine::new(EngineKind::Npu, &[Ok("Vielen Dank, das passt.")]);
    let started = start_with(&[&npu]);

    assert_eq!(
        started.dictate(&speech()),
        Ok(text("Vielen Dank, das passt."))
    );
}

#[test]
fn only_one_recording_runs_at_a_time() {
    let npu = FakeEngine::new(EngineKind::Npu, &[]);
    let started = start_with(&[&npu]);
    started.dictation.start().unwrap();

    assert_eq!(started.dictation.start(), Err(DictationError::Busy));
    assert!(started.recorder.is_open());
}

#[test]
fn without_a_recording_there_is_nothing_to_stop() {
    let npu = FakeEngine::new(EngineKind::Npu, &[]);
    let started = start_with(&[&npu]);

    assert_eq!(
        started.dictation.stop(LONG),
        Err(DictationError::NotRecording)
    );
    assert_eq!(started.dictation.start(), Ok(()));
}

#[test]
fn a_missing_recorder_is_told_and_leaves_dictation_ready() {
    let npu = FakeEngine::new(EngineKind::Npu, &[Ok("Ja.")]);
    let started = start_with(&[&npu]);
    *lock(&started.recorder.refuses) = Some(io::ErrorKind::NotFound);

    assert_eq!(started.dictation.start(), Err(DictationError::NoRecorder));

    *lock(&started.recorder.refuses) = None;
    assert_eq!(started.dictate(&speech()), Ok(text("Ja.")));
}

#[test]
fn cancelling_closes_the_microphone() {
    let npu = FakeEngine::new(EngineKind::Npu, &[]);
    let started = start_with(&[&npu]);
    started.dictation.start().unwrap();

    started.dictation.cancel();

    assert!(!started.recorder.is_open());
    assert_eq!(started.dictation.start(), Ok(()));
}

#[test]
fn a_cancelled_recognition_gives_no_text() {
    let npu = FakeEngine::new(EngineKind::Npu, &[Ok("too late")]);
    let started = start_with(&[&npu]);
    let dictation = started.dictation.clone();
    *lock(&npu.meanwhile) = Some(Box::new(move || dictation.cancel()));

    assert_eq!(started.dictate(&speech()), Ok(Dictated::Cancelled));
}

#[test]
fn a_cancelled_recognition_does_not_end_the_next_recording() {
    let npu = FakeEngine::new(EngineKind::Npu, &[Ok("too late")]);
    let started = start_with(&[&npu]);
    let dictation = started.dictation.clone();
    *lock(&npu.meanwhile) = Some(Box::new(move || {
        dictation.cancel();
        dictation.start().unwrap();
    }));

    assert_eq!(started.dictate(&speech()), Ok(Dictated::Cancelled));
    assert!(started.recorder.is_open());
}

#[test]
fn the_next_engine_takes_over_without_speaking_again() {
    let npu = FakeEngine::missing(EngineKind::Npu);
    let whisper = FakeEngine::new(EngineKind::Whisper, &[Ok("Ja.")]);
    let started = start_with(&[&npu, &whisper]);

    assert_eq!(started.dictate(&speech()), Ok(text("Ja.")));
}

#[test]
fn an_engine_that_fails_frees_its_memory_for_the_next() {
    let npu = FakeEngine::new(EngineKind::Npu, &[Err("gone"), Err("gone again")]);
    let whisper = FakeEngine::new(EngineKind::Whisper, &[Ok("Ja.")]);
    let started = start_with(&[&npu, &whisper]);

    assert_eq!(started.dictate(&speech()), Ok(text("Ja.")));
    assert!(!npu.is_in_memory());
    assert!(whisper.is_in_memory());
}

#[test]
fn a_lost_process_is_started_again() {
    let npu = FakeEngine::new(EngineKind::Npu, &[Ok("Eins."), Err("gone"), Ok("Zwei.")]);
    let whisper = FakeEngine::new(EngineKind::Whisper, &[Ok("unused")]);
    let started = start_with(&[&npu, &whisper]);
    started.dictate(&speech()).unwrap();

    assert_eq!(started.dictate(&speech()), Ok(text("Zwei.")));
}

#[test]
fn when_no_engine_works_each_says_why() {
    let npu = FakeEngine::new(EngineKind::Npu, &[Err("one"), Err("two")]);
    let whisper = FakeEngine::new(EngineKind::Whisper, &[Err("three")]);
    let started = start_with(&[&npu, &whisper]);
    // Without a model in memory each engine is asked once.
    started.dictation.start().unwrap();
    if let Some(loading) = lock(&started.dictation.speech.loading).take() {
        loading.join().unwrap();
    }
    started.dictation.speech.free();
    lock(&npu.answers).pop_front();
    started.recorder.hear(&speech());

    let dictated = started.dictation.stop(LONG);

    let problem = |engine, reason| EngineProblem {
        engine,
        error: broken(reason),
    };
    assert_eq!(
        dictated,
        Err(DictationError::NotRecognized {
            problems: vec![
                problem(EngineKind::Npu, "two"),
                problem(EngineKind::Whisper, "three")
            ]
        })
    );
}

#[test]
fn without_an_engine_the_microphone_stays_closed() {
    let npu = FakeEngine::missing(EngineKind::Npu);
    let whisper = FakeEngine::missing(EngineKind::Whisper);
    let started = start_with(&[&npu, &whisper]);

    assert_eq!(started.dictation.start(), Err(DictationError::NotSetUp));
    assert!(!started.recorder.is_open());
}

#[test]
fn the_setup_names_what_is_missing() {
    let whisper = FakeEngine::missing(EngineKind::Whisper);
    let npu = FakeEngine::missing(EngineKind::Npu);
    let started = start_with(&[&whisper, &npu]);
    started.recorder.missing.store(true, Ordering::SeqCst);

    let setup = started.dictation.setup();

    let command = setup.install.unwrap();
    assert!(command.contains("pipewire-bin"));
    assert!(command.contains("whisper.cpp"));
    assert!(setup.npu_unused);
    assert!(setup.models.iter().all(|choice| !choice.there));
    assert_eq!(setup.device, None);
}

#[test]
fn the_setup_says_what_recognizes_once_it_did() {
    let whisper = FakeEngine::new(EngineKind::Whisper, &[Ok("Ja.")]);
    let started = start_with(&[&whisper]);
    started.dictate(&speech()).unwrap();

    let setup = started.dictation.setup();

    assert_eq!(setup.install, None);
    assert_eq!(setup.device, Some(Device::Graphics));
    assert!(!setup.npu_unused);
}

/// The models that are there, and the chosen one.
fn models(started: &Started) -> (Vec<SpeechModel>, SpeechModel) {
    let models = started.dictation.setup().models;
    let there = models.iter().filter(|choice| choice.there);
    let chosen = models.iter().find(|choice| choice.chosen).unwrap();

    (there.map(|choice| choice.model).collect(), chosen.model)
}

#[test]
fn a_model_is_loaded_with_its_progress_and_removed_from_memory_too() {
    let whisper = FakeEngine::new(EngineKind::Whisper, &[Ok("Ja.")]);
    let started = start_with(&[&whisper]);

    started.dictation.load_model(SpeechModel::TurboQ5).unwrap();
    assert_eq!(models(&started).0, [SpeechModel::TurboQ5]);
    assert!(lock(&started.told.events).contains(&"model"));

    started.dictate(&speech()).unwrap();
    started
        .dictation
        .remove_model(SpeechModel::TurboQ5)
        .unwrap();
    assert_eq!(models(&started).0, Vec::new());
    assert!(!whisper.is_in_memory());
}

#[test]
fn a_model_that_was_loaded_from_the_net_is_the_chosen_one() {
    let whisper = FakeEngine::new(EngineKind::Whisper, &[]);
    let started = start_with(&[&whisper]);

    started.dictation.load_model(SpeechModel::TurboQ8).unwrap();

    assert_eq!(models(&started).1, SpeechModel::TurboQ8);
}

#[test]
fn another_model_takes_over_with_the_next_dictation() {
    let whisper = FakeEngine::new(EngineKind::Whisper, &[Ok("Ja."), Ok("Nein.")]);
    let started = start_with(&[&whisper]);
    started.dictate(&speech()).unwrap();
    assert_eq!(*lock(&whisper.loaded), Some(SpeechModel::TurboQ5));

    started
        .dictation
        .choose_model(SpeechModel::TurboQ8)
        .unwrap();
    assert!(!whisper.is_in_memory());

    started.dictate(&speech()).unwrap();
    assert_eq!(*lock(&whisper.loaded), Some(SpeechModel::TurboQ8));
}

#[test]
fn the_chosen_model_and_the_time_are_both_kept_for_the_next_start() {
    let whisper = FakeEngine::new(EngineKind::Whisper, &[]);
    let started = start_with(&[&whisper]);
    started
        .dictation
        .choose_model(SpeechModel::TurboQ8)
        .unwrap();
    started.dictation.set_release(Release::OneHour).unwrap();

    let next = start_in(started.files.clone(), &[&whisper]);

    assert_eq!(models(&next).1, SpeechModel::TurboQ8);
    assert_eq!(next.dictation.release(), Release::OneHour);
}

#[test]
fn when_the_chosen_model_is_removed_the_other_takes_its_place() {
    let whisper = FakeEngine::new(EngineKind::Whisper, &[]);
    let started = start_with(&[&whisper]);
    started.dictation.load_model(SpeechModel::TurboQ5).unwrap();
    started.dictation.load_model(SpeechModel::TurboQ8).unwrap();

    started
        .dictation
        .remove_model(SpeechModel::TurboQ8)
        .unwrap();

    assert_eq!(
        models(&started),
        (vec![SpeechModel::TurboQ5], SpeechModel::TurboQ5)
    );
}

#[test]
fn listening_is_told_once_the_microphone_gives_sound() {
    let npu = FakeEngine::new(EngineKind::Npu, &[]);
    let started = start_with(&[&npu]);
    started.dictation.start().unwrap();

    started.recorder.hear(&[0; 100]);
    assert!(lock(&started.told.events).is_empty());

    started.recorder.hear(&[3; 100]);
    started.recorder.hear(&[3; 100]);
    assert_eq!(*lock(&started.told.events), ["listening", "level", "level"]);
}

#[test]
fn a_recording_grows_no_longer_than_five_minutes() {
    let npu = FakeEngine::new(EngineKind::Npu, &[]);
    let started = start_with(&[&npu]);
    started.dictation.start().unwrap();

    started.recorder.hear(&vec![3; MOST_SAMPLES - 1]);
    assert!(!lock(&started.told.events).contains(&"full"));

    started.recorder.hear(&[3; 100]);
    started.recorder.hear(&[3; 100]);

    let full = lock(&started.told.events)
        .iter()
        .filter(|event| **event == "full")
        .count();
    assert_eq!(full, 1);
}

#[test]
fn by_default_the_model_stays_in_memory() {
    let npu = FakeEngine::new(EngineKind::Npu, &[Ok("Ja.")]);
    let started = start_with(&[&npu]);

    started.dictate(&speech()).unwrap();

    assert_eq!(started.dictation.release(), Release::Never);
    assert_eq!(started.timer.pass(), None);
    assert!(npu.is_in_memory());
}

#[test]
fn the_model_is_freed_after_the_time_that_is_set() {
    let npu = FakeEngine::new(EngineKind::Npu, &[Ok("Ja.")]);
    let started = start_with(&[&npu]);
    started.dictation.set_release(Release::OneMinute).unwrap();
    started.dictate(&speech()).unwrap();
    assert!(npu.is_in_memory());

    assert_eq!(started.timer.pass(), Some(Duration::from_secs(60)));

    assert!(!npu.is_in_memory());
}

#[test]
fn a_new_dictation_calls_the_release_off() {
    let npu = FakeEngine::new(EngineKind::Npu, &[Ok("Ja.")]);
    let started = start_with(&[&npu]);
    started.dictation.set_release(Release::OneMinute).unwrap();
    started.dictate(&speech()).unwrap();

    started.dictation.start().unwrap();
    started.timer.pass();

    assert!(npu.is_in_memory());
}

#[test]
fn a_new_time_counts_at_once_for_the_model_in_memory() {
    let npu = FakeEngine::new(EngineKind::Npu, &[Ok("Ja.")]);
    let started = start_with(&[&npu]);
    started.dictate(&speech()).unwrap();

    started.dictation.set_release(Release::TenMinutes).unwrap();

    assert_eq!(started.timer.pass(), Some(Duration::from_secs(600)));
    assert!(!npu.is_in_memory());
}

#[test]
fn the_time_is_kept_for_the_next_start() {
    let npu = FakeEngine::new(EngineKind::Npu, &[]);
    let started = start_with(&[&npu]);
    started.dictation.set_release(Release::OneHour).unwrap();

    let again = start_in(started.files.clone(), &[&npu]);

    assert_eq!(again.dictation.release(), Release::OneHour);
}

#[test]
fn a_time_that_cannot_be_written_down_is_not_set() {
    let npu = FakeEngine::new(EngineKind::Npu, &[]);
    let started = start_with(&[&npu]);
    started.files.refuse_writes();

    let set = started.dictation.set_release(Release::OneHour);

    assert_eq!(set, Err(NotStored));
    assert_eq!(started.dictation.release(), Release::Never);
}

#[test]
fn the_end_closes_the_microphone_and_ends_the_engines() {
    let npu = FakeEngine::new(EngineKind::Npu, &[]);
    let started = start_with(&[&npu]);
    started.dictation.start().unwrap();

    started.dictation.end();

    assert!(!started.recorder.is_open());
    assert!(npu.ended.load(Ordering::SeqCst));
    assert!(started.model.cancelled.load(Ordering::SeqCst));
}

#[test]
fn the_speech_models_lie_in_the_folder_for_large_files() {
    struct Home;
    impl Environment for Home {
        fn variable(&self, name: &str) -> Option<String> {
            (name == "HOME").then(|| "/home/me".to_string())
        }
    }

    assert_eq!(
        speech_folder(&Home),
        Some(PathBuf::from("/home/me/.local/share/tower/speech"))
    );
}

#[test]
fn the_language_is_the_one_of_tower_until_another_is_set() {
    let npu = FakeEngine::new(EngineKind::Npu, &[Ok("Ja."), Ok("Yes, send.")]);
    let started = start_with(&[&npu]);

    started.dictate(&speech()).unwrap();
    started.dictation.set_language(Locale::English).unwrap();
    let dictated = started.dictate(&speech());

    assert_eq!(*lock(&npu.languages), [Locale::German, Locale::English]);
    assert_eq!(
        dictated,
        Ok(Dictated::Text {
            text: "Yes, send.".to_string(),
            send_word: "send".to_string(),
        })
    );
}

#[test]
fn the_language_is_kept_for_the_next_start() {
    let npu = FakeEngine::new(EngineKind::Npu, &[]);
    let started = start_with(&[&npu]);
    started.dictation.set_language(Locale::English).unwrap();

    let setup = start_in(started.files.clone(), &[&npu]).dictation.setup();

    assert_eq!(setup.language, Locale::English);
    assert_eq!(setup.send_word, "send");
}
