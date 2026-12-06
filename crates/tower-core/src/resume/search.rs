//! The search over the transcripts of all sessions (umfang.md, "Globale Suche").
//!
//! It looks for a text in what the user wrote, in what Claude answered, in the titles of the
//! sessions and, if asked, in the tool calls. Case does not matter. There is no index: every
//! search reads the transcripts again, the newest session first, and stops when it has
//! enough hits.

use std::collections::HashSet;
use std::ops::Range;
use std::path::{Path, PathBuf};

use serde::Serialize;
use serde_json::Value;
use specta::Type;

use super::{ResumableSession, ResumableSessions, transcript_summary};
use crate::conversation::tool_summary;
use crate::timeline::time;

/// How many hits a search gives at most.
pub const MOST_HITS: usize = 200;

/// How many hits of one session are given. One long session must not push out all others.
const MOST_HITS_PER_SESSION: usize = 20;

/// A text shorter than this is not searched for: it would be found nearly everywhere.
const SHORTEST_QUERY: usize = 2;

/// How much of a transcript is searched, counted from its end. Transcripts grow to many
/// megabytes, most of it output of tools; a search has to stay quick.
const TRANSCRIPT_BYTES: u64 = 8 * 1024 * 1024;

/// How many characters of the text before and after a hit are given with it.
const EXCERPT_BEFORE: usize = 60;
const EXCERPT_AFTER: usize = 140;

/// Whose words a hit was found in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum Speaker {
    /// A message the user wrote.
    You,
    /// A text of Claude's answer.
    Claude,
    /// A tool call: the tool's name and the main thing of its input.
    Tool,
    /// The title of the session.
    Title,
}

/// One place the text was found, with some of the text around it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub who: Speaker,
    /// When it was said, in seconds since 1970, if the transcript tells.
    pub at_seconds: Option<u32>,
    /// The text right before the found text, on one line. Starts with `…` if it was cut.
    pub before: String,
    /// The found text as it is written there.
    pub found: String,
    /// The text right after the found text, on one line. Ends with `…` if it was cut.
    pub after: String,
}

/// The hits of one session.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SessionHits {
    /// The project folder the session works in.
    pub project_path: String,
    /// The account whose folder holds the transcript.
    pub account: String,
    pub session_id: String,
    pub title: String,
    /// When the session was last active, in seconds since 1970.
    pub last_active_seconds: u32,
    /// The newest hits first; a hit in the title stands before them.
    pub hits: Vec<SearchHit>,
    /// How many more hits the session has that are not given.
    pub hidden: u32,
    /// The session is running outside Tower right now and cannot be taken up.
    pub running_outside: bool,
}

/// What a search found: the sessions with hits, the most recently active first.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub sessions: Vec<SessionHits>,
    /// There are more hits than the `MOST_HITS` that are given.
    pub more: bool,
    /// The text was too short to search for it.
    pub too_short: bool,
}

/// The text that is searched for, prepared once for all transcripts.
struct Needle {
    /// In lower case.
    text: String,
    /// In lower case, as it stands inside a line of JSON: quotes and line breaks escaped.
    in_json: String,
    with_tools: bool,
}

impl Needle {
    /// `None` if the text is too short to search for.
    fn of(text: &str, with_tools: bool) -> Option<Self> {
        let text = text.trim().to_lowercase();
        if text.chars().count() < SHORTEST_QUERY {
            return None;
        }

        let quoted = serde_json::to_string(&text).ok()?;
        let in_json = quoted[1..quoted.len() - 1].to_string();

        Some(Self {
            text,
            in_json,
            with_tools,
        })
    }
}

/// A session whose transcript is to be searched.
struct Candidate {
    project: PathBuf,
    account: String,
    transcript: PathBuf,
    session: ResumableSession,
}

