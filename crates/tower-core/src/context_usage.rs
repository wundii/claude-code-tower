//! What fills the context of a session, as Claude Code tells it with `/context` (spec 0040):
//! the categories it counts and the tables of what lies in each, e.g. the MCP tools or the
//! memory files.

use std::fmt;

use serde::Serialize;
use serde_json::Value;
use specta::Type;

/// The command of Claude Code that tells what fills the context. It answers without its
/// model and without cost.
pub const CONTEXT_COMMAND: &str = "/context";

/// What fills the context of a session.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ContextUsage {
    /// The model as Claude Code names it, e.g. `claude-opus-5-5`.
    pub model: Option<String>,
    /// The tokens in use.
    pub tokens: u32,
    /// The tokens the context holds at most.
    pub limit: u32,
    /// The categories in Claude Code's order, free space and the buffer for compacting among
    /// them.
    pub categories: Vec<ContextCategory>,
    /// The sections after the categories, e.g. „MCP Tools“, each with its table.
    pub sections: Vec<ContextSection>,
    /// The names of the tools the session has, as its start line lists them, e.g. `Bash` or
    /// `mcp__atlassian__search`; empty if the answer named none.
    pub tools: Vec<String>,
}

/// One category of the context, e.g. the system prompt or the messages.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ContextCategory {
    /// As Claude Code names it, e.g. `System prompt`.
    pub name: String,
    pub tokens: u32,
    /// Its share of the whole context, in tenths of a percent.
    pub permille: u32,
}

/// A section of the answer with its table.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ContextSection {
    /// As Claude Code names it, e.g. `Memory Files`.
    pub title: String,
    pub columns: Vec<String>,
    /// The cells of each row. A column named `Tokens` holds whole numbers (`1200`), with `~`
    /// in front where Claude Code only guesses.
    pub rows: Vec<Vec<String>>,
}

/// Why the context of a session could not be told.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ContextError {
    /// Tower has no such session.
    UnknownSession,
    /// The session has no transcript yet: Claude Code does not know it.
    NoConversation,
    /// Claude Code could not be started or did not answer in time.
    NotAsked { reason: String },
    /// The answer of Claude Code is not one Tower can read; `reason` is what it said instead.
    NotUnderstood { reason: String },
}

impl fmt::Display for ContextError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ContextError::UnknownSession => write!(formatter, "there is no such session"),
            ContextError::NoConversation => write!(formatter, "the session has no messages yet"),
            ContextError::NotAsked { reason } => {
                write!(formatter, "claude could not be asked: {reason}")
            }
            ContextError::NotUnderstood { reason } => {
                write!(formatter, "the answer could not be read: {reason}")
            }
        }
    }
}

impl std::error::Error for ContextError {}

/// The heading of the categories in the answer.
const CATEGORIES: &str = "Estimated usage by category";

/// Reads the answer to `/context`. `None` if it names no tokens.
#[must_use]
pub fn of_answer(answer: &str) -> Option<ContextUsage> {
    let mut model = None;
    let mut used = None;
    let mut categories = Vec::new();
    let mut sections: Vec<ContextSection> = Vec::new();
    let mut in_categories = false;

    for line in answer.lines().map(str::trim) {
        if let Some(rest) = line.strip_prefix("**Model:**") {
            model = Some(rest.trim().to_string()).filter(|name| !name.is_empty());
        } else if let Some(rest) = line.strip_prefix("**Tokens:**") {
            used = tokens_line(rest);
        } else if let Some(title) = line.strip_prefix("### ") {
            in_categories = title.trim() == CATEGORIES;
            if !in_categories {
                sections.push(ContextSection {
                    title: title.trim().to_string(),
                    columns: Vec::new(),
                    rows: Vec::new(),
                });
            }
        } else if let Some(cells) = cells(line) {
            if in_categories {
                categories.extend(category(&cells));
            } else if let Some(section) = sections.last_mut() {
                if section.columns.is_empty() {
                    section.columns = cells;
                } else {
                    section.rows.push(row(&section.columns, cells));
                }
            }
        }
    }

    let (tokens, limit) = used?;
    sections.retain(|section| !section.rows.is_empty());

    Some(ContextUsage {
        model,
        tokens,
        limit,
        categories,
        sections,
        tools: Vec::new(),
    })
}

