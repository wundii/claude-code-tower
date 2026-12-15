//! The speech engines as they are: programs that hold a model in memory and answer on a port
//! of this computer. The recording goes to them through a pipe and the loopback device, never
//! into a file and never to another computer (spec 0022, P1).

use std::io::{self, BufRead, BufReader, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::{Child, ChildStderr, Command, Stdio};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread::sleep;
use std::time::{Duration, Instant};

use super::engine::{Device, EngineError, EngineKind, LoadedModel, SpeechEngine};
use super::model::SpeechModel;
use super::system::has_npu;
use crate::i18n::Locale;
use crate::programs::has_program;

/// The model on the NPU, as `FastFlowLM` names it.
const NPU_MODEL: &str = "whisper-v3:turbo";
/// The program of whisper.cpp that answers on a port.
const WHISPER: &str = "whisper-server";
/// How long a program may take until it answers.
const START_LIMIT: Duration = Duration::from_secs(30);
const START_STEP: Duration = Duration::from_millis(50);
/// How long one recognition may take, in seconds. Five minutes of speech fit in.
const ANSWER_LIMIT: &str = "120";

/// `FastFlowLM` on the NPU. The user installs it and its model; Tower only uses them.
#[derive(Default)]
pub struct NpuSpeech {
    server: Server,
}

impl SpeechEngine for NpuSpeech {
    fn kind(&self) -> EngineKind {
        EngineKind::Npu
    }

    fn check(&self, _model: SpeechModel) -> Result<(), EngineError> {
        if !has_npu() {
            return Err(EngineError::NoDevice);
        }
        // Asked to serve a model it does not have, it would load it from the net first.
        if !has_npu_model(&installed_npu_models()?) {
            return Err(EngineError::ModelMissing);
        }
        Ok(())
    }

    fn load(&self, model: SpeechModel) -> Result<Box<dyn LoadedModel>, EngineError> {
        self.check(model)?;

        let path = "/v1/audio/transcriptions";
        self.server.load(
            path,
            |_| Device::Npu,
            |port| {
                let mut command = Command::new("flm");
                command
                    .args(["serve", "--asr", NPU_MODEL, "--host", "127.0.0.1"])
                    .args(["--port", &port.to_string()]);
                command
            },
        )
    }

    fn end(&self) {
        self.server.end();
    }
}

/// What `FastFlowLM` says about the models it has.
fn installed_npu_models() -> io::Result<String> {
    let output = Command::new("flm")
        .args(["list", "--filter", "installed"])
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()?;

    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

fn has_npu_model(list: &str) -> bool {
    list.split_whitespace().any(|word| word == NPU_MODEL)
}

/// whisper.cpp with the model files of a folder. It takes the graphics unit if it can, the CPU otherwise.
pub struct WhisperSpeech {
    folder: PathBuf,
    server: Server,
}

impl WhisperSpeech {
    pub fn new(folder: PathBuf) -> Self {
        Self {
            folder,
            server: Server::default(),
        }
    }
}

impl SpeechEngine for WhisperSpeech {
    fn kind(&self) -> EngineKind {
        EngineKind::Whisper
    }

    fn check(&self, model: SpeechModel) -> Result<(), EngineError> {
        if !has_program(WHISPER) || !has_program("curl") {
            return Err(EngineError::NotInstalled);
        }
        if !self.folder.join(model.file_name()).is_file() {
            return Err(EngineError::ModelMissing);
        }
        Ok(())
    }

    fn load(&self, model: SpeechModel) -> Result<Box<dyn LoadedModel>, EngineError> {
        self.check(model)?;
        let file = self.folder.join(model.file_name());

        self.server.load("/inference", whisper_device, |port| {
            let mut command = Command::new(WHISPER);
            command.arg("--model").arg(file).args([
                "--host",
                "127.0.0.1",
                "--port",
                &port.to_string(),
            ]);
            command
        })
    }

    fn end(&self) {
        self.server.end();
    }
}

/// The one process an engine has at a time.
#[derive(Default)]
struct Server {
    slot: Arc<Mutex<Slot>>,
}

#[derive(Default)]
struct Slot {
    process: Option<Child>,
    /// Tower ends: nothing is started any more.
    ended: bool,
}

impl Slot {
    fn stop(&mut self) {
        if let Some(mut process) = self.process.take() {
            // It may be gone already.
            let _ = process.kill();
            let _ = process.wait();
        }
    }

    /// Whether the process runs. `false` if it ended by itself or was ended.
    fn runs(&mut self) -> bool {
        self.process
            .as_mut()
            .is_some_and(|process| matches!(process.try_wait(), Ok(None)))
    }
}

fn lock(slot: &Mutex<Slot>) -> MutexGuard<'_, Slot> {
    slot.lock().unwrap_or_else(PoisonError::into_inner)
}

impl Server {
    /// Starts the program on a free port and waits until it answers there.
    fn load(
        &self,
        path: &'static str,
        device: impl FnOnce(&str) -> Device,
        command: impl FnOnce(u16) -> Command,
    ) -> Result<Box<dyn LoadedModel>, EngineError> {
        let port = free_port()?;
        let mut command = command(port);
        command
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped());

        let messages = {
            let mut slot = lock(&self.slot);
            if slot.ended {
                return Err(failed("Tower ends"));
            }
            slot.stop();
            let mut process = command.spawn()?;
            let messages = StartMessages::follow(process.stderr.take());
            slot.process = Some(process);
            messages
        };
        // From here on, dropping it ends the process.
        let mut model = ServedModel {
            // Known once the program has started
            device: Device::Cpu,
            slot: self.slot.clone(),
            port,
            path,
        };

        let started = Instant::now();
        while started.elapsed() < START_LIMIT {
            if !lock(&self.slot).runs() {
                return Err(failed("the program ended while it started"));
            }
            if answers(port) {
                model.device = device(&messages.finish());
                return Ok(Box::new(model));
            }
            sleep(START_STEP);
        }
        Err(failed("the program did not answer in time"))
    }

    fn end(&self) {
        let mut slot = lock(&self.slot);
        slot.ended = true;
        slot.stop();
    }
}

