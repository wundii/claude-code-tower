//! Merge requests from the REST API of GitLab, version 4 (spec 0027).

use std::fmt::Write;

use serde_json::{Value, json};
use sha1::{Digest, Sha1};

use crate::forge::{
    ApproveFailure, ApproveStep, CommentPlace, Discussion, ForgeError, ForgeUser, LinePosition,
    LineRef, MergeRequest, Note, Pipeline, PipelineState, Reviewer,
};
use crate::forge_client::{
    Approval, ApproveDone, Client, Forge, Outgoing, each_at_once, escaped, line, seconds,
    some_text, text,
};
use crate::forge_http::Method;

pub struct GitLab;

/// Where the merge requests of a project are.
fn requests_of(client: &Client, project: &str) -> String {
    format!(
        "{}/projects/{}/merge_requests",
        client.api(),
        escaped(project)
    )
}

pub(crate) fn user(value: &Value) -> ForgeUser {
    ForgeUser {
        user: text(&value["username"]),
        name: some_text(&value["name"]),
    }
}

fn pipeline(value: &Value) -> Option<Pipeline> {
    let state = match value["status"].as_str()? {
        "created" | "waiting_for_resource" | "preparing" | "pending" | "scheduled" => {
            PipelineState::Pending
        }
        "running" => PipelineState::Running,
        "success" => PipelineState::Success,
        "failed" => PipelineState::Failed,
        "canceled" | "canceling" => PipelineState::Canceled,
        "skipped" => PipelineState::Skipped,
        "manual" => PipelineState::Manual,
        _ => return None,
    };
    Some(Pipeline {
        state,
        web_url: some_text(&value["web_url"]),
        duration_seconds: value["duration"].as_f64().and_then(whole_seconds),
    })
}

/// Whole seconds of a duration GitLab gives with fractions.
// A pipeline runs for hours at most: nothing is lost in the rounding.
#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
fn whole_seconds(seconds: f64) -> Option<u32> {
    (0.0..f64::from(u32::MAX))
        .contains(&seconds)
        .then(|| seconds.round() as u32)
}

fn position(value: &Value) -> Option<LinePosition> {
    if value["position_type"].as_str() != Some("text") {
        return None;
    }
    let start = &value["line_range"]["start"];
    let start = (!start.is_null()).then(|| LineRef {
        old_line: line(&start["old_line"]),
        new_line: line(&start["new_line"]),
    });
    Some(LinePosition {
        path: text(&value["new_path"]),
        old_path: text(&value["old_path"]),
        new_line: line(&value["new_line"]),
        old_line: line(&value["old_line"]),
        start,
        head: some_text(&value["head_sha"]),
        base: some_text(&value["base_sha"]),
    })
}

/// A discussion, without the notes GitLab writes itself ("added 2 commits").
fn discussion(value: &Value) -> Option<Discussion> {
    let notes: Vec<&Value> = value["notes"]
        .as_array()?
        .iter()
        .filter(|note| !note["system"].as_bool().unwrap_or(false))
        .collect();
    let first = notes.first()?;

    Some(Discussion {
        id: text(&value["id"]),
        resolvable: first["resolvable"].as_bool().unwrap_or(false),
        resolved: first["resolved"].as_bool().unwrap_or(false),
        position: position(&first["position"]),
        notes: notes
            .iter()
            .map(|note| Note {
                id: note["id"].to_string(),
                author: user(&note["author"]),
                body: text(&note["body"]),
                created_seconds: seconds(&note["created_at"]),
            })
            .collect(),
    })
}

