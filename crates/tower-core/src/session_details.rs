//! What there is to know about a session at a glance: its model, its permission mode, how
//! full its context is and what it has cost. Claude Code says all of it in passing, in the
//! lines of its stream, and most of it stands in the transcript, too.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;

/// How much a session does without asking, under the names Claude Code gives the modes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum PermissionMode {
    /// Claude Code asks before everything that needs a permission.
    Default,
    /// Changes to files in the project folder need no permission.
    AcceptEdits,
    /// Claude looks around and makes a plan, but changes nothing.
    Plan,
    /// A model decides what needs no permission.
    Auto,
    /// What would need a permission is refused without asking.
    DontAsk,
    /// Nothing needs a permission.
    BypassPermissions,
}

impl PermissionMode {
    /// The modes Tower lets the user change to, in the order Shift+Tab goes through them.
    ///
    /// `BypassPermissions` is not among them: a process refuses it unless it was started
    /// with `--dangerously-skip-permissions`, and Tower does not start it so (seen
    /// 2026-12-06). `DontAsk` is not among them either: Claude Code's own terminal does not
    /// offer it.
    pub const OFFERED: [PermissionMode; 4] = [
        PermissionMode::Default,
        PermissionMode::AcceptEdits,
        PermissionMode::Plan,
        PermissionMode::Auto,
    ];

    /// The mode as Claude Code names it.
    pub fn name(self) -> &'static str {
        match self {
            PermissionMode::Default => "default",
            PermissionMode::AcceptEdits => "acceptEdits",
            PermissionMode::Plan => "plan",
            PermissionMode::Auto => "auto",
            PermissionMode::DontAsk => "dontAsk",
            PermissionMode::BypassPermissions => "bypassPermissions",
        }
    }

    /// The mode Claude Code names so. `None` for a name Tower does not know.
    pub fn from_name(name: &str) -> Option<Self> {
        match name {
            "default" => Some(PermissionMode::Default),
            "acceptEdits" => Some(PermissionMode::AcceptEdits),
            "plan" => Some(PermissionMode::Plan),
            "auto" => Some(PermissionMode::Auto),
            "dontAsk" => Some(PermissionMode::DontAsk),
            "bypassPermissions" => Some(PermissionMode::BypassPermissions),
            _ => None,
        }
    }

    /// The mode Shift+Tab changes to from `current`: the next of the offered ones, leaving
    /// out those in `refused`. From a mode that is unknown or not offered it is the first.
    /// `None` if there is no other mode to change to.
    pub fn after(current: Option<Self>, refused: &[Self]) -> Option<Self> {
        let offered = Self::OFFERED;
        let start = match current.and_then(|mode| offered.iter().position(|one| *one == mode)) {
            Some(position) => position + 1,
            None => 0,
        };

        (0..offered.len())
            .map(|step| offered[(start + step) % offered.len()])
            .find(|mode| Some(*mode) != current && !refused.contains(mode))
    }
}

/// The details of a session, as far as they are known. Also what one line of the stream
/// says about them: then everything the line does not mention is `None`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SessionDetails {
    /// The model that answers, as Claude Code names it.
    pub model: Option<String>,
    /// How much the session does without asking.
    pub permission_mode: Option<PermissionMode>,
    /// How many tokens the conversation takes up in the model's context.
    pub context_tokens: Option<u32>,
    /// How many tokens fit into the model's context.
    pub context_window: Option<u32>,
    /// What the session has cost since it was opened in Tower, in thousandths of a US
    /// dollar. A whole number, so the UI gets a plain number.
    pub cost_milli_usd: Option<u32>,
}

impl SessionDetails {
    /// Takes in what a line said. What it did not mention stays as it was. Says whether
    /// anything changed.
    pub fn update(&mut self, said: &SessionDetails) -> bool {
        let before = self.clone();

        self.model = said.model.clone().or(self.model.take());
        self.permission_mode = said.permission_mode.or(self.permission_mode);
        self.context_tokens = said.context_tokens.or(self.context_tokens);
        self.context_window = said.context_window.or(self.context_window);
        self.cost_milli_usd = said.cost_milli_usd.or(self.cost_milli_usd);

        *self != before
    }

    fn says_nothing(&self) -> bool {
        *self == SessionDetails::default()
    }
}

