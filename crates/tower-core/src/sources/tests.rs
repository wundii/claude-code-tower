use serde_json::{Value, json};

use super::*;
use crate::file_system::MemoryFileSystem;

const FOLDER: &str = "/work/shop";

fn places() -> Places {
    Places {
        folder: PathBuf::from(FOLDER),
        home: Some(PathBuf::from("/home/me")),
        temporary: vec![PathBuf::from("/tmp")],
    }
}

/// A call and its result as two lines of a transcript, `seconds` after a fixed moment.
fn call(
    id: &str,
    tool: &str,
    input: &Value,
    result: &str,
    failed: bool,
    recorded: &Value,
    seconds: u32,
) -> String {
    let at = format!("2026-12-16T15:{:02}:{:02}.000Z", seconds / 60, seconds % 60);
    [
        json!({"type": "assistant", "timestamp": at, "message": {"content": [
            {"type": "tool_use", "id": id, "name": tool, "input": input}]}}),
        json!({"type": "user", "timestamp": at, "toolUseResult": recorded, "message": {"content": [
            {"type": "tool_result", "tool_use_id": id, "is_error": failed, "content": result}]}}),
    ]
    .map(|line| line.to_string())
    .join("\n")
}

fn bash(id: &str, command: &str, output: &str, seconds: u32) -> String {
    call(
        id,
        "Bash",
        &json!({"command": command}),
        output,
        false,
        &Value::Null,
        seconds,
    )
}

fn transcript(lines: &[String]) -> Transcript {
    Transcript {
        agent: None,
        text: lines.join("\n"),
    }
}

fn read(transcripts: &[Transcript], files: &MemoryFileSystem) -> SessionSources {
    sources(transcripts, &[], &places(), files)
}

#[test]
fn a_session_without_web_or_files_has_no_sources() {
    let files = MemoryFileSystem::new();

    let found = read(&[transcript(&[bash("b1", "ls -la", "", 1)])], &files);

    assert_eq!(found, SessionSources::default());
}

#[test]
fn searches_and_pages_of_the_session_and_its_subagents_are_sources() {
    let files = MemoryFileSystem::new();
    let search = call(
        "s1",
        "WebSearch",
        &json!({"query": "law 2026"}),
        "Web search results",
        false,
        &json!({"results": [{"content": [
            {"title": "Law of 2026", "url": "https://example.org/law"},
            {"title": "Other", "url": "https://other.example.com/"}]}]}),
        1,
    );
    let fetch = |id: &str, seconds: u32, result: &str| {
        call(
            id,
            "WebFetch",
            &json!({"url": "https://example.org/law"}),
            result,
            false,
            &Value::Null,
            seconds,
        )
    };
    let agent = Subagent {
        tool_id: "a1".to_string(),
        description: "Read the law".to_string(),
    };
    let transcripts = [
        transcript(&[search]),
        Transcript {
            agent: Some(agent.clone()),
            text: [
                fetch("f1", 2, "The server returned HTTP 503 Service Unavailable.  Nothing."),
                fetch("f2", 3, "Fetched https://example.org/law (HTTP 200 OK, text/html, 10 characters) <fetched-web-content>\n# Law  [Menu](/)"),
            ]
            .join("\n"),
        },
    ];

    let found = read(&transcripts, &files);

    assert_eq!(found.searches.len(), 1);
    assert_eq!(found.searches[0].query, "law 2026");
    assert!(found.searches[0].hits[0].fetched);
    assert!(!found.searches[0].hits[1].fetched);
    assert_eq!(found.pages.len(), 1);
    let page = &found.pages[0];
    assert_eq!(page.title.as_deref(), Some("Law of 2026"));
    assert_eq!(page.fetches.len(), 2);
    assert_eq!(
        page.fetches[0].failed.as_deref(),
        Some("HTTP 503 Service Unavailable")
    );
    assert_eq!(page.fetches[1].agent, Some(agent));
    assert!(!page.failed);
    let received = received(&transcripts, "f1").unwrap();
    assert!(received.starts_with("The server returned HTTP 503"));
}

#[test]
fn a_page_whose_every_fetch_failed_failed() {
    let files = MemoryFileSystem::new();
    let fetch = call(
        "f1",
        "WebFetch",
        &json!({"url": "https://example.org/slow"}),
        "No data for 30s.",
        true,
        &Value::Null,
        1,
    );

    let found = read(&[transcript(&[fetch])], &files);

    assert!(found.pages[0].failed);
    assert_eq!(found.pages[0].title, None);
}

#[test]
fn a_download_and_what_was_made_of_it_tell_where_they_came_from() {
    let files = MemoryFileSystem::new();
    files.add_file("/tmp/x/law.pdf", "pdf bytes");
    files.add_file("/tmp/x/law.txt", "text");
    files.add_file("/work/shop/docs/law.pdf", "pdf bytes");
    let lines = [
        bash(
            "b1",
            "curl -sL -o /tmp/x/law.pdf https://example.org/law.pdf && pdftotext /tmp/x/law.pdf",
            "",
            1,
        ),
        bash(
            "b2",
            "cp /tmp/x/law.pdf docs/law.pdf && cp README.md /tmp/readme.md",
            "",
            2,
        ),
    ];

    let found = read(&[transcript(&lines)], &files);

    assert_eq!(found.downloads.len(), 1);
    let download = &found.downloads[0];
    assert_eq!(
        download.files,
        vec![FileState {
            path: "/tmp/x/law.pdf".to_string(),
            bytes: Some(9)
        }]
    );
    assert_eq!(download.program, "curl");
    assert_eq!(download.place, FilePlace::Temporary);
    assert_eq!(
        download.made_from_it,
        vec![
            "/tmp/x/law.txt".to_string(),
            "/work/shop/docs/law.pdf".to_string()
        ]
    );

    // The copy of README.md is no source: Tower does not follow every `cp`.
    let paths: Vec<&str> = found
        .derived
        .iter()
        .map(|file| file.files[0].path.as_str())
        .collect();
    assert_eq!(paths, vec!["/tmp/x/law.txt", "/work/shop/docs/law.pdf"]);
    assert_eq!(found.derived[1].place, FilePlace::Project);
    assert_eq!(
        found.derived[0].origin,
        vec![
            OriginLink {
                kind: OriginKind::Page,
                target: "https://example.org/law.pdf".to_string(),
                program: String::new()
            },
            OriginLink {
                kind: OriginKind::File,
                target: "/tmp/x/law.pdf".to_string(),
                program: "curl".to_string()
            },
        ]
    );
}