impl ResumableSessions {
    /// Looks for the text in the sessions of all the given project folders, on all accounts,
    /// whether the sessions are open in Tower or not. With `with_tools` the tool calls are
    /// searched, too. A text of less than two characters finds nothing.
    pub fn search(&self, projects: &[PathBuf], text: &str, with_tools: bool) -> SearchResult {
        let Some(needle) = Needle::of(text, with_tools) else {
            return SearchResult {
                too_short: true,
                ..SearchResult::default()
            };
        };

        let mut result = SearchResult::default();
        let mut given = 0;
        for candidate in self.candidates(projects) {
            let mut hits = self.hits_of(&candidate, &needle);
            if hits.is_empty() {
                continue;
            }
            // Enough hits are given already, and here is one more.
            if given == MOST_HITS {
                result.more = true;
                break;
            }

            let found = hits.len();
            hits.truncate(MOST_HITS_PER_SESSION);
            if given + hits.len() > MOST_HITS {
                hits.truncate(MOST_HITS - given);
                result.more = true;
            }
            given += hits.len();

            result.sessions.push(SessionHits {
                project_path: candidate.project.to_string_lossy().into_owned(),
                account: candidate.account,
                session_id: candidate.session.session_id,
                title: candidate.session.title,
                last_active_seconds: candidate.session.last_active_seconds,
                running_outside: candidate.session.running_outside,
                hidden: u32::try_from(found - hits.len()).unwrap_or(u32::MAX),
                hits,
            });
        }

        result
    }

    /// All sessions of the project folders, the most recently active first.
    fn candidates(&self, projects: &[PathBuf]) -> Vec<Candidate> {
        // A config folder that was copied to make an account holds the same sessions again.
        // Each session counts once, for the first account that has it.
        let mut seen = HashSet::new();
        let mut candidates = Vec::new();
        for project in projects {
            for account in self.accounts.list() {
                let transcripts = self.for_account(&account.name);
                let folder = transcripts.transcript_folder(project);
                for session in transcripts.list(project, &seen) {
                    seen.insert(session.session_id.clone());
                    candidates.push(Candidate {
                        project: project.clone(),
                        account: account.name.clone(),
                        transcript: folder.join(format!("{}.jsonl", session.session_id)),
                        session,
                    });
                }
            }
        }
        // Stable, so sessions of the same second keep the order of their projects.
        candidates
            .sort_by_key(|candidate| std::cmp::Reverse(candidate.session.last_active_seconds));

        candidates
    }

    /// All hits of a session: one in its title first, then those of its transcript, the
    /// newest first.
    fn hits_of(&self, candidate: &Candidate, needle: &Needle) -> Vec<SearchHit> {
        let mut hits: Vec<SearchHit> =
            hit_in(Speaker::Title, None, &candidate.session.title, needle)
                .into_iter()
                .collect();
        hits.extend(self.hits_in_transcript(&candidate.transcript, needle));

        hits
    }

    /// The hits in a transcript, the newest first. None if it cannot be read.
    fn hits_in_transcript(&self, transcript: &Path, needle: &Needle) -> Vec<SearchHit> {
        let Ok(text) = self.file_system.read_end(transcript, TRANSCRIPT_BYTES) else {
            return Vec::new();
        };

        let mut hits: Vec<SearchHit> = text
            .lines()
            // Most lines are long and hold nothing: they are not even read as JSON.
            .filter(|line| contains_ignoring_case(line, &needle.in_json))
            .flat_map(|line| hits_in_line(line, needle))
            .collect();
        hits.reverse();

        hits
    }
}

/// The hits in one line of a transcript: a message of the user, or what Claude wrote and
/// which tools it called. Lines of subagents are left out.
fn hits_in_line(line: &str, needle: &Needle) -> Vec<SearchHit> {
    let Ok(entry) = serde_json::from_str::<Value>(line) else {
        return Vec::new();
    };
    if entry["isSidechain"] == true {
        return Vec::new();
    }
    let at_seconds = entry["timestamp"]
        .as_str()
        .and_then(time::seconds_since_1970);

    match entry["type"].as_str() {
        Some("user") => transcript_summary::own_message_of_line(line)
            .and_then(|text| hit_in(Speaker::You, at_seconds, &text, needle))
            .into_iter()
            .collect(),
        Some("assistant") => entry["message"]["content"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|block| hit_in_block(block, at_seconds, needle))
            .collect(),
        _ => Vec::new(),
    }
}

/// The hit in one block of an answer: a text, or a tool call if those are searched. A tool
/// call is its name and the main thing of its input, as the conversation shows it.
fn hit_in_block(block: &Value, at_seconds: Option<u32>, needle: &Needle) -> Option<SearchHit> {
    match block["type"].as_str()? {
        "text" => hit_in(Speaker::Claude, at_seconds, block["text"].as_str()?, needle),
        "tool_use" if needle.with_tools => {
            let name = block["name"].as_str()?;
            let call = format!("{name} {}", tool_summary(&block["input"]));

            hit_in(Speaker::Tool, at_seconds, &call, needle)
        }
        _ => None,
    }
}