/// What an answer that cannot be read said instead, so that the user sees why: the text of
/// its result, else its last line, shortened.
#[must_use]
pub fn unreadable(answer: &str) -> String {
    const MOST: usize = 300;
    let result = answer
        .lines()
        .filter_map(|line| serde_json::from_str::<Value>(line).ok())
        .find(|line| line["type"] == "result");
    let said = match result {
        Some(result) => match result["result"].as_str().map(str::trim) {
            Some(text) if !text.is_empty() => text.to_string(),
            _ => format!(
                "a result without text ({})",
                result["subtype"].as_str().unwrap_or("no subtype")
            ),
        },
        None => answer
            .lines()
            .map(str::trim)
            .rfind(|line| !line.is_empty())
            .map_or_else(|| "claude printed nothing".to_string(), str::to_string),
    };
    if said.chars().count() > MOST {
        format!("{} …", said.chars().take(MOST).collect::<String>())
    } else {
        said
    }
}

/// Reads the answer about a session, which comes as lines of JSON: the result holds the
/// answer of `/context`, the start line the names of the session's tools.
#[must_use]
pub fn of_stream(answer: &str) -> Option<ContextUsage> {
    let lines: Vec<Value> = answer
        .lines()
        .filter_map(|line| serde_json::from_str(line).ok())
        .collect();
    let result = lines.iter().find(|line| line["type"] == "result")?;
    let mut usage = of_answer(result["result"].as_str()?)?;
    if let Some(init) = lines
        .iter()
        .find(|line| line["type"] == "system" && line["subtype"] == "init")
    {
        usage.tools = init["tools"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|name| name.as_str().map(str::to_string))
            .collect();
    }

    Some(usage)
}

/// `78.3k / 400k (20%)`.
fn tokens_line(text: &str) -> Option<(u32, u32)> {
    let (used, rest) = text.split_once('/')?;
    let limit = rest.split('(').next()?;

    Some((number(used)?, number(limit)?))
}

/// The cells of a table row; `None` for other lines and for the line below the head.
fn cells(line: &str) -> Option<Vec<String>> {
    let inner = line.strip_prefix('|')?.strip_suffix('|')?;
    let cells: Vec<String> = inner
        .split('|')
        .map(|cell| cell.trim().to_string())
        .collect();
    let rule = cells
        .iter()
        .all(|cell| !cell.is_empty() && cell.chars().all(|c| matches!(c, '-' | ':')));

    (!rule).then_some(cells)
}

/// A row of the categories; the head row names no number and is no category.
fn category(cells: &[String]) -> Option<ContextCategory> {
    let [name, tokens, percent] = cells else {
        return None;
    };

    Some(ContextCategory {
        name: name.clone(),
        tokens: number(tokens)?,
        permille: permille(percent)?,
    })
}

/// A row of a section, with the numbers of its column `Tokens` written out.
fn row(columns: &[String], cells: Vec<String>) -> Vec<String> {
    cells
        .into_iter()
        .zip(
            columns
                .iter()
                .map(String::as_str)
                .chain(std::iter::repeat("")),
        )
        .map(|(cell, column)| {
            if column != "Tokens" {
                return cell;
            }
            let (about, figure) = match cell.strip_prefix('~') {
                Some(rest) => ("~", rest),
                None => ("", cell.as_str()),
            };
            number(figure).map_or_else(|| cell.clone(), |tokens| format!("{about}{tokens}"))
        })
        .collect()
}

/// A number as Claude Code writes it short: `684`, `2.7k`, `1.2M`.
fn number(text: &str) -> Option<u32> {
    let text = text.trim();
    let (figure, factor) = match text.chars().last()? {
        'k' | 'K' => (&text[..text.len() - 1], 1_000.0),
        'm' | 'M' => (&text[..text.len() - 1], 1_000_000.0),
        _ => (text, 1.0),
    };
    let value: f64 = figure.replace(',', "").parse().ok()?;
    if !(0.0..=f64::from(u32::MAX)).contains(&(value * factor)) {
        return None;
    }

    // In range, as checked above.
    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
    Some((value * factor).round() as u32)
}

