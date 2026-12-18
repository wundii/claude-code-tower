//! Runs a `git` that changes a repository or talks to a remote (ADR 0016): never asking
//! anything, for a limited time, and to be stopped at any moment. A stopped git gets the
//! chance to take its locks away before it is killed.

use std::io::{self, Read};
use std::os::unix::process::CommandExt;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

/// How often it is looked whether git has ended.
const TICK: Duration = Duration::from_millis(50);
/// How long a stopped git may take to clean up.
const GRACE: Duration = Duration::from_secs(2);
/// How long what git printed is waited for after its end, in case something it started still
/// holds the pipe.
const LAST_WORDS: Duration = Duration::from_secs(1);

/// How a run ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GitEnding {
    Succeeded,
    Failed,
    TimedOut,
    /// Someone asked for it to stop.
    Stopped,
}

/// What a run that changes something gave back.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GitChange {
    pub ending: GitEnding,
    pub stdout: String,
    pub stderr: String,
}

/// Runs `git <arguments>` in the folder until it ends, `limit` is over or `stop` is set.
pub(crate) fn run(
    folder: &Path,
    arguments: &[&str],
    ssh: &str,
    limit: Duration,
    stop: &AtomicBool,
) -> io::Result<GitChange> {
    let mut command = Command::new("git");
    command
        .arg("--no-pager")
        .args(arguments)
        .current_dir(folder)
        // Nobody sits in front of this git: what needs an answer fails instead of waiting.
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_ASKPASS", "false")
        .env("SSH_ASKPASS_REQUIRE", "never")
        .env("GIT_SSH_COMMAND", format!("{ssh} -o BatchMode=yes"))
        .env("GIT_EDITOR", "false")
        // Its messages are read here, so they have to be in one language.
        .env("LC_ALL", "C.UTF-8");

    run_command(command, limit, stop)
}

/// Runs another program that asks nothing, like `ssh` or `gh`, until it ends or `limit` is
/// over.
pub(crate) fn run_program(
    program: &str,
    arguments: &[String],
    limit: Duration,
) -> io::Result<GitChange> {
    let mut command = Command::new(program);
    command
        .args(arguments)
        .env("SSH_ASKPASS_REQUIRE", "never")
        .env("GH_PROMPT_DISABLED", "1")
        .env("LC_ALL", "C.UTF-8");

    run_command(command, limit, &AtomicBool::new(false))
}

fn run_command(mut command: Command, limit: Duration, stop: &AtomicBool) -> io::Result<GitChange> {
    let mut child = command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .process_group(0)
        .spawn()?;
    let stdout = Listener::to(child.stdout.take());
    let stderr = Listener::to(child.stderr.take());
    let deadline = Instant::now() + limit;

    let ending = loop {
        if let Some(status) = child.try_wait()? {
            break if status.success() {
                GitEnding::Succeeded
            } else {
                GitEnding::Failed
            };
        }
        let asked = stop.load(Ordering::Relaxed);
        if asked || Instant::now() >= deadline {
            end(&mut child);
            break if asked {
                GitEnding::Stopped
            } else {
                GitEnding::TimedOut
            };
        }
        thread::sleep(TICK);
    };

    Ok(GitChange {
        ending,
        stdout: stdout.text(),
        stderr: stderr.text(),
    })
}

/// Stops git with everything it started, ssh for instance: they share a process group.
fn end(child: &mut Child) {
    signal(child, "-TERM");
    let deadline = Instant::now() + GRACE;
    while Instant::now() < deadline {
        if matches!(child.try_wait(), Ok(Some(_))) {
            break;
        }
        thread::sleep(TICK);
    }
    signal(child, "-KILL");
    child.wait().ok();
}

fn signal(child: &Child, name: &str) {
    Command::new("kill")
        .args([name, "--", &format!("-{}", child.id())])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .ok();
}

/// Reads what git prints while it runs: a full pipe would make it wait.
struct Listener {
    heard: Arc<Mutex<Vec<u8>>>,
    thread: thread::JoinHandle<()>,
}

impl Listener {
    fn to(source: Option<impl Read + Send + 'static>) -> Self {
        let heard = Arc::new(Mutex::new(Vec::new()));
        let sink = heard.clone();
        let thread = thread::spawn(move || {
            let Some(mut source) = source else { return };
            let mut buffer = [0; 4096];
            while let Ok(count @ 1..) = source.read(&mut buffer) {
                sink.lock()
                    .unwrap_or_else(PoisonError::into_inner)
                    .extend_from_slice(&buffer[..count]);
            }
        });

        Self { heard, thread }
    }

    fn text(self) -> String {
        let deadline = Instant::now() + LAST_WORDS;
        while !self.thread.is_finished() && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(5));
        }
        let heard = self.heard.lock().unwrap_or_else(PoisonError::into_inner);

        String::from_utf8_lossy(&heard).into_owned()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn shell(script: &str, limit: Duration, stop: &AtomicBool) -> GitChange {
        let mut command = Command::new("sh");
        command.args(["-c", script]);

        run_command(command, limit, stop).unwrap()
    }

    #[test]
    fn what_is_printed_and_how_it_ended_is_told() {
        let done = shell(
            "echo out; echo err >&2; exit 3",
            Duration::from_secs(5),
            &AtomicBool::new(false),
        );

        assert_eq!(done.ending, GitEnding::Failed);
        assert_eq!((&*done.stdout, &*done.stderr), ("out\n", "err\n"));
    }

    #[test]
    fn a_run_that_takes_too_long_ends_with_what_it_started() {
        let started = Instant::now();
        let done = shell(
            "echo begun; sleep 30 & sleep 30",
            Duration::from_millis(200),
            &AtomicBool::new(false),
        );

        assert_eq!(done.ending, GitEnding::TimedOut);
        assert_eq!(done.stdout, "begun\n");
        assert!(started.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn a_stopped_run_may_clean_up() {
        let stop = AtomicBool::new(false);
        let done = thread::scope(|scope| {
            scope.spawn(|| {
                thread::sleep(Duration::from_millis(200));
                stop.store(true, Ordering::Relaxed);
            });
            shell(
                "trap 'echo cleaned; exit 1' TERM; while :; do sleep 0.05; done",
                Duration::from_secs(20),
                &stop,
            )
        });

        assert_eq!(done.ending, GitEnding::Stopped);
        assert_eq!(done.stdout, "cleaned\n");
    }
}
