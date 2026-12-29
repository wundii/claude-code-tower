//! What a language server says while the user writes (spec 0045): what could stand here,
//! what a name is, how it is renamed everywhere. Only reads the answers;
//! the server never writes, and neither does this.

use std::ops::Range;
use std::path::PathBuf;

use serde::Serialize;
use serde_json::Value;
use specta::Type;

use super::client::path_of;

/// A stretch of a file. Lines and columns count from 0, columns in UTF-16 units.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CodeRange {
    pub from_line: u32,
    pub from_column: u32,
    pub to_line: u32,
    pub to_column: u32,
}

impl CodeRange {
    /// Where the stretch lies in the text, in bytes. `None` if the text has no such place.
    pub fn within(self, text: &str) -> Option<Range<usize>> {
        let from = offset(text, self.from_line, self.from_column)?;
        let to = offset(text, self.to_line, self.to_column)?;
        (from <= to).then_some(from..to)
    }
}

/// Where a place of the protocol lies in the text, in bytes. `None` if there is none.
fn offset(text: &str, line: u32, column: u32) -> Option<usize> {
    let mut start = 0;
    for _ in 0..line {
        start += text[start..].find('\n')? + 1;
    }
    let mut left = usize::try_from(column).ok()?;
    for (at, letter) in text[start..].char_indices() {
        if left == 0 {
            return Some(start + at);
        }
        if letter == '\n' {
            return None;
        }
        left = left.checked_sub(letter.len_utf16())?;
    }
    (left == 0).then_some(text.len())
}

/// A stretch of a file and what is to stand there instead.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CodeEdit {
    pub range: CodeRange,
    pub text: String,
}

/// What could stand where the cursor is, the best first.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CodeCompletions {
    pub items: Vec<CodeCompletion>,
    /// There are more: with each further letter the server has to be asked again.
    pub incomplete: bool,
}

/// Something that could stand where the cursor is.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CodeCompletion {
    pub label: String,
    /// What it is looked up by when the user types on. The label may say more.
    pub filter: String,
    /// Its type or where it comes from.
    pub detail: String,
    pub kind: CodeKind,
    /// What to put in. In a snippet `$1` or `${1:name}` are places to fill in.
    pub insert: String,
    pub snippet: bool,
    /// What is replaced, or `None` for the word before the cursor.
    pub range: Option<CodeRange>,
    /// What else changes in the file, like a missing import.
    pub edits: Vec<CodeEdit>,
    /// What the server wants back to say more about it.
    pub raw: String,
}

/// More about a completion, asked for when it is picked.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CodeCompletionInfo {
    /// Markdown; empty if there is nothing to say.
    pub text: String,
    pub edits: Vec<CodeEdit>,
}

/// What a name in the code is, as far as signs and lists tell them apart.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum CodeKind {
    Type,
    Function,
    Variable,
    Constant,
    Keyword,
    Other,
}

/// The name at a place that can be renamed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CodeName {
    pub name: String,
    pub range: CodeRange,
}

/// How much a problem matters.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum CodeProblemKind {
    Error,
    Warning,
    /// Something that could be better, no more.
    Hint,
    /// Code nobody uses.
    Unused,
}

/// Something that is wrong in a file, or could be better.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CodeProblem {
    pub range: CodeRange,
    pub kind: CodeProblemKind,
    /// In the words of the server.
    pub text: String,
}

/// What a rename changes, as the server says it.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct WorkspaceChange {
    /// By the path a file has before the rename.
    pub edits: Vec<(PathBuf, Vec<CodeEdit>)>,
    /// Files that get another path.
    pub moves: Vec<(PathBuf, PathBuf)>,
}

fn number(value: &Value) -> Option<u32> {
    u32::try_from(value.as_u64()?).ok()
}

fn text(value: &Value) -> String {
    value.as_str().unwrap_or_default().to_string()
}

pub fn range(value: &Value) -> Option<CodeRange> {
    Some(CodeRange {
        from_line: number(&value["start"]["line"])?,
        from_column: number(&value["start"]["character"])?,
        to_line: number(&value["end"]["line"])?,
        to_column: number(&value["end"]["character"])?,
    })
}

pub fn edits(value: &Value) -> Vec<CodeEdit> {
    value
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|edit| {
            Some(CodeEdit {
                range: range(&edit["range"])?,
                text: text(&edit["newText"]),
            })
        })
        .collect()
}

/// Text of the protocol: a plain one, or one that says what it is written in.
fn marked(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        Value::Array(parts) => parts.iter().map(marked).collect::<Vec<_>>().join("\n\n"),
        other => text(&other["value"]),
    }
}

/// The numbers of `CompletionItemKind`.
fn completion_kind(value: &Value) -> CodeKind {
    match value.as_u64() {
        Some(2..=4) => CodeKind::Function,
        Some(5 | 6 | 10) => CodeKind::Variable,
        Some(7 | 8 | 13 | 22 | 25) => CodeKind::Type,
        Some(14) => CodeKind::Keyword,
        Some(12 | 20 | 21) => CodeKind::Constant,
        _ => CodeKind::Other,
    }
}

