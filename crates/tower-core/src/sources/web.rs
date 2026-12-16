//! Searches and fetched pages, read from what Claude Code recorded about `WebSearch` and
//! `WebFetch`.

use super::calls::Call;
use super::{PageAnswer, PageFetch, Subagent, WebHit, WebSearch};

/// The longest title Tower takes from the text of a page.
const TITLE_LIMIT: usize = 120;
/// What stands before the text of a fetched page.
const CONTENT_START: &str = "<fetched-web-content>";
/// How a fetch that the server refused begins.
const REFUSED: &str = "The server returned HTTP ";

/// A search as Claude Code recorded it.
pub(crate) fn search(call: &Call, agent: Option<&Subagent>) -> WebSearch {
    let hits = call.recorded["results"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|result| result["content"].as_array())
        .flatten()
        .filter_map(|hit| {
            Some(WebHit {
                title: hit["title"].as_str()?.trim().to_string(),
                url: hit["url"].as_str()?.to_string(),
                fetched: false,
            })
        })
        .collect();

    WebSearch {
        tool_id: call.id.clone(),
        agent: agent.cloned(),
        at_seconds: call.at_seconds(),
        query: call.input["query"].as_str().unwrap_or_default().to_string(),
        hits,
        failed: call.failed.then(|| first_line(&call.output)),
    }
}

/// One fetch of a page, with the title its text begins with, if it has one.
pub(crate) struct Fetched {
    pub url: String,
    pub fetch: PageFetch,
    pub title: Option<String>,
}

/// A fetch as Claude Code recorded it. `None` if the call names no address.
pub(crate) fn fetch(call: &Call, agent: Option<&Subagent>) -> Option<Fetched> {
    let url = call.input["url"].as_str()?.to_string();
    let refused = call.output.strip_prefix(REFUSED).map(|rest| {
        let reason = rest
            .split(". ")
            .next()
            .unwrap_or(rest)
            .trim_end_matches('.');
        format!("HTTP {reason}")
    });
    let failed = if call.failed {
        Some(first_line(&call.output))
    } else {
        refused
    };

    Some(Fetched {
        url,
        fetch: PageFetch {
            tool_id: call.id.clone(),
            agent: agent.cloned(),
            at_seconds: call.at_seconds(),
            answer: answer(&call.output),
            failed,
        },
        title: title(&call.output),
    })
}

/// What came back, as Claude Code sums it up: `(HTTP 200 OK, text/html, 39047 characters…`.
fn answer(output: &str) -> Option<PageAnswer> {
    let rest = &output[output.find("(HTTP ")? + 1..];
    let summary = &rest[..rest.find(')')?];
    let mut parts = summary.split(", ");

    Some(PageAnswer {
        status: parts.next()?.to_string(),
        content: parts.next().map_or_default(content_name),
        characters: parts
            .next()
            .and_then(|part| part.strip_suffix(" characters"))
            .and_then(|count| count.parse().ok()),
    })
}

/// A content type as people name it: `text/html; charset=utf-8` is `HTML`.
fn content_name(content_type: &str) -> String {
    let kind = content_type.split(';').next().unwrap_or_default().trim();

    match kind.split_once('/') {
        Some(("text", "plain")) => "Text".to_string(),
        Some((_, name)) if name.chars().all(|c| c.is_ascii_alphanumeric()) => name.to_uppercase(),
        _ => kind.to_string(),
    }
}

/// The first line of the page's text, as far as it reads like a title.
fn title(output: &str) -> Option<String> {
    let content = &output[output.find(CONTENT_START)? + CONTENT_START.len()..];
    let line = content
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())?;
    if line.starts_with("%PDF") {
        return None;
    }

    // What follows two spaces or a link is the page's menu, not its title.
    let end = [line.find("  "), line.find(" ["), line.find("](")]
        .into_iter()
        .flatten()
        .min()
        .unwrap_or(line.len());
    let title = line[..end].trim_start_matches('#').trim();
    if title.is_empty() || title.starts_with(['[', '!', '<']) {
        return None;
    }

    Some(title.chars().take(TITLE_LIMIT).collect())
}