/// The first place the needle stands in the text, with the text around it.
fn hit_in(who: Speaker, at_seconds: Option<u32>, text: &str, needle: &Needle) -> Option<SearchHit> {
    let place = find_ignoring_case(text, &needle.text)?;

    Some(SearchHit {
        who,
        at_seconds,
        before: end_of(&text[..place.start], EXCERPT_BEFORE),
        found: one_line(&text[place.clone()]),
        after: start_of(&text[place.end..], EXCERPT_AFTER),
    })
}

/// Whether the needle, given in lower case, is in the text. Case does not matter.
fn contains_ignoring_case(text: &str, needle: &str) -> bool {
    if !needle.is_ascii() {
        return text.to_lowercase().contains(needle);
    }

    // The usual case, without a copy of the text: transcripts are large.
    let needle = needle.as_bytes();
    let Some(first) = needle.first() else {
        return true;
    };
    text.as_bytes()
        .windows(needle.len())
        .any(|window| window[0].eq_ignore_ascii_case(first) && window.eq_ignore_ascii_case(needle))
}

/// Where the needle, given in lower case, stands first in the text. Case does not matter.
fn find_ignoring_case(text: &str, needle: &str) -> Option<Range<usize>> {
    text.char_indices().find_map(|(start, _)| {
        let length = length_of_match(&text[start..], needle)?;

        Some(start..start + length)
    })
}

/// How many bytes at the start of the text are the needle, if the text starts with it.
fn length_of_match(text: &str, needle: &str) -> Option<usize> {
    let mut wanted = needle.chars();
    let mut next = wanted.next();

    for (index, character) in text.char_indices() {
        if next.is_none() {
            return Some(index);
        }
        // One character can become several in lower case.
        for lower in character.to_lowercase() {
            match next {
                Some(expected) if expected == lower => next = wanted.next(),
                Some(_) => return None,
                None => {}
            }
        }
    }

    next.is_none().then_some(text.len())
}

/// The text on one line: every run of spaces and line breaks becomes one space.
fn one_line(text: &str) -> String {
    let mut line = String::with_capacity(text.len());
    let mut in_space = false;
    for character in text.chars() {
        if character.is_whitespace() {
            if !in_space {
                line.push(' ');
            }
            in_space = true;
        } else {
            line.push(character);
            in_space = false;
        }
    }

    line
}

/// The last `length` characters of the text, on one line.
fn end_of(text: &str, length: usize) -> String {
    let line = one_line(text);
    let line = line.trim_start();
    let count = line.chars().count();
    if count <= length {
        return line.to_string();
    }

    let kept: String = line.chars().skip(count - length).collect();
    // The cut usually goes through a word: what is left of it only disturbs.
    let whole_words = match kept.split_once(' ') {
        Some((_, rest)) if !rest.trim().is_empty() => rest,
        _ => kept.as_str(),
    };
    format!("…{}", whole_words.trim_start())
}

/// The first `length` characters of the text, on one line.
fn start_of(text: &str, length: usize) -> String {
    let line = one_line(text);
    let line = line.trim_end();
    if line.chars().count() <= length {
        return line.to_string();
    }

    let kept: String = line.chars().take(length).collect();
    let whole_words = match kept.rsplit_once(' ') {
        Some((rest, _)) if !rest.trim().is_empty() => rest,
        _ => kept.as_str(),
    };
    format!("{}…", whole_words.trim_end())
}

#[cfg(test)]
mod tests {
    use std::fmt::Write as _;
    use std::sync::Arc;
    use std::time::{Duration, SystemTime};

    use serde_json::json;

    use super::*;
    use crate::accounts::Accounts;
    use crate::file_system::MemoryFileSystem;
    use crate::running_sessions::FixedRunningSessions;

    const TOWER: &str = "/home/me/.claude/projects/-work-tower";
    const SHOP: &str = "/home/me/.claude/projects/-work-shop";

    fn at(seconds: u64) -> SystemTime {
        SystemTime::UNIX_EPOCH + Duration::from_secs(seconds)
    }

    fn title(text: &str) -> String {
        json!({"type": "ai-title", "aiTitle": text}).to_string()
    }

    fn you(text: &str, timestamp: &str) -> String {
        json!({"type": "user", "timestamp": timestamp, "message": {"content": text}}).to_string()
    }

    fn claude(text: &str, timestamp: &str) -> String {
        json!({"type": "assistant", "timestamp": timestamp,
            "message": {"content": [{"type": "text", "text": text}]}})
        .to_string()
    }

    fn tool(name: &str, command: &str) -> String {
        json!({"type": "assistant", "message": {"content": [
            {"type": "tool_use", "id": "t1", "name": name, "input": {"command": command}}]}})
        .to_string()
    }