/// The completions of an answer in the order the server wants, the best first.
pub fn completions(answer: &Value, most: usize) -> CodeCompletions {
    let items = answer.get("items").unwrap_or(answer);
    let mut items: Vec<&Value> = items.as_array().into_iter().flatten().collect();
    items.sort_by_key(|item| {
        item["sortText"]
            .as_str()
            .or(item["label"].as_str())
            .unwrap_or_default()
    });

    let incomplete = answer["isIncomplete"] == true || items.len() > most;
    let items = items
        .into_iter()
        .take(most)
        .map(|item| {
            let edit = &item["textEdit"];
            let insert = [&edit["newText"], &item["insertText"], &item["label"]]
                .into_iter()
                .find_map(Value::as_str)
                .unwrap_or_default();
            CodeCompletion {
                label: text(&item["label"]),
                filter: text(item.get("filterText").unwrap_or(&item["label"])),
                detail: text(&item["detail"]),
                kind: completion_kind(&item["kind"]),
                insert: insert.to_string(),
                snippet: item["insertTextFormat"] == 2,
                range: range(&edit["range"]).or_else(|| range(&edit["replace"])),
                edits: edits(&item["additionalTextEdits"]),
                raw: item.to_string(),
            }
        })
        .collect();
    CodeCompletions { items, incomplete }
}

/// What a problem is, by the numbers of `DiagnosticSeverity` and `DiagnosticTag`.
fn problem_kind(problem: &Value) -> CodeProblemKind {
    const UNNECESSARY: u64 = 1;
    let mut tags = problem["tags"].as_array().into_iter().flatten();
    let unused = tags.any(|tag| tag.as_u64() == Some(UNNECESSARY));
    match problem["severity"].as_u64() {
        // Without a number it is up to Tower; an error is not to be overlooked.
        None | Some(1) => CodeProblemKind::Error,
        _ if unused => CodeProblemKind::Unused,
        Some(2) => CodeProblemKind::Warning,
        Some(_) => CodeProblemKind::Hint,
    }
}

/// The problems of an answer to `textDocument/diagnostic`, from the top of the file down.
pub fn problems(answer: &Value, most: usize) -> Vec<CodeProblem> {
    let mut problems: Vec<CodeProblem> = answer["items"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|problem| {
            Some(CodeProblem {
                range: range(&problem["range"])?,
                kind: problem_kind(problem),
                text: text(&problem["message"]),
            })
        })
        .collect();
    problems.sort_by_key(|problem| problem.range);
    problems.truncate(most);
    problems
}

pub fn completion_info(item: &Value) -> CodeCompletionInfo {
    CodeCompletionInfo {
        text: marked(&item["documentation"]),
        edits: edits(&item["additionalTextEdits"]),
    }
}

/// The name that can be renamed. Some servers only say where it stands in the text.
pub fn name(answer: &Value, text: &str) -> Option<CodeName> {
    let range = range(&answer["range"]).or_else(|| range(answer))?;
    let name = answer["placeholder"]
        .as_str()
        .or_else(|| text.get(range.within(text)?))?;
    Some(CodeName {
        name: name.to_string(),
        range,
    })
}

/// The name with the `'` before it, which `rust-analyzer` leaves out for a lifetime, but
/// wants in the new name.
pub fn with_lifetime_sign(name: CodeName, text: &str) -> CodeName {
    let Some(from_column) = name.range.from_column.checked_sub(1) else {
        return name;
    };
    let range = CodeRange {
        from_column,
        ..name.range
    };
    match range.within(text).and_then(|place| text.get(place)) {
        Some(signed) if signed.starts_with('\'') => CodeName {
            name: signed.to_string(),
            range,
        },
        _ => name,
    }
}