fn first_line(text: &str) -> String {
    let line = text
        .lines()
        .find(|line| !line.trim().is_empty())
        .unwrap_or("");

    line.trim().trim_start_matches("Error: ").to_string()
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::*;

    fn call(name: &str, input: Value, output: &str, failed: bool, recorded: Value) -> Call {
        Call {
            id: "t1".to_string(),
            name: name.to_string(),
            input,
            at_millis: Some(1_000_000),
            output: output.to_string(),
            failed,
            recorded,
        }
    }

    #[test]
    fn a_search_has_its_query_and_its_hits() {
        let recorded = json!({"query": "law", "results": [
            {"tool_use_id": "s1", "content": [
                {"title": " Law of 2026 ", "url": "https://example.org/law"},
                {"title": "Notes", "url": "https://notes.example.com/"}]},
            "Some text Claude Code wrote about the hits"]});

        let found = search(
            &call("WebSearch", json!({"query": "law"}), "", false, recorded),
            None,
        );

        assert_eq!(found.query, "law");
        assert_eq!(found.at_seconds, Some(1_000));
        assert_eq!(
            found.hits,
            vec![
                WebHit {
                    title: "Law of 2026".to_string(),
                    url: "https://example.org/law".to_string(),
                    fetched: false
                },
                WebHit {
                    title: "Notes".to_string(),
                    url: "https://notes.example.com/".to_string(),
                    fetched: false
                },
            ]
        );
        assert_eq!(found.failed, None);
    }

    #[test]
    fn a_fetch_names_its_answer_and_the_title_of_the_page() {
        let output = "Fetched https://example.org/law from a non-preapproved source (HTTP 200 OK, text/html, 39047 characters, truncated to the first 100). <fetched-web-content>\n\n# Law of 2026: what changes  [![](/logo.webp)](/) [Menu](/m)\nText";

        let found = fetch(
            &call(
                "WebFetch",
                json!({"url": "https://example.org/law"}),
                output,
                false,
                Value::Null,
            ),
            None,
        )
        .unwrap();

        assert_eq!(found.url, "https://example.org/law");
        assert_eq!(
            found.fetch.answer,
            Some(PageAnswer {
                status: "HTTP 200 OK".to_string(),
                content: "HTML".to_string(),
                characters: Some(39_047)
            })
        );
        assert_eq!(found.title.as_deref(), Some("Law of 2026: what changes"));
        assert_eq!(found.fetch.failed, None);
    }

    #[test]
    fn a_pdf_has_no_title_from_its_text() {
        let output = "Fetched https://example.org/a.pdf (HTTP 200 OK, application/pdf, 5 characters) <fetched-web-content> %PDF-1.7 4 0 obj";

        let found = fetch(
            &call(
                "WebFetch",
                json!({"url": "https://example.org/a.pdf"}),
                output,
                false,
                Value::Null,
            ),
            None,
        )
        .unwrap();

        assert_eq!(found.title, None);
    }

    #[test]
    fn a_fetch_the_server_refused_or_that_broke_failed() {
        let refused = call(
            "WebFetch",
            json!({"url": "https://example.org/gone"}),
            "The server returned HTTP 410 Gone.  The response body was not retrieved.",
            false,
            Value::Null,
        );
        let broken = call(
            "WebFetch",
            json!({"url": "https://example.org/slow"}),
            "Error: No data for 30s. The site isn't answering.",
            true,
            Value::Null,
        );

        assert_eq!(
            fetch(&refused, None).unwrap().fetch.failed.as_deref(),
            Some("HTTP 410 Gone")
        );
        assert_eq!(
            fetch(&broken, None).unwrap().fetch.failed.as_deref(),
            Some("No data for 30s. The site isn't answering.")
        );
    }
}