/// What a program says while it starts. What it says afterwards is thrown away: the programs
/// print what they recognize, and that must not end up anywhere (P1).
struct StartMessages(Arc<Mutex<Option<String>>>);

impl StartMessages {
    /// Reads along until the program ends, so it never waits for a reader.
    fn follow(output: Option<ChildStderr>) -> Self {
        let kept = Arc::new(Mutex::new(Some(String::new())));
        let Some(output) = output else {
            return Self(kept);
        };

        let lines = kept.clone();
        // Without the thread the program stops at a closed pipe, which counts as a failure.
        let _ = std::thread::Builder::new()
            .name("speech-messages".to_string())
            .spawn(move || {
                for line in BufReader::new(output).split(b'\n') {
                    let Ok(line) = line else { break };
                    let mut lines = lines.lock().unwrap_or_else(PoisonError::into_inner);
                    if let Some(lines) = lines.as_mut() {
                        lines.push_str(&String::from_utf8_lossy(&line));
                        lines.push('\n');
                    }
                }
            });
        Self(kept)
    }

    /// The program has started: gives what it said and keeps nothing from now on.
    fn finish(&self) -> String {
        let mut lines = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        lines.take().unwrap_or_default()
    }
}

/// What whisper.cpp says it computes on, e.g. `whisper_backend_init_gpu: using Vulkan0
/// backend`.
fn whisper_device(messages: &str) -> Device {
    let on_graphics = messages
        .lines()
        .any(|line| line.starts_with("whisper_backend_init_gpu: using "));

    if on_graphics {
        Device::Graphics
    } else {
        Device::Cpu
    }
}

fn failed(reason: &str) -> EngineError {
    EngineError::Failed {
        reason: reason.to_string(),
    }
}

/// A port nobody uses. The system hands out another one next time.
fn free_port() -> io::Result<u16> {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
    Ok(listener.local_addr()?.port())
}

fn answers(port: u16) -> bool {
    let address = SocketAddr::from((Ipv4Addr::LOCALHOST, port));
    TcpStream::connect_timeout(&address, START_STEP).is_ok()
}

/// A model held by a running program.
struct ServedModel {
    device: Device,
    slot: Arc<Mutex<Slot>>,
    port: u16,
    path: &'static str,
}

impl LoadedModel for ServedModel {
    fn device(&self) -> Device {
        self.device
    }

    fn recognize(&mut self, wav: &[u8], language: Locale) -> Result<String, EngineError> {
        // Another program may have the port by now.
        if !lock(&self.slot).runs() {
            return Err(failed("the program is gone"));
        }

        let mut request = Command::new("curl")
            .args(arguments(self.port, self.path, language))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            // Not the engine is missing then, but the way to it.
            .map_err(|error| failed(&format!("curl: {error}")))?;
        // curl reads all of it before it sends anything, so this cannot block for good.
        let written = match request.stdin.take() {
            Some(mut input) => input.write_all(wav),
            None => Err(io::Error::other("curl has no input")),
        };
        let output = request.wait_with_output()?;

        if !output.status.success() {
            return Err(failed(String::from_utf8_lossy(&output.stderr).trim()));
        }
        written?;
        text_of(&output.stdout).ok_or_else(|| failed("the answer is not understood"))
    }
}

impl Drop for ServedModel {
    fn drop(&mut self) {
        lock(&self.slot).stop();
    }
}