/// The parts of a merge request its own entry in the list already holds.
fn from_list(value: &Value) -> MergeRequest {
    MergeRequest {
        number: value["iid"]
            .as_u64()
            .and_then(|number| u32::try_from(number).ok())
            .unwrap_or_default(),
        title: text(&value["title"]),
        description: text(&value["description"]),
        source_branch: text(&value["source_branch"]),
        target_branch: text(&value["target_branch"]),
        author: user(&value["author"]),
        draft: value["draft"]
            .as_bool()
            .or_else(|| value["work_in_progress"].as_bool())
            .unwrap_or(false),
        labels: value["labels"]
            .as_array()
            .map_or_default(|labels| labels.iter().filter_map(some_text).collect()),
        updated_seconds: seconds(&value["updated_at"]),
        web_url: text(&value["web_url"]),
        head: text(&value["sha"]),
        base: some_text(&value["diff_refs"]["base_sha"]),
        start: some_text(&value["diff_refs"]["start_sha"]),
        reviewers: value["reviewers"].as_array().map_or_default(|reviewers| {
            reviewers
                .iter()
                .map(|reviewer| Reviewer {
                    user: user(reviewer),
                    approved: false,
                })
                .collect()
        }),
        approved_by: Vec::new(),
        pipeline: pipeline(&value["head_pipeline"]),
        discussions: Vec::new(),
    }
}

/// Completes a merge request with what only its own requests tell: pipeline, approvals and
/// discussions.
fn completed(
    client: &Client,
    project: &str,
    request: MergeRequest,
) -> Result<MergeRequest, ForgeError> {
    let address = format!("{}/{}", requests_of(client, project), request.number);
    let single = client.get(&address)?;
    completed_with(client, &address, request, &single)
}

/// Adds what only the single merge request, its approvals and discussions tell.
fn completed_with(
    client: &Client,
    address: &str,
    mut request: MergeRequest,
    single: &Value,
) -> Result<MergeRequest, ForgeError> {
    request.pipeline = pipeline(&single["head_pipeline"]);
    request.base = some_text(&single["diff_refs"]["base_sha"]);
    request.start = some_text(&single["diff_refs"]["start_sha"]);
    if let Some(head) = some_text(&single["diff_refs"]["head_sha"]) {
        request.head = head;
    }

    let approvals = client.get(&format!("{address}/approvals"))?;
    request.approved_by = approvals["approved_by"].as_array().map_or_default(|all| {
        all.iter()
            .map(|one| text(&one["user"]["username"]))
            .collect()
    });
    for reviewer in &mut request.reviewers {
        reviewer.approved = request.approved_by.contains(&reviewer.user.user);
    }

    request.discussions = client
        .get_all(&format!("{address}/discussions"))?
        .iter()
        .filter_map(discussion)
        .collect();

    Ok(request)
}

/// The SHA-1 of a path, as GitLab writes it into the code of a line.
fn path_code(path: &str) -> String {
    Sha1::digest(path.as_bytes())
        .iter()
        .fold(String::new(), |mut code, byte| {
            let _ = write!(code, "{byte:02x}");
            code
        })
}

/// Which side a line is on: `new`, `old`, or none for a line both sides have.
fn side(line: LineRef) -> Value {
    match (line.old_line, line.new_line) {
        (None, Some(_)) => json!("new"),
        (Some(_), None) => json!("old"),
        _ => Value::Null,
    }
}

/// Where GitLab puts a comment on a line, or from one line to another.
fn position_of(
    request: &MergeRequest,
    place: &CommentPlace,
    counters: Option<((u32, u32), (u32, u32))>,
) -> Value {
    let mut position = json!({
        "position_type": "text",
        "base_sha": place.base,
        "start_sha": request.start.as_deref().unwrap_or(&place.base),
        "head_sha": place.head,
        "old_path": place.old_path,
        "new_path": place.path,
    });
    if let Some(new_line) = place.line.new_line {
        position["new_line"] = json!(new_line);
    }
    if let Some(old_line) = place.line.old_line {
        position["old_line"] = json!(old_line);
    }
    if let (Some(start), Some((first, last))) = (place.start, counters) {
        let code = path_code(&place.path);
        let end = |line: LineRef, (old, new): (u32, u32)| {
            json!({
                "line_code": format!("{code}_{old}_{new}"),
                "type": side(line),
                "old_line": line.old_line,
                "new_line": line.new_line,
            })
        };
        position["line_range"] = json!({
            "start": end(start, first),
            "end": end(place.line, last),
        });
    }
    position
}

/// A comment as GitLab takes it, under `key` (`body` for a discussion, `note` for a draft).
fn comment_body(request: &MergeRequest, comment: &Outgoing, key: &str) -> Value {
    let mut body = json!({ key: comment.body });
    if let Some(place) = &comment.place {
        body["position"] = position_of(request, place, comment.counters);
    }
    body
}