/// What a line of the stream or of a transcript says about the session. `None` if nothing.
pub fn of_line(entry: &Value) -> Option<SessionDetails> {
    let details = match entry["type"].as_str()? {
        "system" if entry["subtype"] == "init" => SessionDetails {
            model: text(&entry["model"]),
            permission_mode: mode(entry),
            ..SessionDetails::default()
        },
        // Seen 2026-12-06: after the mode changed, a status line names the new one.
        "system" if entry["subtype"] == "status" => SessionDetails {
            permission_mode: mode(entry),
            ..SessionDetails::default()
        },
        "assistant" => of_answer(&entry["message"]),
        // After `/compact` the conversation takes up less: Claude Code says how much.
        "system" if entry["subtype"] == "compact_boundary" => SessionDetails {
            context_tokens: entry["compact_metadata"]["post_tokens"]
                .as_u64()
                .or(entry["compactMetadata"]["postTokens"].as_u64())
                .map(|tokens| u32::try_from(tokens).unwrap_or(u32::MAX)),
            ..SessionDetails::default()
        },
        "result" => of_result(entry),
        // In a transcript, what `/model` answered is a line of its own (seen 2026-12-12).
        "system" if entry["subtype"] == "local_command" => SessionDetails {
            model: entry["content"].as_str().and_then(model_set_by),
            ..SessionDetails::default()
        },
        _ => return None,
    };

    (!details.says_nothing()).then_some(details)
}

/// The details at the end of a transcript: those of its last lines that say something.
pub fn of_transcript_end(end: &str) -> SessionDetails {
    let mut details = SessionDetails::default();

    for line in end.lines() {
        let Ok(entry) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        // What a subagent took up is not in this session's context.
        if entry["isSidechain"] == true {
            continue;
        }
        if let Some(said) = of_line(&entry) {
            details.update(&said);
        }
    }

    details
}

/// An answer names its model and counts what the model was handed and what it wrote: both
/// are in the context from then on.
fn of_answer(message: &Value) -> SessionDetails {
    let usage = &message["usage"];
    let parts = [
        "input_tokens",
        "cache_read_input_tokens",
        "cache_creation_input_tokens",
        "output_tokens",
    ];
    let counted = usage["input_tokens"].is_u64();
    let tokens: u64 = parts.iter().filter_map(|part| usage[part].as_u64()).sum();

    let model = match text(&message["model"]) {
        // Claude Code writes answers of its own, such as error texts, under this name. The
        // one to `/model` names the model that answers from then on.
        Some(model) if model == "<synthetic>" => message["content"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|block| block["text"].as_str())
            .find_map(model_set_by),
        model => model,
    };

    SessionDetails {
        model,
        context_tokens: counted.then(|| u32::try_from(tokens).unwrap_or(u32::MAX)),
        ..SessionDetails::default()
    }
}

/// The model Claude Code's answer to `/model` names, as it writes it (e.g. `Opus 5.5`).
/// Until the next answer of the model, nothing else names the new one (seen 2026-12-12).
fn model_set_by(text: &str) -> Option<String> {
    let (_, rest) = text.split_once("Set model to `")?;
    let (name, _) = rest.split_once('`')?;

    (!name.trim().is_empty()).then(|| name.to_string())
}

/// The end of a turn says what the process has cost so far and how large the context of
/// each model is that answered.
fn of_result(entry: &Value) -> SessionDetails {
    let cost = entry["total_cost_usd"].as_f64().map(|dollars| {
        // Negative or absurd numbers are cut off at the ends of the range.
        #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
        let thousandths = (dollars * 1000.0).round().clamp(0.0, f64::from(u32::MAX)) as u32;
        thousandths
    });
    // With several models the largest context is the main model's: helpers are smaller.
    let window = entry["modelUsage"]
        .as_object()
        .into_iter()
        .flat_map(|models| models.values())
        .filter_map(|model| model["contextWindow"].as_u64())
        .max()
        .map(|window| u32::try_from(window).unwrap_or(u32::MAX));

    SessionDetails {
        cost_milli_usd: cost,
        context_window: window,
        ..SessionDetails::default()
    }
}

fn mode(entry: &Value) -> Option<PermissionMode> {
    PermissionMode::from_name(entry["permissionMode"].as_str()?)
}