/// A `WorkspaceEdit`. A file that is moved is edited under its new address there; here all
/// edits stand under the path the file has before.
pub fn workspace_change(edit: &Value) -> WorkspaceChange {
    let mut change = WorkspaceChange::default();
    for (uri, list) in edit["changes"].as_object().into_iter().flatten() {
        if let Some(path) = path_of(uri) {
            change.edits.push((path, edits(list)));
        }
    }
    for one in edit["documentChanges"].as_array().into_iter().flatten() {
        if one["kind"] == "rename" {
            let from = one["oldUri"].as_str().and_then(path_of);
            let to = one["newUri"].as_str().and_then(path_of);
            if let (Some(from), Some(to)) = (from, to) {
                change.moves.push((from, to));
            }
        } else if let Some(path) = one["textDocument"]["uri"].as_str().and_then(path_of) {
            let before = change.moves.iter().find(|(_, to)| *to == path);
            let path = before.map_or(path, |(from, _)| from.clone());
            change.edits.push((path, edits(&one["edits"])));
        }
    }
    change.edits.sort_by(|(one, _), (other, _)| one.cmp(other));
    change
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn at(line: u32, from: u32, to: u32) -> Value {
        json!({ "start": { "line": line, "character": from },
                "end": { "line": line, "character": to } })
    }

    fn stretch(line: u32, from: u32, to: u32) -> CodeRange {
        CodeRange {
            from_line: line,
            from_column: from,
            to_line: line,
            to_column: to,
        }
    }

    #[test]
    fn sorts_completions_as_the_server_wants_and_keeps_missing_imports() {
        let answer = json!({ "items": [
            { "label": "zwei", "sortText": "b", "kind": 6 },
            { "label": "Rechnung", "sortText": "a", "kind": 7, "detail": "App\\Rechnung",
              "insertText": "Rechnung()$0", "insertTextFormat": 2,
              "additionalTextEdits": [{ "range": at(2, 0, 0), "newText": "use X;\n" }] },
        ]});

        let CodeCompletions {
            items: found,
            incomplete,
        } = completions(&answer, 10);

        assert!(!incomplete);
        assert_eq!(found[0].label, "Rechnung");
        assert_eq!(found[0].kind, CodeKind::Type);
        assert!(found[0].snippet);
        assert_eq!(found[0].edits[0].text, "use X;\n");
        assert_eq!(found[1].insert, "zwei");
    }

    #[test]
    fn says_what_a_completion_is_looked_up_by_and_whether_there_are_more() {
        let item = json!({ "label": "Invoice(use crate::Invoice)", "filterText": "Invoice" });
        let told = json!({ "isIncomplete": true, "items": [item] });
        let cut = json!([{ "label": "a" }, { "label": "b" }]);

        let told = completions(&told, 10);

        assert_eq!(told.items[0].filter, "Invoice");
        assert!(told.incomplete);
        let cut = completions(&cut, 1);
        assert_eq!(cut.items[0].filter, "a");
        assert!(cut.incomplete);
    }

    #[test]
    fn sorts_problems_by_their_place_and_tells_unused_code_apart() {
        let answer = json!({ "kind": "full", "items": [
            { "range": at(6, 35, 37), "severity": 4, "message": "Unused variable $x", "tags": [1] },
            { "range": at(5, 47, 54), "severity": 2, "message": "Method not found" },
            { "range": at(6, 59, 69), "severity": 1, "message": "Undefined variable" },
            { "range": at(7, 0, 1), "severity": 3, "message": "Could be shorter" },
            { "severity": 1, "message": "without a place" },
        ]});

        let found = problems(&answer, 10);

        let kinds: Vec<_> = found.iter().map(|problem| problem.kind).collect();
        assert_eq!(
            kinds,
            [
                CodeProblemKind::Warning,
                CodeProblemKind::Unused,
                CodeProblemKind::Error,
                CodeProblemKind::Hint
            ]
        );
        assert_eq!(found[0].range, stretch(5, 47, 54));
        assert_eq!(found[0].text, "Method not found");
        assert_eq!(problems(&answer, 1).len(), 1);
    }

    #[test]
    fn takes_the_sign_of_a_lifetime_into_its_name() {
        let text = "struct A<'a>(&'a str);\n";
        let bare = name(&at(0, 10, 11), text).unwrap();
        let other = name(&at(0, 7, 8), text).unwrap();

        let lifetime = with_lifetime_sign(bare, text);

        assert_eq!(lifetime.name, "'a");
        assert_eq!(lifetime.range, stretch(0, 9, 11));
        assert_eq!(with_lifetime_sign(other.clone(), text), other);
    }

    #[test]
    fn puts_the_edits_of_a_moved_file_under_the_path_it_had() {
        let edit = json!({ "documentChanges": [
            { "kind": "rename", "oldUri": "file:///p/Alt.php", "newUri": "file:///p/Neu.php" },
            { "textDocument": { "uri": "file:///p/Neu.php" },
              "edits": [{ "range": at(1, 6, 9), "newText": "Neu" }] },
        ]});

        let change = workspace_change(&edit);

        assert_eq!(change.moves, [("/p/Alt.php".into(), "/p/Neu.php".into())]);
        assert_eq!(
            change.edits,
            [(
                "/p/Alt.php".into(),
                vec![CodeEdit {
                    range: stretch(1, 6, 9),
                    text: "Neu".into()
                }]
            )]
        );
    }

    #[test]
    fn reads_the_name_from_the_text_if_the_server_only_says_where_it_stands() {
        let text = "fn main() {}\nfn total() {}\n";

        let told = name(&json!({ "range": at(1, 3, 8), "placeholder": "sum" }), text);
        let only_place = name(&at(1, 3, 8), text);

        assert_eq!(told.unwrap().name, "sum");
        assert_eq!(only_place.unwrap().name, "total");
    }
}
