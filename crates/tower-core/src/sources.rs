//! What a session took from the web and the files that came of it (spec 0029): its searches,
//! the pages it fetched, what it downloaded and what it made of that.
//!
//! Read from the transcripts of the session and its subagents. Searches and pages are what
//! Claude Code recorded about them. Files come from the command lines of Bash calls
//! ([`commands`]), as Claude Code names no file a command writes outside the repository, and
//! from what `WebFetch` put aside. Whatever is not certain is left out: a gap is better than
//! a wrong origin. Reading never fails.

mod calls;
mod commands;
mod web;

use std::path::{Path, PathBuf};

use serde::Serialize;
use specta::Type;

use crate::file_system::{FileInfo, FileSystem};
use crate::pdf::{self, PDF_LIMIT};
use calls::{Call, calls};
use commands::{From, Made, Output, Step, Surroundings};

/// From how many files of one step on they are one entry (QD5).
const GROUP_SIZE: usize = 3;
/// How long after a fetch Claude Code may have put its file aside.
const SAVED_WITHIN_MILLIS: u64 = 120_000;
/// How far an origin is followed back.
const LONGEST_ORIGIN: usize = 20;
/// The tools whose calls say something about sources.
const TOOLS: [&str; 3] = ["WebSearch", "WebFetch", "Bash"];

/// Everything a session took from the web, downloaded and made of it, each in the order it
/// happened.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SessionSources {
    pub searches: Vec<WebSearch>,
    pub pages: Vec<WebPage>,
    /// Files that came from the web.
    pub downloads: Vec<SourceFile>,
    /// Files made of other files.
    pub derived: Vec<SourceFile>,
}

/// The subagent that did something, if it was not the session itself.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Subagent {
    /// The call of the session that started it.
    pub tool_id: String,
    /// What the session asked it to do, in a few words.
    pub description: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WebSearch {
    pub tool_id: String,
    pub agent: Option<Subagent>,
    pub at_seconds: Option<u32>,
    pub query: String,
    pub hits: Vec<WebHit>,
    /// Why the search failed, if it did.
    pub failed: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WebHit {
    pub title: String,
    pub url: String,
    /// The page was fetched, too.
    pub fetched: bool,
}

/// A page that was fetched once or more.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WebPage {
    pub url: String,
    /// The title of a search hit for it, else the first line of its text. `None` if neither
    /// gives one.
    pub title: Option<String>,
    pub fetches: Vec<PageFetch>,
    /// Where Claude Code put the page aside as a file, for a PDF or a picture.
    pub saved: Option<String>,
    /// Every fetch of it failed.
    pub failed: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PageFetch {
    pub tool_id: String,
    pub agent: Option<Subagent>,
    pub at_seconds: Option<u32>,
    /// What came back, as far as Claude Code says.
    pub answer: Option<PageAnswer>,
    /// Why the fetch failed, if it did.
    pub failed: Option<String>,
}

/// What a server sent for a page.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PageAnswer {
    /// Like `HTTP 200 OK`.
    pub status: String,
    /// The kind of content as people name it, like `HTML`. Empty if unknown.
    pub content: String,
    /// How long its text is.
    pub characters: Option<u32>,
}

/// A file that was downloaded or made, or several alike that one step made (QD5).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SourceFile {
    /// One file, or the files of a group in the order of their names.
    pub files: Vec<FileState>,
    /// What made it, like `curl` or `WebFetch`.
    pub program: String,
    pub tool_id: String,
    pub agent: Option<Subagent>,
    pub at_seconds: Option<u32>,
    pub place: FilePlace,
    /// Where it came from, from the start up to what it was made of directly.
    pub origin: Vec<OriginLink>,
    /// The files made of it, by the path of their first file.
    pub made_from_it: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FileState {
    pub path: String,
    /// How large it is now. `None` if it is not there any more.
    pub bytes: Option<u32>,
}

/// Where a file lies.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum FilePlace {
    /// In a folder for temporary files: it may be gone after the next restart.
    Temporary,
    /// In the folder of the session.
    Project,
    Elsewhere,
}