fn text(value: &Value) -> Option<String> {
    value
        .as_str()
        .filter(|text| !text.is_empty())
        .map(str::to_string)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn the_start_of_a_process_names_the_model() {
        let line = json!({"type": "system", "subtype": "init", "model": "claude-fable-5-2"});

        let details = of_line(&line).unwrap();

        assert_eq!(details.model.as_deref(), Some("claude-fable-5-2"));
    }

    #[test]
    fn the_start_of_a_process_names_the_permission_mode() {
        let line = json!({"type": "system", "subtype": "init", "permissionMode": "acceptEdits"});

        let details = of_line(&line).unwrap();

        assert_eq!(details.permission_mode, Some(PermissionMode::AcceptEdits));
    }

    #[test]
    fn a_status_line_names_the_permission_mode_after_it_changed() {
        let line = json!({"type": "system", "subtype": "status", "status": null,
            "permissionMode": "plan"});

        let details = of_line(&line).unwrap();

        assert_eq!(details.permission_mode, Some(PermissionMode::Plan));
        assert_eq!(details.model, None);
    }

    #[test]
    fn a_status_line_without_a_mode_and_a_mode_tower_does_not_know_say_nothing() {
        let requesting = json!({"type": "system", "subtype": "status", "status": "requesting"});
        let unknown = json!({"type": "system", "subtype": "status", "permissionMode": "later"});

        assert_eq!(of_line(&requesting), None);
        assert_eq!(of_line(&unknown), None);
    }

    #[test]
    fn every_mode_is_found_again_by_the_name_claude_code_gives_it() {
        let all = [
            PermissionMode::Default,
            PermissionMode::AcceptEdits,
            PermissionMode::Plan,
            PermissionMode::Auto,
            PermissionMode::DontAsk,
            PermissionMode::BypassPermissions,
        ];

        for mode in all {
            assert_eq!(PermissionMode::from_name(mode.name()), Some(mode));
            // The UI gets the mode under the same name.
            assert_eq!(serde_json::to_value(mode).unwrap(), json!(mode.name()));
        }
    }

    #[test]
    fn the_modes_follow_each_other_in_a_circle() {
        use PermissionMode::{AcceptEdits, Auto, BypassPermissions, Default, DontAsk, Plan};

        assert_eq!(PermissionMode::after(Some(Default), &[]), Some(AcceptEdits));
        assert_eq!(PermissionMode::after(Some(AcceptEdits), &[]), Some(Plan));
        assert_eq!(PermissionMode::after(Some(Plan), &[]), Some(Auto));
        assert_eq!(PermissionMode::after(Some(Auto), &[]), Some(Default));
        // From a mode that is unknown or not offered the circle starts at its beginning.
        assert_eq!(PermissionMode::after(None, &[]), Some(Default));
        assert_eq!(PermissionMode::after(Some(DontAsk), &[]), Some(Default));
        assert_eq!(
            PermissionMode::after(Some(BypassPermissions), &[]),
            Some(Default)
        );
    }

    #[test]
    fn a_mode_claude_code_refused_is_left_out_of_the_circle() {
        use PermissionMode::{AcceptEdits, Auto, Default, Plan};

        assert_eq!(PermissionMode::after(Some(Plan), &[Auto]), Some(Default));
        assert_eq!(PermissionMode::after(None, &[Default]), Some(AcceptEdits));
        assert_eq!(
            PermissionMode::after(Some(Default), &[AcceptEdits, Plan, Auto]),
            None
        );
    }

    #[test]
    fn tower_offers_no_mode_that_does_without_asking_altogether() {
        assert!(!PermissionMode::OFFERED.contains(&PermissionMode::BypassPermissions));
        assert!(!PermissionMode::OFFERED.contains(&PermissionMode::DontAsk));
    }

    #[test]
    fn the_end_of_a_transcript_names_no_permission_mode() {
        // The format of transcripts is internal, and it is not known whether a new process
        // goes on in the mode of the one before: Tower shows only what a process said.
        let end = r#"{"type":"user","permissionMode":"plan","message":{"content":"Hi"}}"#;

        assert_eq!(of_transcript_end(end).permission_mode, None);
    }

    #[test]
    fn an_answer_says_how_full_the_context_is() {
        let line = json!({"type": "assistant", "message": {"model": "claude-fable-5-2", "usage": {
            "input_tokens": 10, "cache_read_input_tokens": 50_000,
            "cache_creation_input_tokens": 2_000, "output_tokens": 990}}});

        let details = of_line(&line).unwrap();

        assert_eq!(details.context_tokens, Some(53_000));
        assert_eq!(details.model.as_deref(), Some("claude-fable-5-2"));
    }

    #[test]
    fn the_end_of_a_turn_says_the_cost_and_the_size_of_the_context() {
        let line = json!({"type": "result", "total_cost_usd": 0.1234, "modelUsage": {
            "claude-fable-5-2": {"contextWindow": 1_000_000},
            "claude-haiku-5-5": {"contextWindow": 200_000}}});

        let details = of_line(&line).unwrap();

        assert_eq!(details.cost_milli_usd, Some(123));
        assert_eq!(details.context_window, Some(1_000_000));
    }

    #[test]
    fn a_line_that_says_nothing_about_the_session_gives_nothing() {
        let answer = json!({"type": "assistant", "message": {"content": []}});
        let end = json!({"type": "result", "subtype": "success"});
        let user = json!({"type": "user", "message": {"content": "Hi"}});

        assert_eq!(of_line(&answer), None);
        assert_eq!(of_line(&end), None);
        assert_eq!(of_line(&user), None);
    }

    #[test]
    fn an_answer_claude_code_wrote_itself_names_no_model() {
        let line = json!({"type": "assistant", "message": {"model": "<synthetic>", "usage": {
            "input_tokens": 0, "output_tokens": 0}}});

        let details = of_line(&line).unwrap();

        assert_eq!(details.model, None);
    }

    #[test]
    fn the_answer_to_a_model_change_names_the_new_model() {
        let line = json!({"type": "assistant", "message": {"model": "<synthetic>", "content": [
            {"type": "text", "text": "Set model to `Opus 5.5` for this session only"}]}});

        assert_eq!(of_line(&line).unwrap().model.as_deref(), Some("Opus 5.5"));
    }

    #[test]
    fn a_transcript_names_the_model_a_change_set() {
        let end = [
            json!({"type": "system", "subtype": "init", "model": "claude-fable-5-2"}),
            json!({"type": "system", "subtype": "local_command",
                "content": "<local-command-stdout>Set model to `Opus 5.5` for this session only</local-command-stdout>"}),
        ]
        .map(|line| line.to_string())
        .join("\n");

        assert_eq!(of_transcript_end(&end).model.as_deref(), Some("Opus 5.5"));
    }

    #[test]
    fn another_answer_claude_code_wrote_itself_leaves_the_model() {
        let line = json!({"type": "assistant", "message": {"model": "<synthetic>", "content": [
            {"type": "text", "text": "Set model to nothing"}]}});

        assert_eq!(of_line(&line).and_then(|details| details.model), None);
    }

    #[test]
    fn what_a_line_does_not_mention_stays_as_it_was() {
        let mut details = SessionDetails {
            model: Some("claude-fable-5-2".to_string()),
            permission_mode: Some(PermissionMode::Plan),
            context_tokens: Some(100),
            ..SessionDetails::default()
        };

        let changed = details.update(&SessionDetails {
            context_tokens: Some(200),
            ..SessionDetails::default()
        });

        assert!(changed);
        assert_eq!(details.model.as_deref(), Some("claude-fable-5-2"));
        assert_eq!(details.permission_mode, Some(PermissionMode::Plan));
        assert_eq!(details.context_tokens, Some(200));
    }

    #[test]
    fn the_end_of_a_transcript_gives_the_latest_details_without_subagents() {
        let end = [
            r#"{"type":"assistant","message":{"model":"claude-fable-5-2","usage":{"input_tokens":100,"output_tokens":5}}}"#,
            r#"{"type":"assistant","isSidechain":true,"message":{"model":"claude-haiku-5-5","usage":{"input_tokens":9,"output_tokens":1}}}"#,
            "broken",
        ]
        .join("\n");

        let details = of_transcript_end(&end);

        assert_eq!(details.model.as_deref(), Some("claude-fable-5-2"));
        assert_eq!(details.context_tokens, Some(105));
    }
}
