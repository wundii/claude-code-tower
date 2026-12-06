//! How much memory Tower uses: its own process and the processes it started, such as those
//! of the web view, which hold most of it. Read from `/proc`, so Linux only; elsewhere it is
//! not known.
//!
//! The parts are simply added, so memory that several of the processes share counts more than
//! once: the number is a little too high, never too low.

use std::path::PathBuf;

use crate::file_system::FileSystem;

/// How deep the processes are followed. Tower's own tree is two deep; the limit only keeps a
/// broken `/proc` from sending the search in circles.
const DEPTH: u8 = 6;

/// The memory the process and the processes it started hold, in megabytes. `None` if the
/// system does not say.
pub fn used_megabytes(file_system: &dyn FileSystem, process_id: u32) -> Option<u32> {
    let kilobytes = used_kilobytes(file_system, process_id, DEPTH)?;

    u32::try_from(kilobytes / 1024).ok()
}

fn used_kilobytes(file_system: &dyn FileSystem, process_id: u32, depth: u8) -> Option<u64> {
    let folder = PathBuf::from(format!("/proc/{process_id}"));
    let status = file_system.read_text(&folder.join("status")).ok()??;
    let own = resident_kilobytes(&status)?;
    if depth == 0 {
        return Some(own);
    }

    // The kernel lists the processes a thread started; those of the main thread are the ones
    // Tower's window starts.
    let children = file_system
        .read_text(&folder.join(format!("task/{process_id}/children")))
        .ok()
        .flatten()
        .unwrap_or_default();
    let started: u64 = children
        .split_whitespace()
        .filter_map(|child| child.parse().ok())
        // A process that ended in the meantime simply does not count.
        .filter_map(|child| used_kilobytes(file_system, child, depth - 1))
        .sum();

    Some(own + started)
}

/// The line `VmRSS:    123456 kB` of a process's status.
fn resident_kilobytes(status: &str) -> Option<u64> {
    status
        .lines()
        .find_map(|line| line.strip_prefix("VmRSS:"))?
        .split_whitespace()
        .next()?
        .parse()
        .ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::file_system::MemoryFileSystem;

    fn process(files: &MemoryFileSystem, id: u32, kilobytes: u64, children: &str) {
        files.add_file(
            format!("/proc/{id}/status"),
            &format!("Name:\ttower\nVmRSS:\t  {kilobytes} kB\nThreads:\t4\n"),
        );
        files.add_file(format!("/proc/{id}/task/{id}/children"), children);
    }

    #[test]
    fn says_what_the_process_itself_holds() {
        let files = MemoryFileSystem::new();
        process(&files, 10, 50 * 1024, "");

        assert_eq!(used_megabytes(&files, 10), Some(50));
    }

    #[test]
    fn adds_the_processes_it_started_and_those_they_started() {
        let files = MemoryFileSystem::new();
        process(&files, 10, 50 * 1024, "11 12 ");
        process(&files, 11, 200 * 1024, "13");
        process(&files, 12, 30 * 1024, "");
        process(&files, 13, 20 * 1024, "");

        assert_eq!(used_megabytes(&files, 10), Some(300));
    }

    #[test]
    fn a_started_process_that_is_gone_does_not_count() {
        let files = MemoryFileSystem::new();
        process(&files, 10, 50 * 1024, "11");

        assert_eq!(used_megabytes(&files, 10), Some(50));
    }

    #[test]
    fn is_not_known_where_the_system_does_not_say() {
        let files = MemoryFileSystem::new();

        assert_eq!(used_megabytes(&files, 10), None);
    }
}