/// One step of where a file came from.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct OriginLink {
    pub kind: OriginKind,
    /// The address of the page, or the path of the file.
    pub target: String,
    /// What made this file, like `curl`. Empty for a page and for a file Tower knows no
    /// origin of.
    pub program: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum OriginKind {
    /// A page on the web.
    Page,
    /// A file among the sources.
    File,
    /// A file that was there before, like a PDF in the downloads.
    Outside,
}

/// One transcript and who wrote it.
pub(crate) struct Transcript {
    pub agent: Option<Subagent>,
    pub text: String,
}

/// A file `WebFetch` put aside, and when (from its name).
pub(crate) struct SavedFetch {
    pub path: PathBuf,
    pub at_millis: u64,
}

/// Where the session works and where temporary files lie.
pub(crate) struct Places {
    pub folder: PathBuf,
    pub home: Option<PathBuf>,
    pub temporary: Vec<PathBuf>,
}

/// The sources of a session.
pub(crate) fn sources(
    transcripts: &[Transcript],
    saved: &[SavedFetch],
    places: &Places,
    file_system: &dyn FileSystem,
) -> SessionSources {
    let mut events: Vec<(Option<&Subagent>, Call)> = transcripts
        .iter()
        .flat_map(|transcript| {
            calls(&transcript.text, &TOOLS)
                .into_iter()
                .map(|call| (transcript.agent.as_ref(), call))
        })
        .collect();
    // Stable, so calls of the same moment keep their order.
    events.sort_by_key(|(_, call)| call.at_millis.unwrap_or(0));

    let mut reader = Reader {
        places,
        file_system,
        searches: Vec::new(),
        pages: Vec::new(),
        found: Vec::new(),
    };
    for (agent, call) in &events {
        match call.name.as_str() {
            "WebSearch" => reader.searches.push(web::search(call, *agent)),
            "WebFetch" => reader.fetched(call, *agent),
            _ => reader.ran(call, *agent),
        }
    }
    for file in saved {
        reader.put_aside(file, &events);
    }

    reader.finish()
}

/// What Claude got from the call with this id. `None` if no transcript has it.
pub(crate) fn received(transcripts: &[Transcript], tool_id: &str) -> Option<String> {
    transcripts
        .iter()
        .flat_map(|transcript| calls(&transcript.text, &TOOLS))
        .find(|call| call.id == tool_id)
        .map(|call| call.output)
}

/// A file or group of files as it is found, before it is told about.
struct Found {
    paths: Vec<PathBuf>,
    program: String,
    tool_id: String,
    agent: Option<Subagent>,
    at_millis: Option<u64>,
    from: From,
}

struct Reader<'a> {
    places: &'a Places,
    file_system: &'a dyn FileSystem,
    searches: Vec<WebSearch>,
    pages: Vec<WebPage>,
    found: Vec<Found>,
}