impl Forge for GitLab {
    fn merge_requests(
        &self,
        client: &Client,
        project: &str,
    ) -> Result<Vec<MergeRequest>, ForgeError> {
        let listed: Vec<MergeRequest> = client
            .get_all(&format!("{}?state=opened", requests_of(client, project)))?
            .iter()
            .map(from_list)
            .collect();

        each_at_once(&listed, |request| {
            completed(client, project, request.clone())
        })
        .into_iter()
        .collect()
    }

    fn merge_request(
        &self,
        client: &Client,
        project: &str,
        number: u32,
    ) -> Result<MergeRequest, ForgeError> {
        let address = format!("{}/{number}", requests_of(client, project));
        let single = client.get(&address)?;
        completed_with(client, &address, from_list(&single), &single)
    }

    fn comment(
        &self,
        client: &Client,
        project: &str,
        request: &MergeRequest,
        comment: &Outgoing,
    ) -> Result<(), ForgeError> {
        let address = format!(
            "{}/{}/discussions",
            requests_of(client, project),
            request.number
        );
        client.send(
            Method::Post,
            &address,
            Some(&comment_body(request, comment, "body")),
        )?;
        Ok(())
    }

    fn publish(
        &self,
        client: &Client,
        project: &str,
        request: &MergeRequest,
        comments: &[Outgoing],
    ) -> Result<(), ForgeError> {
        let drafts = format!(
            "{}/{}/draft_notes",
            requests_of(client, project),
            request.number
        );
        let mut written = Vec::new();
        for comment in comments {
            match client.send(
                Method::Post,
                &drafts,
                Some(&comment_body(request, comment, "note")),
            ) {
                Ok(draft) => written.push(draft["id"].to_string()),
                Err(error) => {
                    // Nothing goes half: what was written so far is taken back.
                    for id in written {
                        let _ = client.send(Method::Delete, &format!("{drafts}/{id}"), None);
                    }
                    return Err(error);
                }
            }
        }
        client.send(Method::Post, &format!("{drafts}/bulk_publish"), None)?;
        Ok(())
    }

    fn reply(
        &self,
        client: &Client,
        project: &str,
        number: u32,
        discussion: &Discussion,
        body: &str,
    ) -> Result<(), ForgeError> {
        let address = format!(
            "{}/{number}/discussions/{}/notes",
            requests_of(client, project),
            escaped(&discussion.id)
        );
        client.send(Method::Post, &address, Some(&json!({ "body": body })))?;
        Ok(())
    }

    fn resolve(
        &self,
        client: &Client,
        project: &str,
        number: u32,
        discussion: &Discussion,
        resolved: bool,
    ) -> Result<(), ForgeError> {
        let address = format!(
            "{}/{number}/discussions/{}?resolved={resolved}",
            requests_of(client, project),
            escaped(&discussion.id)
        );
        client.send(Method::Put, &address, None)?;
        Ok(())
    }

    fn members(
        &self,
        client: &Client,
        project: &str,
        search: &str,
    ) -> Result<Vec<ForgeUser>, ForgeError> {
        let address = format!(
            "{}/projects/{}/members/all?query={}&per_page=20",
            client.api(),
            escaped(project),
            escaped(search)
        );
        let members = client.get(&address)?;
        Ok(members.as_array().map_or_default(|all| {
            all.iter()
                .filter(|member| member["state"].as_str() != Some("blocked"))
                .map(user)
                .collect()
        }))
    }

    fn set_reviewers(
        &self,
        client: &Client,
        project: &str,
        request: &MergeRequest,
        reviewers: &[String],
    ) -> Result<(), ForgeError> {
        // GitLab takes reviewers by their number, which only the users API tells.
        let mut ids = Vec::new();
        for reviewer in reviewers {
            let found = client.get(&format!(
                "{}/users?username={}",
                client.api(),
                escaped(reviewer)
            ))?;
            match found[0]["id"].as_u64() {
                Some(id) => ids.push(id),
                None => return Err(client.unexpected(404, reviewer)),
            }
        }
        client.send(
            Method::Put,
            &format!("{}/{}", requests_of(client, project), request.number),
            Some(&json!({ "reviewer_ids": ids })),
        )?;
        Ok(())
    }

