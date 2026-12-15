//! Linux: records with the programs of the sound server, first with that of
//! `PipeWire`. They write the samples to their output, so the recording never becomes a file (spec 0022, P1).

use std::io::{self, Read};
use std::process::{Child, Command, Stdio};
use std::thread::JoinHandle;

use super::super::system::has_program;
use super::{OnSamples, Recorder, Recording};

const PROGRAMS: [(&str, &[&str]); 2] = [
    (
        "pw-record",
        &[
            "--raw",
            "--format=s16",
            "--rate=16000",
            "--channels=1",
            "--latency=20ms",
            "-",
        ],
    ),
    (
        "parecord",
        &[
            "--raw",
            "--format=s16le",
            "--rate=16000",
            "--channels=1",
            "--latency-msec=20",
        ],
    ),
];

/// The bytes of a tenth of a second: the level moves smoothly, without an event per sample.
const CHUNK: usize = 3_200;

/// Records with what the desktop brings along.
#[derive(Debug, Clone, Copy, Default)]
pub struct SystemRecorder;

impl Recorder for SystemRecorder {
    fn is_installed(&self) -> bool {
        PROGRAMS.iter().any(|(program, _)| has_program(program))
    }

    fn start(&self, on_samples: OnSamples) -> io::Result<Box<dyn Recording>> {
        let mut child = spawn_first(&PROGRAMS)?;
        let output = child
            .stdout
            .take()
            .ok_or_else(|| io::Error::other("the recorder has no output"))?;
        let reader = std::thread::Builder::new()
            .name("microphone".to_string())
            .spawn(move || read_samples(output, on_samples))?;

        Ok(Box::new(RunningRecorder {
            child,
            reader: Some(reader),
        }))
    }
}

/// Starts the first of the programs the system has.
fn spawn_first(programs: &[(&str, &[&str])]) -> io::Result<Child> {
    let mut missing = io::Error::from(io::ErrorKind::NotFound);

    for (program, arguments) in programs {
        let started = Command::new(program)
            .args(*arguments)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn();

        match started {
            Err(error) if error.kind() == io::ErrorKind::NotFound => missing = error,
            started => return started,
        }
    }
    Err(missing)
}

/// Passes the samples on until the output ends. A read may end in the middle of a sample.
fn read_samples(mut output: impl Read, mut on_samples: OnSamples) {
    let mut bytes = vec![0; CHUNK];
    let mut filled = 0;

    loop {
        match output.read(&mut bytes[filled..]) {
            Ok(0) => break,
            Ok(read) => filled += read,
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Err(_) => break,
        }
        if filled == CHUNK {
            on_samples(&samples(&bytes));
            filled = 0;
        }
    }
    on_samples(&samples(&bytes[..filled]));
}

fn samples(bytes: &[u8]) -> Vec<i16> {
    bytes
        .as_chunks::<2>()
        .0
        .iter()
        .map(|pair| i16::from_le_bytes(*pair))
        .collect()
}

struct RunningRecorder {
    child: Child,
    reader: Option<JoinHandle<()>>,
}

impl Recording for RunningRecorder {}

impl Drop for RunningRecorder {
    fn drop(&mut self) {
        // The program may be gone already, e.g. with the microphone.
        let _ = self.child.kill();
        let _ = self.child.wait();
        // What it still wrote belongs to the recording.
        if let Some(reader) = self.reader.take() {
            let _ = reader.join();
        }
    }
}

#[cfg(test)]
mod tests {
    use std::collections::VecDeque;
    use std::sync::{Arc, Mutex};

    use super::*;

    /// An output that gives its bytes in pieces as they are here.
    struct Pieces(VecDeque<Vec<u8>>);

    impl Read for Pieces {
        fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
            let Some(piece) = self.0.pop_front() else {
                return Ok(0);
            };
            buffer[..piece.len()].copy_from_slice(&piece);
            Ok(piece.len())
        }
    }

    #[test]
    fn a_sample_cut_in_two_is_put_together() {
        let heard = Arc::new(Mutex::new(Vec::new()));
        let taken = heard.clone();
        let output = Pieces(VecDeque::from([vec![1, 0, 2], vec![0, 3, 0]]));

        read_samples(
            output,
            Box::new(move |samples| taken.lock().unwrap().extend_from_slice(samples)),
        );

        assert_eq!(*heard.lock().unwrap(), [1, 2, 3]);
    }

    #[test]
    fn samples_come_in_pieces_of_a_tenth_of_a_second() {
        let sizes = Arc::new(Mutex::new(Vec::new()));
        let taken = sizes.clone();
        let output = io::Cursor::new(vec![0_u8; CHUNK * 2 + 10]);

        read_samples(
            output,
            Box::new(move |samples| taken.lock().unwrap().push(samples.len())),
        );

        assert_eq!(*sizes.lock().unwrap(), [1_600, 1_600, 5]);
    }

    #[test]
    fn without_any_program_the_recorder_is_not_found() {
        let error = spawn_first(&[("tower-test-no-such-program", &[])]).unwrap_err();

        assert_eq!(error.kind(), io::ErrorKind::NotFound);
    }
}