impl Reader<'_> {
    fn fetched(&mut self, call: &Call, agent: Option<&Subagent>) {
        let Some(fetched) = web::fetch(call, agent) else {
            return;
        };

        let known = self.pages.iter().position(|page| page.url == fetched.url);
        let index = known.unwrap_or(self.pages.len());
        if known.is_none() {
            self.pages.push(WebPage {
                url: fetched.url,
                title: None,
                fetches: Vec::new(),
                saved: None,
                failed: false,
            });
        }
        let page = &mut self.pages[index];
        if page.title.is_none() {
            page.title = fetched.title;
        }
        page.fetches.push(fetched.fetch);
    }

    /// Notes what the command of a Bash call downloaded or made.
    fn ran(&mut self, call: &Call, agent: Option<&Subagent>) {
        let Some(command) = call.input["command"].as_str() else {
            return;
        };
        let surroundings = Surroundings {
            folder: &self.places.folder,
            home: self.places.home.as_deref(),
            output: &call.output,
        };

        // The steps of one program in a row, like those of a loop, are one step: what they
        // made may be a group.
        let mut merged: Vec<Step> = Vec::new();
        for step in commands::steps(command, &surroundings) {
            match merged.last_mut() {
                Some(last) if last.program == step.program => last.made.extend(step.made),
                _ => merged.push(step),
            }
        }
        for step in &merged {
            self.took_step(step, call, agent);
        }
    }

    fn took_step(&mut self, step: &Step, call: &Call, agent: Option<&Subagent>) {
        let is_copy = matches!(step.program.as_str(), "cp" | "mv");
        let mut made: Vec<(PathBuf, From)> = step
            .made
            .iter()
            .flat_map(|made| self.files_of(made))
            // A failed command counts for what it left behind.
            .filter(|(path, _)| !call.failed || self.size(path).is_some())
            // Of copies only those of sources count; Tower does not follow every `cp`.
            .filter(|(_, from)| {
                !is_copy || matches!(from, From::File(source) if self.is_known(source))
            })
            .collect();
        // A file the step names twice, like `curl -o a … ; curl -o a …`, is one file: the last
        // time counts, as between steps.
        let mut seen: Vec<PathBuf> = Vec::new();
        made.reverse();
        made.retain(|(path, _)| {
            let first = !seen.contains(path);
            seen.push(path.clone());
            first
        });
        made.reverse();
        if made.is_empty() {
            return;
        }

        // A file made again counts for its last step (QL6).
        for (path, _) in &made {
            for found in &mut self.found {
                found.paths.retain(|known| known != path);
            }
        }
        self.found.retain(|found| !found.paths.is_empty());

        let entry = |paths: Vec<PathBuf>, from: From| Found {
            paths,
            program: step.program.clone(),
            tool_id: call.id.clone(),
            agent: agent.cloned(),
            at_millis: call.at_millis,
            from,
        };
        if is_group(&made) {
            let from = made[0].1.clone();
            let mut paths: Vec<PathBuf> = made.into_iter().map(|(path, _)| path).collect();
            paths.sort();
            self.found.push(entry(paths, from));
        } else {
            for (path, from) in made {
                self.found.push(entry(vec![path], from));
            }
        }
    }

    /// The files one thing a program made stands for.
    fn files_of(&self, made: &Made) -> Vec<(PathBuf, From)> {
        let paths = match &made.output {
            Output::File(path) => vec![path.clone()],
            Output::FileOrInFolder { to, name } => {
                if self.file_system.is_folder(to) {
                    vec![to.join(name)]
                } else {
                    vec![to.clone()]
                }
            }
            Output::EmbeddedIn { folder, pdf } => self
                .file_system
                .read_bytes(pdf, PDF_LIMIT)
                .ok()
                .flatten()
                .map_or_default(|bytes| pdf::facts(&bytes).files)
                .into_iter()
                .map(|file| folder.join(file.name))
                .collect(),
            Output::Prefixed(root) => self.prefixed(root),
        };

        paths
            .into_iter()
            .map(|path| (path, made.from.clone()))
            .collect()
    }

    fn prefixed(&self, root: &Path) -> Vec<PathBuf> {
        let (Some(folder), Some(name)) = (root.parent(), root.file_name()) else {
            return Vec::new();
        };
        let start = format!("{}-", name.to_string_lossy());
        let mut paths: Vec<PathBuf> = self
            .file_system
            .list_files(folder)
            .unwrap_or_default()
            .into_iter()
            .filter(|file| file.name.starts_with(&start))
            .map(|file| folder.join(file.name))
            .collect();
        paths.sort();

        paths
    }

    fn is_known(&self, path: &Path) -> bool {
        self.found
            .iter()
            .any(|found| found.paths.iter().any(|known| known == path))
    }

    /// Notes a file `WebFetch` put aside, for the fetch it belongs to: the last one before
    /// the file was written.
    fn put_aside(&mut self, file: &SavedFetch, events: &[(Option<&Subagent>, Call)]) {
        let fetch = events
            .iter()
            .filter(|(_, call)| call.name == "WebFetch")
            .filter(|(_, call)| {
                call.at_millis.is_some_and(|at| {
                    at <= file.at_millis && file.at_millis - at <= SAVED_WITHIN_MILLIS
                })
            })
            .max_by_key(|(_, call)| call.at_millis);
        let Some((agent, call)) = fetch else {
            return;
        };
        let Some(url) = call.input["url"].as_str() else {
            return;
        };

        let path = file.path.to_string_lossy().into_owned();
        if let Some(page) = self.pages.iter_mut().find(|page| page.url == url) {
            page.saved = Some(path);
        }
        self.found.push(Found {
            paths: vec![file.path.clone()],
            program: "WebFetch".to_string(),
            tool_id: call.id.clone(),
            agent: agent.cloned(),
            at_millis: call.at_millis,
            from: From::Address(url.to_string()),
        });
    }

    fn finish(mut self) -> SessionSources {
        for page in &mut self.pages {
            page.failed = page.fetches.iter().all(|fetch| fetch.failed.is_some());
        }
        let fetched: Vec<&str> = self.pages.iter().map(|page| page.url.as_str()).collect();
        for hit in self.searches.iter_mut().flat_map(|search| &mut search.hits) {
            hit.fetched = fetched.contains(&hit.url.as_str());
        }
        for page in &mut self.pages {
            if let Some(hit) = self
                .searches
                .iter()
                .flat_map(|search| &search.hits)
                .find(|hit| hit.url == page.url)
            {
                page.title = Some(hit.title.clone());
            }
        }

        self.found.sort_by_key(|found| found.at_millis.unwrap_or(0));
        let mut downloads = Vec::new();
        let mut derived = Vec::new();
        for found in &self.found {
            let file = self.told(found);
            match found.from {
                From::Address(_) => downloads.push(file),
                From::File(_) => derived.push(file),
            }
        }

        SessionSources {
            searches: self.searches,
            pages: self.pages,
            downloads,
            derived,
        }
    }

    fn told(&self, found: &Found) -> SourceFile {
        let first = &found.paths[0];

        SourceFile {
            files: found
                .paths
                .iter()
                .map(|path| FileState {
                    path: path.to_string_lossy().into_owned(),
                    bytes: self.size(path),
                })
                .collect(),
            program: found.program.clone(),
            tool_id: found.tool_id.clone(),
            agent: found.agent.clone(),
            at_seconds: found
                .at_millis
                .and_then(|millis| u32::try_from(millis / 1_000).ok()),
            place: self.place(first),
            origin: self.origin(found),
            made_from_it: self
                .found
                .iter()
                .filter(|other| {
                    matches!(&other.from, From::File(source) if found.paths.contains(source))
                })
                .map(|other| other.paths[0].to_string_lossy().into_owned())
                .collect(),
        }
    }

    /// Where the file came from, followed back through the sources.
    fn origin(&self, found: &Found) -> Vec<OriginLink> {
        let mut links = Vec::new();
        let mut from = &found.from;

        while links.len() < LONGEST_ORIGIN {
            let source = match from {
                From::Address(url) => {
                    links.push(OriginLink {
                        kind: OriginKind::Page,
                        target: url.clone(),
                        program: String::new(),
                    });
                    break;
                }
                From::File(source) => source,
            };
            let target = source.to_string_lossy().into_owned();
            let Some(earlier) = self
                .found
                .iter()
                .find(|other| other.paths.contains(source))
                .filter(|earlier| !std::ptr::eq(*earlier, found))
            else {
                links.push(OriginLink {
                    kind: OriginKind::Outside,
                    target,
                    program: String::new(),
                });
                break;
            };

            links.push(OriginLink {
                kind: OriginKind::File,
                target,
                program: earlier.program.clone(),
            });
            from = &earlier.from;
        }

        links.reverse();
        links
    }

    fn place(&self, path: &Path) -> FilePlace {
        if self
            .places
            .temporary
            .iter()
            .any(|folder| path.starts_with(folder))
        {
            FilePlace::Temporary
        } else if path.starts_with(&self.places.folder) {
            FilePlace::Project
        } else {
            FilePlace::Elsewhere
        }
    }

    /// How large the file is now, or `None` if it is not there.
    fn size(&self, path: &Path) -> Option<u32> {
        let (folder, name) = (path.parent()?, path.file_name()?.to_string_lossy());
        let files: Vec<FileInfo> = self.file_system.list_files(folder).ok()?;
        let file = files.into_iter().find(|file| file.name == name)?;

        Some(u32::try_from(file.bytes).unwrap_or(u32::MAX))
    }
}

/// Whether the files one step made are many alike: in one folder, of one kind.
fn is_group(made: &[(PathBuf, From)]) -> bool {
    let Some((first, _)) = made.first() else {
        return false;
    };

    made.len() >= GROUP_SIZE
        && made.iter().all(|(path, _)| {
            path.parent() == first.parent() && path.extension() == first.extension()
        })
}

#[cfg(test)]
mod tests;