/// `0.7%` in tenths of a percent.
fn permille(text: &str) -> Option<u32> {
    let value: f64 = text.trim().strip_suffix('%')?.trim().parse().ok()?;
    if !(0.0..=100.0).contains(&value) {
        return None;
    }

    // In range, as checked above.
    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
    Some((value * 10.0).round() as u32)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Shortened from the answer seen on 2026-12-19.
    const ANSWER: &str = "## Context Usage

**Model:** claude-opus-5-5
**Tokens:** 78.3k / 400k (20%)

### Estimated usage by category

| Category | Tokens | Percentage |
|----------|--------|------------|
| System prompt | 2.7k | 0.7% |
| MCP tools | 684 | 0.2% |
| Messages | 49.4k | 12.4% |
| Free space | 288.7k | 72.2% |
| Autocompact buffer | 33k | 8.3% |

### MCP Tools

| Tool | Server | Tokens |
|------|--------|--------|
| mcp__atlassian__search | atlassian | 507 |
| mcp__atlassian__editJiraIssue | atlassian | 2.9k |

### Memory Files

| Type | Path | Tokens |
|------|------|--------|
| User | /home/me/.claude/CLAUDE.md | 280 |

### Skills

| Skill | Source | Tokens |
|-------|--------|--------|
| pdf | claude.ai sync | ~150 |
";

    #[test]
    fn reads_model_tokens_and_the_categories() {
        let usage = of_answer(ANSWER).unwrap();

        assert_eq!(usage.model.as_deref(), Some("claude-opus-5-5"));
        assert_eq!((usage.tokens, usage.limit), (78_300, 400_000));
        assert_eq!(
            usage.categories[0],
            ContextCategory {
                name: "System prompt".to_string(),
                tokens: 2_700,
                permille: 7,
            }
        );
        assert_eq!(
            usage
                .categories
                .iter()
                .map(|category| category.name.as_str())
                .collect::<Vec<_>>(),
            [
                "System prompt",
                "MCP tools",
                "Messages",
                "Free space",
                "Autocompact buffer"
            ]
        );
        assert_eq!(usage.categories[3].tokens, 288_700);
    }

    #[test]
    fn reads_each_section_with_its_table_and_writes_its_tokens_out() {
        let usage = of_answer(ANSWER).unwrap();

        let titles: Vec<&str> = usage.sections.iter().map(|s| s.title.as_str()).collect();
        assert_eq!(titles, ["MCP Tools", "Memory Files", "Skills"]);
        assert_eq!(usage.sections[0].columns, ["Tool", "Server", "Tokens"]);
        assert_eq!(
            usage.sections[0].rows[1],
            ["mcp__atlassian__editJiraIssue", "atlassian", "2900"]
        );
        assert_eq!(usage.sections[2].rows[0], ["pdf", "claude.ai sync", "~150"]);
    }

    #[test]
    fn reads_the_answer_about_a_session_with_the_names_of_its_tools() {
        let init = serde_json::json!({"type": "system", "subtype": "init",
            "tools": ["Bash", "Read", "mcp__atlassian__search"]});
        let result = serde_json::json!({"type": "result", "subtype": "success", "result": ANSWER});
        let usage = of_stream(&format!("{init}\n{result}\n")).unwrap();

        assert_eq!(usage.tokens, of_answer(ANSWER).unwrap().tokens);
        assert_eq!(usage.tools, ["Bash", "Read", "mcp__atlassian__search"]);
        assert_eq!(of_stream(ANSWER), None);
    }

    #[test]
    fn an_answer_without_tokens_is_none() {
        assert_eq!(of_answer("No conversation found with session ID: s1"), None);
    }

    #[test]
    fn an_unreadable_answer_tells_what_it_said_instead() {
        let error =
            r#"{"type":"result","subtype":"error_during_execution","result":"Session is busy"}"#;
        let empty = r#"{"type":"result","subtype":"error_max_turns","result":""}"#;

        assert_eq!(
            unreadable(&format!("{{\"type\":\"system\"}}\n{error}\n")),
            "Session is busy"
        );
        assert_eq!(unreadable(empty), "a result without text (error_max_turns)");
        assert_eq!(
            unreadable("Error: no auth\nPlease log in\n\n"),
            "Please log in"
        );
        assert_eq!(unreadable(""), "claude printed nothing");
        assert_eq!(
            unreadable(&"x".repeat(400)),
            format!("{} …", "x".repeat(300))
        );
    }

    #[test]
    fn reads_numbers_as_claude_code_writes_them_short() {
        assert_eq!(number("684"), Some(684));
        assert_eq!(number("2.7k"), Some(2_700));
        assert_eq!(number("1.2M"), Some(1_200_000));
        assert_eq!(number("viel"), None);
        assert_eq!(permille("12.4%"), Some(124));
    }
}