/// How curl is asked: without the user's settings for it and without a proxy, either of which
/// could send the recording elsewhere.
fn arguments(port: u16, path: &str, language: Locale) -> Vec<String> {
    let code = match language {
        Locale::German => "de",
        Locale::English => "en",
    };

    [
        "--disable",
        "--silent",
        "--show-error",
        "--fail",
        "--noproxy",
        "*",
        "--max-time",
        ANSWER_LIMIT,
        "--form",
        "file=@-;filename=speech.wav;type=audio/wav",
        "--form-string",
        &format!("model={NPU_MODEL}"),
        "--form-string",
        &format!("language={code}"),
        "--form-string",
        "response_format=json",
        &format!("http://127.0.0.1:{port}{path}"),
    ]
    .map(str::to_string)
    .to_vec()
}

/// The text in an answer, as one line: the programs break it where the speaker paused.
fn text_of(answer: &[u8]) -> Option<String> {
    let answer: serde_json::Value = serde_json::from_slice(answer).ok()?;
    let words: Vec<&str> = answer["text"].as_str()?.split_whitespace().collect();

    Some(words.join(" "))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_text_of_an_answer_is_one_line() {
        let answer = r#"{"model":"m","text":" Ja, das ist okay.\n Mach weiter.\n"}"#;

        assert_eq!(
            text_of(answer.as_bytes()).as_deref(),
            Some("Ja, das ist okay. Mach weiter.")
        );
    }

    #[test]
    fn an_answer_without_text_is_not_understood() {
        assert_eq!(text_of(br#"{"error":"no"}"#), None);
        assert_eq!(text_of(b"not json"), None);
    }

    #[test]
    fn the_recording_goes_only_to_this_computer() {
        let arguments = arguments(4711, "/inference", Locale::German);

        // curl takes this one only in the first place
        assert_eq!(arguments[0], "--disable");
        assert!(arguments.windows(2).any(|pair| pair == ["--noproxy", "*"]));
        assert_eq!(
            arguments.last().map(String::as_str),
            Some("http://127.0.0.1:4711/inference")
        );
    }

    #[test]
    fn the_language_of_tower_is_recognized() {
        assert!(arguments(1, "/", Locale::German).contains(&"language=de".to_string()));
        assert!(arguments(1, "/", Locale::English).contains(&"language=en".to_string()));
    }

    #[test]
    fn the_model_of_the_npu_is_found_in_the_list() {
        assert!(has_npu_model("Models:\n  - whisper-v3:turbo ✅\n"));
        assert!(!has_npu_model("Models:\n  - whisper-v3:turbo-old ✅\n"));
        assert!(!has_npu_model("Models:\n"));
    }

    #[test]
    fn without_its_model_whisper_starts_nothing() {
        let engine = WhisperSpeech::new(PathBuf::from("/no/such/folder"));

        assert!(engine.load(SpeechModel::TurboQ5).is_err());
        assert!(!lock(&engine.server.slot).runs());
    }

    #[test]
    fn whisper_says_whether_it_computes_on_the_graphics_unit() {
        let found = "whisper_backend_init_gpu: device 0: Vulkan0 (type: 2)\n\
                     whisper_backend_init_gpu: using Vulkan0 backend\n";

        assert_eq!(whisper_device(found), Device::Graphics);
        assert_eq!(
            whisper_device("whisper_backend_init_gpu: no GPU found\n"),
            Device::Cpu
        );
    }

    #[test]
    fn what_a_program_says_after_its_start_is_not_kept() {
        let messages = StartMessages(Arc::new(Mutex::new(Some("started\n".to_string()))));

        assert_eq!(messages.finish(), "started\n");

        assert_eq!(*messages.0.lock().unwrap(), None);
    }

    #[test]
    fn a_program_that_ends_at_once_is_a_failure() {
        let server = Server::default();

        let loaded = server.load("/", |_| Device::Cpu, |_| Command::new("true"));

        assert!(matches!(loaded.err(), Some(EngineError::Failed { .. })));
    }

    #[test]
    fn a_missing_program_is_not_installed() {
        let server = Server::default();

        let loaded = server.load(
            "/",
            |_| Device::Cpu,
            |_| Command::new("tower-test-no-such-program"),
        );

        assert_eq!(loaded.err(), Some(EngineError::NotInstalled));
    }

    #[test]
    fn after_the_end_nothing_is_started() {
        let server = Server::default();
        server.end();

        let loaded = server.load(
            "/",
            |_| Device::Cpu,
            |_| {
                let mut command = Command::new("sleep");
                command.arg("60");
                command
            },
        );

        assert!(loaded.is_err());
        assert!(!lock(&server.slot).runs());
    }
}
