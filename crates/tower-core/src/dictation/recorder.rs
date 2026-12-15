//! The microphone behind a trait, so dictation can be tested without one.

use std::io;

#[cfg(target_os = "linux")]
#[path = "recorder_linux.rs"]
mod recorder_linux;

#[cfg(target_os = "linux")]
pub use recorder_linux::SystemRecorder;

/// Receives the samples of a recording as they come, from a thread of its own.
pub type OnSamples = Box<dyn FnMut(&[i16]) + Send>;

/// Records with the microphone the system has as its default.
pub trait Recorder: Send + Sync {
    /// Whether the system has a program to record with.
    fn is_installed(&self) -> bool;

    /// Opens the microphone. What it hears goes to `on_samples`, as
    /// [`SAMPLE_RATE`](super::sound::SAMPLE_RATE) samples a second.
    ///
    /// # Errors
    ///
    /// Fails if the system has no program to record with
    /// ([`NotFound`](io::ErrorKind::NotFound)) or it cannot be started.
    fn start(&self, on_samples: OnSamples) -> io::Result<Box<dyn Recording>>;
}

/// An open microphone. Dropping it closes the microphone; after that no samples come.
pub trait Recording: Send {}