    fn approve(
        &self,
        client: &Client,
        project: &str,
        request: &MergeRequest,
        approval: &Approval,
    ) -> ApproveDone {
        let address = format!("{}/{}", requests_of(client, project), request.number);
        let mut done = ApproveDone::default();

        if !approval.draft.is_empty() {
            match self.publish(client, project, request, &approval.draft) {
                Ok(()) => done.draft_sent = true,
                Err(error) => done.failures.push(ApproveFailure {
                    step: ApproveStep::Draft,
                    error,
                }),
            }
        }
        if !approval.comment.trim().is_empty() {
            match client.send(
                Method::Post,
                &format!("{address}/discussions"),
                Some(&json!({ "body": approval.comment })),
            ) {
                Ok(discussion) if approval.resolve => {
                    let id = text(&discussion["id"]);
                    if let Err(error) = client.send(
                        Method::Put,
                        &format!("{address}/discussions/{}?resolved=true", escaped(&id)),
                        None,
                    ) {
                        done.failures.push(ApproveFailure {
                            step: ApproveStep::Resolve,
                            error,
                        });
                    }
                }
                Ok(_) => {}
                Err(error) => done.failures.push(ApproveFailure {
                    step: ApproveStep::Comment,
                    error,
                }),
            }
        }
        if let Err(error) = client.send(Method::Post, &format!("{address}/approve"), None) {
            done.failures.push(ApproveFailure {
                step: ApproveStep::Approve,
                error,
            });
        }
        done
    }