#[test]
fn a_file_made_of_one_that_was_there_before_names_it_as_its_start() {
    let files = MemoryFileSystem::new();
    let line = bash("b1", "pdftotext ~/Downloads/bill.pdf /tmp/bill.txt", "", 1);

    let found = read(&[transcript(&[line])], &files);

    assert_eq!(found.derived[0].files[0].bytes, None);
    assert_eq!(
        found.derived[0].origin,
        vec![OriginLink {
            kind: OriginKind::Outside,
            target: "/home/me/Downloads/bill.pdf".to_string(),
            program: String::new()
        }]
    );
    assert_eq!(found.derived[0].place, FilePlace::Temporary);
}

#[test]
fn many_files_alike_of_one_step_are_one_entry() {
    let files = MemoryFileSystem::new();
    for page in ["01", "02", "03"] {
        files.add_file(format!("/tmp/p/{page}.jpg"), "jpg");
    }
    let line = bash(
        "b1",
        "for i in 03 01 02; do curl -s -o /tmp/p/$i.jpg https://example.org/p/$i.jpg; done",
        "",
        1,
    );

    let found = read(&[transcript(&[line])], &files);

    assert_eq!(found.downloads.len(), 1);
    let paths: Vec<&str> = found.downloads[0]
        .files
        .iter()
        .map(|file| file.path.as_str())
        .collect();
    assert_eq!(
        paths,
        vec!["/tmp/p/01.jpg", "/tmp/p/02.jpg", "/tmp/p/03.jpg"]
    );
}

#[test]
fn a_failed_command_counts_only_for_what_it_left_behind() {
    let files = MemoryFileSystem::new();
    files.add_file("/tmp/a.pdf", "pdf");
    let line = call(
        "b1",
        "Bash",
        &json!({"command": "curl -o /tmp/a.pdf https://example.org/a.pdf; curl -o /tmp/b.pdf https://example.org/b.pdf"}),
        "Exit code 22",
        true,
        &Value::Null,
        1,
    );

    let found = read(&[transcript(&[line])], &files);

    let paths: Vec<&str> = found
        .downloads
        .iter()
        .map(|file| file.files[0].path.as_str())
        .collect();
    assert_eq!(paths, vec!["/tmp/a.pdf"]);
}

#[test]
fn a_file_made_again_counts_for_its_last_step() {
    let files = MemoryFileSystem::new();
    let lines = [
        bash(
            "b1",
            "curl -o /tmp/a.pdf https://example.org/one.pdf",
            "",
            1,
        ),
        bash(
            "b2",
            "curl -o /tmp/a.pdf https://example.org/two.pdf",
            "",
            2,
        ),
    ];

    let found = read(&[transcript(&lines)], &files);

    assert_eq!(found.downloads.len(), 1);
    assert_eq!(found.downloads[0].tool_id, "b2");
}

#[test]
fn a_file_one_command_names_twice_is_one_file() {
    let files = MemoryFileSystem::new();
    let lines = [bash(
        "b1",
        "curl -o /tmp/a.xml https://example.org/one.xml; curl -o /tmp/a.xml https://example.org/two.xml",
        "",
        1,
    )];

    let found = read(&[transcript(&lines)], &files);

    let paths: Vec<&str> = found
        .downloads
        .iter()
        .flat_map(|file| &file.files)
        .map(|state| state.path.as_str())
        .collect();
    assert_eq!(paths, ["/tmp/a.xml"]);
    assert_eq!(
        found.downloads[0].origin[0].target,
        "https://example.org/two.xml"
    );
}

#[test]
fn a_file_webfetch_put_aside_belongs_to_the_fetch_before_it() {
    let files = MemoryFileSystem::new();
    let saved_path = "/home/me/.claude/projects/-work-shop/s1/tool-results/webfetch-1-a.pdf";
    files.add_file(saved_path, "pdf");
    let fetch = call(
        "f1",
        "WebFetch",
        &json!({"url": "https://example.org/a.pdf"}),
        "Fetched https://example.org/a.pdf (HTTP 200 OK, application/pdf, 3 characters)",
        false,
        &Value::Null,
        10,
    );
    let fetched_at = 1_797_433_210_000; // 2026-12-16T15:00:10Z
    let saved = [SavedFetch {
        path: PathBuf::from(saved_path),
        at_millis: fetched_at + 500,
    }];

    let found = sources(&[transcript(&[fetch])], &saved, &places(), &files);

    assert_eq!(found.pages[0].saved.as_deref(), Some(saved_path));
    assert_eq!(found.downloads[0].program, "WebFetch");
    assert_eq!(found.downloads[0].place, FilePlace::Elsewhere);
}