    fn sessions(files: &Arc<MemoryFileSystem>) -> ResumableSessions {
        ResumableSessions::new(
            files.clone(),
            Arc::new(FixedRunningSessions::default()),
            PathBuf::from("/home/me/.claude"),
        )
    }

    fn projects() -> Vec<PathBuf> {
        vec![PathBuf::from("/work/tower"), PathBuf::from("/work/shop")]
    }

    fn search(files: &Arc<MemoryFileSystem>, text: &str) -> SearchResult {
        sessions(files).search(&projects(), text, false)
    }

    #[test]
    fn finds_the_text_in_messages_of_the_user_and_of_claude_whatever_the_case() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file_modified(
            format!("{TOWER}/aaa.jsonl"),
            &[
                title("Side bar"),
                you(
                    "Please sort the PROJECTS by name",
                    "2026-12-06T10:00:00.000Z",
                ),
                claude("I sorted the projects.", "2026-12-06T10:00:05.000Z"),
                claude("Nothing about it here.", "2026-12-06T10:00:09.000Z"),
            ]
            .join("\n"),
            at(500),
        );

        let result = search(&files, "Projects");

        assert!(!result.more);
        assert_eq!(result.sessions.len(), 1);
        let session = &result.sessions[0];
        assert_eq!(session.project_path, "/work/tower");
        assert_eq!(session.account, "main");
        assert_eq!(session.session_id, "aaa");
        assert_eq!(session.title, "Side bar");
        assert_eq!(session.last_active_seconds, 500);
        assert_eq!(session.hidden, 0);
        assert!(!session.running_outside);
        // The newest first.
        assert_eq!(
            session.hits,
            [
                SearchHit {
                    who: Speaker::Claude,
                    at_seconds: Some(1_796_551_205),
                    before: "I sorted the ".to_string(),
                    found: "projects".to_string(),
                    after: ".".to_string(),
                },
                SearchHit {
                    who: Speaker::You,
                    at_seconds: Some(1_796_551_200),
                    before: "Please sort the ".to_string(),
                    found: "PROJECTS".to_string(),
                    after: " by name".to_string(),
                },
            ]
        );
    }

    #[test]
    fn a_hit_in_the_title_stands_first() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(
            format!("{TOWER}/aaa.jsonl"),
            &[
                title("Limits of the accounts"),
                you("show the limits", "2026-12-06T10:00:00.000Z"),
            ]
            .join("\n"),
        );

        let hits = &search(&files, "limits").sessions[0].hits;

        assert_eq!(hits.len(), 2);
        assert_eq!(hits[0].who, Speaker::Title);
        assert_eq!(hits[0].at_seconds, None);
        assert_eq!(hits[0].found, "Limits");
        assert_eq!(hits[0].after, " of the accounts");
        assert_eq!(hits[1].who, Speaker::You);
    }

    #[test]
    fn the_name_the_user_gave_a_session_is_its_title() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(format!("{TOWER}/aaa.jsonl"), &title("Something else"));
        let sessions = sessions(&files);
        sessions.rename("aaa", "My refactoring");

        let result = sessions.search(&projects(), "refactoring", false);

        assert_eq!(result.sessions[0].title, "My refactoring");
        assert_eq!(result.sessions[0].hits[0].who, Speaker::Title);
    }

    #[test]
    fn sessions_are_given_the_most_recently_active_first_over_all_projects() {
        let files = Arc::new(MemoryFileSystem::new());
        for (folder, id, seconds) in [(TOWER, "old", 100), (SHOP, "new", 300), (TOWER, "mid", 200)]
        {
            files.add_file_modified(
                format!("{folder}/{id}.jsonl"),
                &you("deploy it", "2026-12-06T10:00:00.000Z"),
                at(seconds),
            );
        }

        let found: Vec<(String, String)> = search(&files, "deploy")
            .sessions
            .into_iter()
            .map(|session| (session.project_path, session.session_id))
            .collect();

        assert_eq!(
            found,
            [
                ("/work/shop".to_string(), "new".to_string()),
                ("/work/tower".to_string(), "mid".to_string()),
                ("/work/tower".to_string(), "old".to_string()),
            ]
        );
    }

    #[test]
    fn tool_calls_are_searched_only_if_asked() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(
            format!("{TOWER}/aaa.jsonl"),
            &[title("Stash"), tool("Bash", "git stash push -m wip")].join("\n"),
        );
        let sessions = sessions(&files);

        let without = sessions.search(&projects(), "stash push", false);
        let with = sessions.search(&projects(), "stash push", true);
        let by_name = sessions.search(&projects(), "BASH", true);

        assert_eq!(without.sessions, []);
        let hit = &with.sessions[0].hits[0];
        assert_eq!(hit.who, Speaker::Tool);
        assert_eq!(
            (hit.before.as_str(), hit.found.as_str(), hit.after.as_str()),
            ("Bash git ", "stash push", " -m wip")
        );
        assert_eq!(by_name.sessions[0].hits[0].found, "Bash");
    }

    #[test]
    fn leaves_out_subagents_tool_results_and_what_claude_code_inserted() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(
            format!("{TOWER}/aaa.jsonl"),
            &[
                title("Session"),
                json!({"type": "assistant", "isSidechain": true, "message": {"content": [
                    {"type": "text", "text": "needle of a subagent"}]}})
                .to_string(),
                json!({"type": "user", "isSidechain": true, "message": {"content": "needle"}})
                    .to_string(),
                json!({"type": "user", "isMeta": true, "message": {"content": "needle"}})
                    .to_string(),
                json!({"type": "user", "message": {"content": [
                    {"type": "tool_result", "tool_use_id": "t1", "content": "needle"}]}})
                .to_string(),
                json!({"type": "user", "message": {"content": "<command-name>needle</command-name>"}})
                    .to_string(),
                json!({"type": "last-prompt", "lastPrompt": "needle"}).to_string(),
                "needle in a line that is cut off".to_string(),
            ]
            .join("\n"),
        );

        assert_eq!(search(&files, "needle").sessions, []);
    }

    #[test]
    fn finds_a_text_with_quotes_line_breaks_and_umlauts() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(
            format!("{TOWER}/aaa.jsonl"),
            &[
                title("Session"),
                you(
                    "Sag \"Hallo\"\nund ÄNDERE die Größe",
                    "2026-12-06T10:00:00.000Z",
                ),
            ]
            .join("\n"),
        );

        let quoted = &search(&files, "\"hallo\"\nund").sessions[0].hits[0];
        let umlaut = &search(&files, "ändere die GRÖSSE").sessions;
        let sharp = &search(&files, "größe").sessions[0].hits[0];

        assert_eq!(quoted.found, "\"Hallo\" und");
        // `ß` and `ss` are different letters to this search.
        assert_eq!(umlaut, &[]);
        assert_eq!(sharp.before, "Sag \"Hallo\" und ÄNDERE die ");
        assert_eq!(sharp.found, "Größe");
    }

    #[test]
    fn the_text_around_a_hit_is_cut_to_one_short_line() {
        let long_before = "word ".repeat(40);
        let long_after = " more".repeat(60);
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(
            format!("{TOWER}/aaa.jsonl"),
            &[
                title("Session"),
                claude(
                    &format!("{long_before}\n\n  the needle\n{long_after}"),
                    "2026-12-06T10:00:00.000Z",
                ),
            ]
            .join("\n"),
        );

        let hit = &search(&files, "needle").sessions[0].hits[0];

        assert!(hit.before.starts_with('…'));
        assert!(hit.before.ends_with("word the "));
        assert!(hit.before.chars().count() <= EXCERPT_BEFORE + 1);
        assert!(hit.after.starts_with(" more more"));
        assert!(hit.after.ends_with('…'));
        assert!(hit.after.chars().count() <= EXCERPT_AFTER + 1);
    }

    #[test]
    fn the_cut_does_not_go_through_a_word() {
        let files = Arc::new(MemoryFileSystem::new());
        let before = format!("{} ", "abcdefg".repeat(10));
        let after = format!(" {}", "tuvwxyz ".repeat(30));
        files.add_file(
            format!("{TOWER}/aaa.jsonl"),
            &[
                title("Session"),
                claude(
                    &format!("start{before}needle{after}"),
                    "2026-12-06T10:00:00.000Z",
                ),
            ]
            .join("\n"),
        );

        let hit = &search(&files, "needle").sessions[0].hits[0];

        // One word that is longer than the excerpt is cut all the same.
        assert!(hit.before.starts_with("…efg"));
        assert!(hit.after.ends_with(" tuvwxyz…"));
    }

    #[test]
    fn a_text_of_less_than_two_characters_finds_nothing() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(
            format!("{TOWER}/aaa.jsonl"),
            &you("a b c", "2026-12-06T10:00:00.000Z"),
        );

        let too_short = SearchResult {
            too_short: true,
            ..SearchResult::default()
        };
        assert_eq!(search(&files, "a"), too_short);
        assert_eq!(search(&files, "  a  "), too_short);
        assert_eq!(search(&files, ""), too_short);
        let found = search(&files, "a b");
        assert_eq!(found.sessions.len(), 1);
        assert!(!found.too_short);
    }

    #[test]
    fn a_session_gives_only_its_newest_hits_and_says_how_many_more_it_has() {
        let mut transcript = title("Session");
        for minute in 10..35 {
            let _ = write!(
                transcript,
                "\n{}",
                you(
                    &format!("needle {minute}"),
                    &format!("2026-12-06T10:{minute}:00.000Z")
                )
            );
        }
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(format!("{TOWER}/aaa.jsonl"), &transcript);

        let result = search(&files, "needle");

        let session = &result.sessions[0];
        assert_eq!(session.hits.len(), MOST_HITS_PER_SESSION);
        assert_eq!(session.hidden, 5);
        assert_eq!(session.hits[0].after, " 34");
        // The limit of one session is not the limit of the search.
        assert!(!result.more);
    }

    #[test]
    fn the_search_stops_at_its_most_hits_and_says_that_there_are_more() {
        let files = Arc::new(MemoryFileSystem::new());
        let sessions_needed = MOST_HITS / MOST_HITS_PER_SESSION;
        let mut transcript = title("Session");
        for minute in 10..10 + MOST_HITS_PER_SESSION {
            let _ = write!(
                transcript,
                "\n{}",
                you("needle", &format!("2026-12-06T10:{minute}:00.000Z"))
            );
        }
        for number in 0..sessions_needed {
            files.add_file_modified(
                format!("{TOWER}/full-{number}.jsonl"),
                &transcript,
                at(1000 + u64::try_from(number).unwrap()),
            );
        }

        let exact = search(&files, "needle");
        files.add_file_modified(
            format!("{TOWER}/older.jsonl"),
            &you("needle", "2026-12-06T09:00:00.000Z"),
            at(10),
        );
        let over = search(&files, "needle");

        let count = |result: &SearchResult| -> usize {
            result
                .sessions
                .iter()
                .map(|session| session.hits.len())
                .sum()
        };
        assert_eq!(count(&exact), MOST_HITS);
        assert!(!exact.more);
        assert_eq!(count(&over), MOST_HITS);
        assert!(over.more);
        assert!(
            over.sessions
                .iter()
                .all(|session| session.session_id != "older")
        );
    }

    #[test]
    fn searches_all_accounts_and_counts_a_copied_session_once() {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_folder("/home/me/.claude-work");
        let accounts = Arc::new(Accounts::load(
            files.clone(),
            PathBuf::from("/home/me/.config/tower/accounts.json"),
            PathBuf::from("/home/me/.claude"),
        ));
        accounts
            .add("work", Path::new("/home/me/.claude-work"))
            .unwrap();
        let line = you("deploy it", "2026-12-06T10:00:00.000Z");
        files.add_file(format!("{TOWER}/copied.jsonl"), &line);
        files.add_file(
            "/home/me/.claude-work/projects/-work-tower/copied.jsonl",
            &line,
        );
        files.add_file(
            "/home/me/.claude-work/projects/-work-tower/at-work.jsonl",
            &line,
        );
        let sessions = sessions(&files).with_accounts(accounts);

        let mut found: Vec<(String, String)> = sessions
            .search(&projects(), "deploy", false)
            .sessions
            .into_iter()
            .map(|session| (session.session_id, session.account))
            .collect();
        found.sort();

        assert_eq!(
            found,
            [
                ("at-work".to_string(), "work".to_string()),
                ("copied".to_string(), "main".to_string()),
            ]
        );
    }

    #[test]
    fn finds_a_needle_whatever_the_case_also_beyond_ascii() {
        assert!(contains_ignoring_case("Make HELP", "make help"));
        assert!(!contains_ignoring_case("Make", "make help"));
        assert!(contains_ignoring_case("die GRÖSSE ÄNDERN", "ändern"));
        assert!(!contains_ignoring_case("", "ab"));

        assert_eq!(find_ignoring_case("Die Größe", "größe"), Some(4..11));
        assert_eq!(find_ignoring_case("ÄÖÜ äöü", "äöü"), Some(0..6));
        assert_eq!(find_ignoring_case("abc", "abcd"), None);
        assert_eq!(find_ignoring_case("xxabc", "abc"), Some(2..5));
    }
}