    fn unapprove(
        &self,
        client: &Client,
        project: &str,
        request: &MergeRequest,
        _me: &str,
    ) -> Result<(), ForgeError> {
        client.send(
            Method::Post,
            &format!(
                "{}/{}/unapprove",
                requests_of(client, project),
                request.number
            ),
            None,
        )?;
        Ok(())
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::forge::ForgeKind;
    use crate::forge_http::ScriptedHttp;

    pub(crate) const API: &str =
        "https://git.example.com/api/v4/projects/team%2Ftower/merge_requests";

    pub(crate) const LIST: &str = r#"[{
        "iid": 482, "title": "FB-1234: Rechnungen als PDF", "description": "Macht **PDF**.",
        "source_branch": "feature/pdf", "target_branch": "main",
        "author": {"username": "kollege", "name": "Kai Kollege"},
        "draft": false, "labels": ["backend"], "updated_at": "2026-12-16T10:00:00Z",
        "web_url": "https://git.example.com/team/tower/-/merge_requests/482", "sha": "head1",
        "reviewers": [{"username": "aw", "name": "Andreas"}, {"username": "eva", "name": null}]
    }]"#;

    pub(crate) const SINGLE: &str = r#"{
        "iid": 482, "sha": "head1",
        "title": "FB-1234: Rechnungen als PDF", "description": "Macht **PDF**.",
        "source_branch": "feature/pdf", "target_branch": "main",
        "author": {"username": "kollege", "name": "Kai Kollege"},
        "draft": false, "labels": ["backend"], "updated_at": "2026-12-16T10:00:00Z",
        "web_url": "https://git.example.com/team/tower/-/merge_requests/482",
        "reviewers": [{"username": "aw", "name": "Andreas"}, {"username": "eva", "name": null}],
        "head_pipeline": {"status": "failed", "web_url": "https://git.example.com/p/1", "duration": 312.4},
        "diff_refs": {"base_sha": "base1", "head_sha": "head1", "start_sha": "base1"}
    }"#;

    pub(crate) const APPROVALS: &str = r#"{"approved_by": [{"user": {"username": "eva"}}]}"#;

    pub(crate) const DISCUSSIONS: &str = r#"[
        {"id": "d1", "notes": [{"id": 1, "system": false, "resolvable": true, "resolved": false,
          "body": "Warum?", "author": {"username": "eva", "name": "Eva"}, "created_at": "2026-12-16T11:00:00Z",
          "position": {"position_type": "text", "new_path": "src/a.rs", "old_path": "src/a.rs",
            "new_line": 12, "old_line": null, "head_sha": "head1",
            "line_range": {"start": {"old_line": null, "new_line": 10}, "end": {"old_line": null, "new_line": 12}}}},
          {"id": 2, "system": false, "resolvable": true, "resolved": false, "body": "Darum.",
           "author": {"username": "kollege"}, "created_at": "2026-12-16T12:00:00Z"}]},
        {"id": "d2", "notes": [{"id": 3, "system": true, "body": "added 1 commit", "author": {"username": "kollege"}}]},
        {"id": "d3", "notes": [{"id": 4, "system": false, "resolvable": false, "body": "Schön.",
          "author": {"username": "aw"}, "created_at": "2026-12-16T13:00:00Z"}]}
    ]"#;

    /// A GitLab with one open merge request, `!482`.
    pub(crate) fn answering(http: &ScriptedHttp) {
        http.answer(
            &format!("{API}?state=opened&per_page=100&page=1"),
            200,
            LIST,
        );
        http.answer(&format!("{API}/482"), 200, SINGLE);
        http.answer(&format!("{API}/482/approvals"), 200, APPROVALS);
        http.answer(
            &format!("{API}/482/discussions?per_page=100&page=1"),
            200,
            DISCUSSIONS,
        );
    }

    fn client(http: &ScriptedHttp) -> Client<'_> {
        Client {
            http,
            kind: ForgeKind::GitLab,
            host: "git.example.com",
            web: "https://git.example.com",
            token: "glpat-x",
        }
    }

    #[test]
    fn reads_the_open_merge_requests_with_everything_about_them() {
        let http = ScriptedHttp::default();
        answering(&http);

        let requests = GitLab.merge_requests(&client(&http), "team/tower").unwrap();

        assert_eq!(requests.len(), 1);
        let request = &requests[0];
        assert_eq!(request.number, 482);
        assert_eq!(request.author.name.as_deref(), Some("Kai Kollege"));
        assert_eq!(request.base.as_deref(), Some("base1"));
        assert_eq!(
            request.pipeline,
            Some(Pipeline {
                state: PipelineState::Failed,
                web_url: Some("https://git.example.com/p/1".to_string()),
                duration_seconds: Some(312),
            })
        );
        assert_eq!(
            request
                .reviewers
                .iter()
                .map(|reviewer| (reviewer.user.user.as_str(), reviewer.approved))
                .collect::<Vec<_>>(),
            vec![("aw", false), ("eva", true)]
        );
    }

    fn place(start: Option<LineRef>) -> CommentPlace {
        CommentPlace {
            path: "src/a.rs".to_string(),
            old_path: "src/a.rs".to_string(),
            line: LineRef {
                old_line: None,
                new_line: Some(12),
            },
            start,
            base: "base1".to_string(),
            head: "head1".to_string(),
        }
    }

    fn sent(http: &ScriptedHttp) -> Vec<String> {
        http.asked()
            .into_iter()
            .filter(|line| !line.starts_with("https://"))
            .map(|line| line.replace(" PRIVATE-TOKEN=glpat-x", ""))
            .collect()
    }

    #[test]
    fn writes_a_comment_on_several_lines_with_the_codes_of_its_lines() {
        let http = ScriptedHttp::default();
        answering(&http);
        http.answer_to(Method::Post, &format!("{API}/482/discussions"), 201, "{}");
        let request = GitLab
            .merge_request(&client(&http), "team/tower", 482)
            .unwrap();
        let comment = Outgoing {
            body: "Warum?".to_string(),
            place: Some(place(Some(LineRef {
                old_line: Some(9),
                new_line: Some(10),
            }))),
            counters: Some(((9, 10), (11, 12))),
        };

        GitLab
            .comment(&client(&http), "team/tower", &request, &comment)
            .unwrap();

        let sent = sent(&http);
        assert_eq!(sent.len(), 1);
        let body: Value = serde_json::from_str(
            sent[0]
                .strip_prefix(&format!("POST {API}/482/discussions "))
                .unwrap(),
        )
        .unwrap();
        let code = path_code("src/a.rs");
        assert_eq!(body["body"], "Warum?");
        assert_eq!(body["position"]["new_line"], 12);
        assert_eq!(body["position"]["start_sha"], "base1");
        assert_eq!(
            body["position"]["line_range"]["start"]["line_code"],
            format!("{code}_9_10")
        );
        assert_eq!(body["position"]["line_range"]["start"]["type"], Value::Null);
        assert_eq!(body["position"]["line_range"]["end"]["type"], "new");
        assert_eq!(
            body["position"]["line_range"]["end"]["line_code"],
            format!("{code}_11_12")
        );
    }

    #[test]
    fn the_code_of_a_path_is_its_sha1() {
        assert_eq!(path_code("a"), "86f7e437faa5a7fce15d1ddcb9eaeaea377667b8");
    }

    #[test]
    fn publishes_the_draft_as_draft_notes_at_once() {
        let http = ScriptedHttp::default();
        answering(&http);
        http.answer_to(
            Method::Post,
            &format!("{API}/482/draft_notes"),
            201,
            r#"{"id": 7}"#,
        );
        http.answer_to(
            Method::Post,
            &format!("{API}/482/draft_notes/bulk_publish"),
            204,
            "",
        );
        let request = GitLab
            .merge_request(&client(&http), "team/tower", 482)
            .unwrap();
        let general = Outgoing {
            body: "Gut so.".to_string(),
            place: None,
            counters: None,
        };

        GitLab
            .publish(
                &client(&http),
                "team/tower",
                &request,
                &[general.clone(), general],
            )
            .unwrap();

        assert_eq!(
            sent(&http),
            vec![
                format!(r#"POST {API}/482/draft_notes {{"note":"Gut so."}}"#),
                format!(r#"POST {API}/482/draft_notes {{"note":"Gut so."}}"#),
                format!("POST {API}/482/draft_notes/bulk_publish"),
            ]
        );
    }

    #[test]
    fn publishes_nothing_when_a_comment_of_the_draft_is_refused() {
        let http = ScriptedHttp::default();
        answering(&http);
        http.answer_to(
            Method::Post,
            &format!("{API}/482/draft_notes"),
            422,
            r#"{"message": "line_code is invalid"}"#,
        );
        let request = GitLab
            .merge_request(&client(&http), "team/tower", 482)
            .unwrap();
        let on_line = Outgoing {
            body: "Hier".to_string(),
            place: Some(place(None)),
            counters: None,
        };

        let result = GitLab.publish(&client(&http), "team/tower", &request, &[on_line]);

        assert!(matches!(
            result,
            Err(ForgeError::Server { status: 422, .. })
        ));
        assert!(!sent(&http).iter().any(|line| line.contains("bulk_publish")));
    }

    #[test]
    fn answers_and_resolves_a_discussion() {
        let http = ScriptedHttp::default();
        answering(&http);
        http.answer_to(
            Method::Post,
            &format!("{API}/482/discussions/d1/notes"),
            201,
            "{}",
        );
        http.answer_to(
            Method::Put,
            &format!("{API}/482/discussions/d1?resolved=true"),
            200,
            "{}",
        );
        let request = GitLab
            .merge_request(&client(&http), "team/tower", 482)
            .unwrap();
        let discussion = &request.discussions[0];

        GitLab
            .reply(&client(&http), "team/tower", 482, discussion, "Erledigt.")
            .unwrap();
        GitLab
            .resolve(&client(&http), "team/tower", 482, discussion, true)
            .unwrap();

        assert_eq!(
            sent(&http),
            vec![
                format!(r#"POST {API}/482/discussions/d1/notes {{"body":"Erledigt."}}"#),
                format!("PUT {API}/482/discussions/d1?resolved=true"),
            ]
        );
    }

    #[test]
    fn approves_after_the_draft_with_a_comment_marked_as_done() {
        let http = ScriptedHttp::default();
        answering(&http);
        http.answer_to(
            Method::Post,
            &format!("{API}/482/draft_notes"),
            201,
            r#"{"id": 7}"#,
        );
        http.answer_to(
            Method::Post,
            &format!("{API}/482/draft_notes/bulk_publish"),
            204,
            "",
        );
        http.answer_to(
            Method::Post,
            &format!("{API}/482/discussions"),
            201,
            r#"{"id": "d9"}"#,
        );
        http.answer_to(
            Method::Put,
            &format!("{API}/482/discussions/d9?resolved=true"),
            200,
            "{}",
        );
        http.answer_to(Method::Post, &format!("{API}/482/approve"), 201, "{}");
        let request = GitLab
            .merge_request(&client(&http), "team/tower", 482)
            .unwrap();
        let approval = Approval {
            comment: "Sieht gut aus.".to_string(),
            resolve: true,
            draft: vec![Outgoing {
                body: "Hier".to_string(),
                place: None,
                counters: None,
            }],
        };

        let done = GitLab.approve(&client(&http), "team/tower", &request, &approval);

        assert_eq!(done.failures, Vec::new());
        assert!(done.draft_sent);
        assert_eq!(
            sent(&http),
            vec![
                format!(r#"POST {API}/482/draft_notes {{"note":"Hier"}}"#),
                format!("POST {API}/482/draft_notes/bulk_publish"),
                format!(r#"POST {API}/482/discussions {{"body":"Sieht gut aus."}}"#),
                format!("PUT {API}/482/discussions/d9?resolved=true"),
                format!("POST {API}/482/approve"),
            ]
        );
    }

    #[test]
    fn a_refused_approve_leaves_the_comment_done() {
        let http = ScriptedHttp::default();
        answering(&http);
        http.answer_to(
            Method::Post,
            &format!("{API}/482/discussions"),
            201,
            r#"{"id": "d9"}"#,
        );
        http.answer_to(
            Method::Post,
            &format!("{API}/482/approve"),
            401,
            r#"{"message": "401 Unauthorized"}"#,
        );
        let request = GitLab
            .merge_request(&client(&http), "team/tower", 482)
            .unwrap();
        let approval = Approval {
            comment: "Gut.".to_string(),
            resolve: false,
            draft: Vec::new(),
        };

        let done = GitLab.approve(&client(&http), "team/tower", &request, &approval);

        assert_eq!(done.failures.len(), 1);
        assert_eq!(done.failures[0].step, ApproveStep::Approve);
        assert_eq!(sent(&http).len(), 2);
    }

    #[test]
    fn sets_reviewers_by_their_numbers() {
        let http = ScriptedHttp::default();
        answering(&http);
        http.answer(
            "https://git.example.com/api/v4/users?username=eva",
            200,
            r#"[{"id": 12, "username": "eva"}]"#,
        );
        http.answer_to(Method::Put, &format!("{API}/482"), 200, "{}");
        let request = GitLab
            .merge_request(&client(&http), "team/tower", 482)
            .unwrap();

        GitLab
            .set_reviewers(&client(&http), "team/tower", &request, &["eva".to_string()])
            .unwrap();

        assert_eq!(
            sent(&http),
            vec![format!(r#"PUT {API}/482 {{"reviewer_ids":[12]}}"#)]
        );
    }

    #[test]
    fn finds_members_by_name() {
        let http = ScriptedHttp::default();
        http.answer(
            "https://git.example.com/api/v4/projects/team%2Ftower/members/all?query=ev&per_page=20",
            200,
            r#"[{"username": "eva", "name": "Eva", "state": "active"},
                {"username": "evil", "name": "Ev", "state": "blocked"}]"#,
        );

        let members = GitLab.members(&client(&http), "team/tower", "ev").unwrap();

        assert_eq!(
            members,
            vec![ForgeUser {
                user: "eva".to_string(),
                name: Some("Eva".to_string())
            }]
        );
    }

    #[test]
    fn reads_discussions_without_what_gitlab_writes_itself() {
        let http = ScriptedHttp::default();
        answering(&http);

        let request = GitLab
            .merge_request(&client(&http), "team/tower", 482)
            .unwrap();

        assert_eq!(request.discussions.len(), 2);
        let on_lines = &request.discussions[0];
        assert_eq!(on_lines.notes.len(), 2);
        let position = on_lines.position.as_ref().unwrap();
        assert_eq!(position.new_line, Some(12));
        assert_eq!(
            position.start,
            Some(LineRef {
                old_line: None,
                new_line: Some(10)
            })
        );
        assert_eq!(request.open_discussions(), 1);
        assert_eq!(request.discussions[1].position, None);
    }
}
