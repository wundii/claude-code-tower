//! Pull requests from the REST API of GitHub, review threads from its GraphQL API, which alone
//! knows whether a thread is resolved (spec 0027).

use std::collections::BTreeMap;

use serde_json::{Value, json};

use crate::forge::{
    ApproveFailure, ApproveStep, CommentPlace, Discussion, ForgeError, ForgeUser, LinePosition,
    LineRef, MergeRequest, Note, Pipeline, PipelineState, Reviewer,
};
use crate::forge_client::{
    Approval, ApproveDone, Client, Forge, Outgoing, each_at_once, line, seconds, some_text, text,
};
use crate::forge_http::Method;

pub struct GitHub;

/// The review threads of a pull request with their comments.
const THREADS: &str = "query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      reviewThreads(first: 100) {
        nodes {
          id isResolved path line startLine originalLine originalStartLine diffSide startDiffSide
          comments(first: 100) {
            nodes { databaseId body createdAt author { login } originalCommit { oid } }
          }
        }
      }
    }
  }
}";

pub(crate) fn user(value: &Value) -> ForgeUser {
    ForgeUser {
        user: text(&value["login"]),
        name: some_text(&value["name"]),
    }
}

fn pulls_of(client: &Client, project: &str) -> String {
    format!("{}/repos/{project}/pulls", client.api())
}

fn from_list(value: &Value) -> MergeRequest {
    MergeRequest {
        number: value["number"]
            .as_u64()
            .and_then(|number| u32::try_from(number).ok())
            .unwrap_or_default(),
        title: text(&value["title"]),
        description: text(&value["body"]),
        source_branch: text(&value["head"]["ref"]),
        target_branch: text(&value["base"]["ref"]),
        author: user(&value["user"]),
        draft: value["draft"].as_bool().unwrap_or(false),
        labels: value["labels"].as_array().map_or_default(|labels| {
            labels
                .iter()
                .filter_map(|label| some_text(&label["name"]))
                .collect()
        }),
        updated_seconds: seconds(&value["updated_at"]),
        web_url: text(&value["html_url"]),
        head: text(&value["head"]["sha"]),
        base: some_text(&value["base"]["sha"]),
        reviewers: value["requested_reviewers"]
            .as_array()
            .map_or_default(|all| {
                all.iter()
                    .map(|reviewer| Reviewer {
                        user: user(reviewer),
                        approved: false,
                    })
                    .collect()
            }),
        start: None,
        approved_by: Vec::new(),
        pipeline: None,
        discussions: Vec::new(),
    }
}

/// The checks of the head commit taken together, like the dot GitHub shows.
fn pipeline(checks: &Value, web_url: &str) -> Option<Pipeline> {
    let runs = checks["check_runs"].as_array()?;
    if runs.is_empty() {
        return None;
    }
    let conclusions: Vec<&str> = runs
        .iter()
        .map(|run| run["conclusion"].as_str().unwrap_or_default())
        .collect();
    let statuses: Vec<&str> = runs
        .iter()
        .map(|run| run["status"].as_str().unwrap_or_default())
        .collect();

    let state = if conclusions
        .iter()
        .any(|done| matches!(*done, "failure" | "timed_out" | "startup_failure"))
    {
        PipelineState::Failed
    } else if statuses.contains(&"in_progress") {
        PipelineState::Running
    } else if statuses.iter().any(|status| *status != "completed") {
        PipelineState::Pending
    } else if conclusions.contains(&"action_required") {
        PipelineState::Manual
    } else if conclusions.contains(&"cancelled") {
        PipelineState::Canceled
    } else if conclusions.iter().all(|done| *done == "skipped") {
        PipelineState::Skipped
    } else {
        PipelineState::Success
    };

    Some(Pipeline {
        state,
        web_url: Some(format!("{web_url}/checks")),
        duration_seconds: None,
    })
}

fn thread(value: &Value) -> Option<Discussion> {
    let comments = value["comments"]["nodes"].as_array()?;
    comments.first()?;
    let on_left = |side: &Value| side.as_str() == Some("LEFT");
    let number = |now: &Value, before: &Value| line(now).or_else(|| line(before));

    let end = number(&value["line"], &value["originalLine"]);
    let start = number(&value["startLine"], &value["originalStartLine"]).map(|start| {
        if on_left(&value["startDiffSide"]) {
            LineRef {
                old_line: Some(start),
                new_line: None,
            }
        } else {
            LineRef {
                old_line: None,
                new_line: Some(start),
            }
        }
    });
    let left = on_left(&value["diffSide"]);

    Some(Discussion {
        id: text(&value["id"]),
        resolvable: true,
        resolved: value["isResolved"].as_bool().unwrap_or(false),
        position: Some(LinePosition {
            path: text(&value["path"]),
            old_path: text(&value["path"]),
            new_line: if left { None } else { end },
            old_line: if left { end } else { None },
            start,
            head: some_text(&comments[0]["originalCommit"]["oid"]),
            base: None,
        }),
        notes: comments
            .iter()
            .map(|comment| Note {
                id: comment["databaseId"].to_string(),
                author: user(&comment["author"]),
                body: text(&comment["body"]),
                created_seconds: seconds(&comment["createdAt"]),
            })
            .collect(),
    })
}

/// A comment on the pull request as a whole. GitHub has no answers to it, so each one is a
/// discussion of its own.
fn general(value: &Value) -> Discussion {
    Discussion {
        id: format!("issue-{}", value["id"]),
        resolvable: false,
        resolved: false,
        position: None,
        notes: vec![Note {
            id: value["id"].to_string(),
            author: user(&value["user"]),
            body: text(&value["body"]),
            created_seconds: seconds(&value["created_at"]),
        }],
    }
}

fn completed(
    client: &Client,
    project: &str,
    mut request: MergeRequest,
) -> Result<MergeRequest, ForgeError> {
    let address = format!("{}/{}", pulls_of(client, project), request.number);

    // The last word of each reviewer counts; a mere comment changes nothing.
    let mut last_word: BTreeMap<String, (ForgeUser, bool)> = BTreeMap::new();
    for review in client.get_all(&format!("{address}/reviews"))? {
        let state = review["state"].as_str().unwrap_or_default();
        if matches!(state, "COMMENTED" | "PENDING") {
            continue;
        }
        let reviewer = user(&review["user"]);
        last_word.insert(reviewer.user.clone(), (reviewer, state == "APPROVED"));
    }
    request.approved_by = last_word
        .values()
        .filter(|(_, approved)| *approved)
        .map(|(reviewer, _)| reviewer.user.clone())
        .collect();
    for (reviewer, approved) in last_word.into_values() {
        if reviewer.user == request.author.user {
            continue;
        }
        if !request
            .reviewers
            .iter()
            .any(|known| known.user.user == reviewer.user)
        {
            request.reviewers.push(Reviewer {
                user: reviewer,
                approved,
            });
        }
    }
    for reviewer in &mut request.reviewers {
        reviewer.approved = request.approved_by.contains(&reviewer.user.user);
    }

    let checks = client.get(&format!(
        "{}/repos/{project}/commits/{}/check-runs",
        client.api(),
        request.head
    ))?;
    request.pipeline = pipeline(&checks, &request.web_url);

    let (owner, name) = project.split_once('/').unwrap_or((project, ""));
    let query = json!({
        "query": THREADS,
        "variables": {"owner": owner, "name": name, "number": request.number},
    });
    let threads = client.send(
        Method::Post,
        &format!("{}/graphql", client.api()),
        Some(&query),
    )?;
    let mut discussions: Vec<Discussion> = client
        .get_all(&format!(
            "{}/repos/{project}/issues/{}/comments",
            client.api(),
            request.number
        ))?
        .iter()
        .map(general)
        .collect();
    discussions.extend(
        threads["data"]["repository"]["pullRequest"]["reviewThreads"]["nodes"]
            .as_array()
            .map_or_default(|all| all.iter().filter_map(thread).collect::<Vec<_>>()),
    );
    request.discussions = discussions;

    Ok(request)
}

const REPLY: &str = "mutation($thread: ID!, $body: String!) {
  addPullRequestReviewThreadReply(input: {pullRequestReviewThreadId: $thread, body: $body}) {
    comment { id }
  }
}";

const RESOLVE: &str = "mutation($thread: ID!) {
  resolveReviewThread(input: {threadId: $thread}) { thread { id } }
}";

const UNRESOLVE: &str = "mutation($thread: ID!) {
  unresolveReviewThread(input: {threadId: $thread}) { thread { id } }
}";

/// Runs a query or change of the GraphQL API, which answers errors with status 200.
fn graphql(client: &Client, query: &str, variables: &Value) -> Result<Value, ForgeError> {
    let answer = client.send(
        Method::Post,
        &format!("{}/graphql", client.api()),
        Some(&json!({ "query": query, "variables": variables })),
    )?;
    match answer["errors"].as_array() {
        Some(errors) if !errors.is_empty() => {
            Err(client.unexpected(200, &answer["errors"].to_string()))
        }
        _ => Ok(answer),
    }
}

/// The side and number GitHub knows a line by: a line both sides have counts on the right.
fn side_of(line: LineRef) -> (&'static str, Option<u32>) {
    match line.new_line {
        Some(new_line) => ("RIGHT", Some(new_line)),
        None => ("LEFT", line.old_line),
    }
}

/// A comment at lines, as the review comments of GitHub take it.
fn at_lines(place: &CommentPlace, body: &str) -> Value {
    let (side, line) = side_of(place.line);
    let mut comment = json!({ "path": place.path, "body": body, "line": line, "side": side });
    if let Some(start) = place.start {
        let (start_side, start_line) = side_of(start);
        comment["start_line"] = json!(start_line);
        comment["start_side"] = json!(start_side);
    }
    comment
}

/// Answers in a discussion ID starting with `issue-`: a comment on the pull request itself.
fn is_general(discussion: &Discussion) -> bool {
    discussion.id.starts_with("issue-")
}

fn comment_on_issue(
    client: &Client,
    project: &str,
    number: u32,
    body: &str,
) -> Result<(), ForgeError> {
    client.send(
        Method::Post,
        &format!("{}/repos/{project}/issues/{number}/comments", client.api()),
        Some(&json!({ "body": body })),
    )?;
    Ok(())
}

/// Sends a review with the comments at lines; those about the whole stand in its text,
/// after `text`, each set apart by a line (K3, A4).
fn send_review(
    client: &Client,
    project: &str,
    request: &MergeRequest,
    event: &str,
    text: &str,
    comments: &[Outgoing],
) -> Result<(), ForgeError> {
    let general: Vec<&str> = std::iter::once(text)
        .chain(
            comments
                .iter()
                .filter(|comment| comment.place.is_none())
                .map(|comment| comment.body.as_str()),
        )
        .filter(|body| !body.trim().is_empty())
        .collect();
    let at: Vec<Value> = comments
        .iter()
        .filter_map(|comment| Some(at_lines(comment.place.as_ref()?, &comment.body)))
        .collect();
    let head = comments
        .iter()
        .find_map(|comment| comment.place.as_ref().map(|place| place.head.clone()))
        .unwrap_or_else(|| request.head.clone());
    let review = json!({
        "commit_id": head,
        "event": event,
        "body": general.join("\n\n---\n\n"),
        "comments": at,
    });
    client.send(
        Method::Post,
        &format!("{}/{}/reviews", pulls_of(client, project), request.number),
        Some(&review),
    )?;
    Ok(())
}

impl Forge for GitHub {
    fn merge_requests(
        &self,
        client: &Client,
        project: &str,
    ) -> Result<Vec<MergeRequest>, ForgeError> {
        let listed: Vec<MergeRequest> = client
            .get_all(&format!("{}?state=open", pulls_of(client, project)))?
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
        let single = client.get(&format!("{}/{number}", pulls_of(client, project)))?;
        completed(client, project, from_list(&single))
    }

    fn comment(
        &self,
        client: &Client,
        project: &str,
        request: &MergeRequest,
        comment: &Outgoing,
    ) -> Result<(), ForgeError> {
        let Some(place) = &comment.place else {
            return comment_on_issue(client, project, request.number, &comment.body);
        };
        let mut body = at_lines(place, &comment.body);
        body["commit_id"] = json!(place.head);
        client.send(
            Method::Post,
            &format!("{}/{}/comments", pulls_of(client, project), request.number),
            Some(&body),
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
        send_review(client, project, request, "COMMENT", "", comments)
    }

    fn reply(
        &self,
        client: &Client,
        project: &str,
        number: u32,
        discussion: &Discussion,
        body: &str,
    ) -> Result<(), ForgeError> {
        if is_general(discussion) {
            // GitHub has no answers there: the answer is a comment of its own.
            return comment_on_issue(client, project, number, body);
        }
        graphql(
            client,
            REPLY,
            &json!({ "thread": discussion.id, "body": body }),
        )?;
        Ok(())
    }

    fn resolve(
        &self,
        client: &Client,
        _project: &str,
        _number: u32,
        discussion: &Discussion,
        resolved: bool,
    ) -> Result<(), ForgeError> {
        if !discussion.resolvable {
            return Ok(());
        }
        let change = if resolved { RESOLVE } else { UNRESOLVE };
        graphql(client, change, &json!({ "thread": discussion.id }))?;
        Ok(())
    }

    fn members(
        &self,
        client: &Client,
        project: &str,
        search: &str,
    ) -> Result<Vec<ForgeUser>, ForgeError> {
        let search = search.to_lowercase();
        Ok(client
            .get_all(&format!("{}/repos/{project}/collaborators", client.api()))?
            .iter()
            .map(user)
            .filter(|member| member.user.to_lowercase().contains(&search))
            .take(20)
            .collect())
    }

    fn set_reviewers(
        &self,
        client: &Client,
        project: &str,
        request: &MergeRequest,
        reviewers: &[String],
    ) -> Result<(), ForgeError> {
        let now: Vec<&str> = request
            .reviewers
            .iter()
            .map(|reviewer| reviewer.user.user.as_str())
            .collect();
        let added: Vec<&str> = reviewers
            .iter()
            .map(String::as_str)
            .filter(|reviewer| !now.contains(reviewer))
            .collect();
        let removed: Vec<&str> = now
            .iter()
            .copied()
            .filter(|reviewer| !reviewers.iter().any(|kept| kept == reviewer))
            .collect();
        let address = format!(
            "{}/{}/requested_reviewers",
            pulls_of(client, project),
            request.number
        );
        if !added.is_empty() {
            client.send(Method::Post, &address, Some(&json!({ "reviewers": added })))?;
        }
        if !removed.is_empty() {
            client.send(
                Method::Delete,
                &address,
                Some(&json!({ "reviewers": removed })),
            )?;
        }
        Ok(())
    }

    fn approve(
        &self,
        client: &Client,
        project: &str,
        request: &MergeRequest,
        approval: &Approval,
    ) -> ApproveDone {
        // One review holds it all: the draft, the comment and the approve (A4).
        match send_review(
            client,
            project,
            request,
            "APPROVE",
            &approval.comment,
            &approval.draft,
        ) {
            Ok(()) => ApproveDone {
                failures: Vec::new(),
                draft_sent: !approval.draft.is_empty(),
            },
            Err(error) => {
                let mut failures = Vec::new();
                if !approval.draft.is_empty() {
                    failures.push(ApproveFailure {
                        step: ApproveStep::Draft,
                        error: error.clone(),
                    });
                }
                failures.push(ApproveFailure {
                    step: ApproveStep::Approve,
                    error,
                });
                ApproveDone {
                    failures,
                    draft_sent: false,
                }
            }
        }
    }

    fn unapprove(
        &self,
        client: &Client,
        project: &str,
        request: &MergeRequest,
        me: &str,
    ) -> Result<(), ForgeError> {
        let address = format!("{}/{}/reviews", pulls_of(client, project), request.number);
        let reviews = client.get_all(&address)?;
        let Some(approved) = reviews.iter().rev().find(|review| {
            review["state"].as_str() == Some("APPROVED") && user(&review["user"]).user == me
        }) else {
            return Ok(());
        };
        client.send(
            Method::Put,
            &format!("{address}/{}/dismissals", approved["id"]),
            Some(&json!({ "message": "Approval withdrawn", "event": "DISMISS" })),
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::forge::ForgeKind;
    use crate::forge_http::ScriptedHttp;

    const PULLS: &str = "https://api.github.com/repos/me/tower/pulls";

    fn client(http: &ScriptedHttp) -> Client<'_> {
        Client {
            http,
            kind: ForgeKind::GitHub,
            host: "github.com",
            web: "https://github.com",
            token: "gho_x",
        }
    }

    fn answering(http: &ScriptedHttp) {
        http.answer(
            &format!("{PULLS}?state=open&per_page=100&page=1"),
            200,
            r#"[{"number": 7, "title": "Add PDF", "body": null, "draft": true,
                "head": {"ref": "pdf", "sha": "h7"}, "base": {"ref": "main", "sha": "b7"},
                "user": {"login": "octo"}, "labels": [{"name": "ui"}],
                "requested_reviewers": [{"login": "me"}],
                "updated_at": "2026-12-16T10:00:00Z", "html_url": "https://github.com/me/tower/pull/7"}]"#,
        );
        http.answer(
            &format!("{PULLS}/7/reviews?per_page=100&page=1"),
            200,
            r#"[{"user": {"login": "eva"}, "state": "APPROVED"},
                {"user": {"login": "max"}, "state": "APPROVED"},
                {"user": {"login": "max"}, "state": "CHANGES_REQUESTED"},
                {"user": {"login": "eva"}, "state": "COMMENTED"}]"#,
        );
        http.answer(
            "https://api.github.com/repos/me/tower/commits/h7/check-runs",
            200,
            r#"{"check_runs": [{"status": "completed", "conclusion": "success"},
                               {"status": "in_progress", "conclusion": null}]}"#,
        );
        http.answer(
            "https://api.github.com/repos/me/tower/issues/7/comments?per_page=100&page=1",
            200,
            r#"[{"id": 99, "body": "Nice", "user": {"login": "eva"}, "created_at": "2026-12-16T11:00:00Z"}]"#,
        );
        http.answer_to(
            Method::Post,
            "https://api.github.com/graphql",
            200,
            r#"{"data": {"repository": {"pullRequest": {"reviewThreads": {"nodes": [
                {"id": "T1", "isResolved": false, "path": "src/a.rs", "line": null, "originalLine": 5,
                 "startLine": null, "originalStartLine": null, "diffSide": "LEFT", "startDiffSide": null,
                 "comments": {"nodes": [{"databaseId": 11, "body": "Hm", "createdAt": "2026-12-16T12:00:00Z",
                   "author": {"login": "eva"}, "originalCommit": {"oid": "h6"}}]}}]}}}}}"#,
        );
    }

    #[test]
    fn reads_pull_requests_with_reviews_checks_and_threads() {
        let http = ScriptedHttp::default();
        answering(&http);

        let requests = GitHub.merge_requests(&client(&http), "me/tower").unwrap();
        let request = &requests[0];

        assert!(request.draft);
        assert_eq!(request.description, "");
        assert_eq!(request.approved_by, vec!["eva".to_string()]);
        assert_eq!(
            request
                .reviewers
                .iter()
                .map(|reviewer| (reviewer.user.user.as_str(), reviewer.approved))
                .collect::<Vec<_>>(),
            vec![("me", false), ("eva", true), ("max", false)]
        );
        assert_eq!(
            request.pipeline.as_ref().unwrap().state,
            PipelineState::Running
        );
        assert_eq!(request.discussions.len(), 2);
        let position = request.discussions[1].position.as_ref().unwrap();
        assert_eq!((position.old_line, position.new_line), (Some(5), None));
        assert_eq!(request.open_discussions(), 1);
    }

    fn sent(http: &ScriptedHttp) -> Vec<String> {
        http.asked()
            .into_iter()
            .filter(|line| !line.starts_with("https://"))
            .map(|line| {
                line.replace(" Authorization=Bearer gho_x", "")
                    .replace(" Accept=application/vnd.github+json", "")
            })
            .collect()
    }

    fn body_of(line: &str, prefix: &str) -> Value {
        serde_json::from_str(line.strip_prefix(prefix).unwrap()).unwrap()
    }

    #[test]
    fn publishes_the_draft_as_one_review() {
        let http = ScriptedHttp::default();
        answering(&http);
        http.answer_to(Method::Post, &format!("{PULLS}/7/reviews"), 200, "{}");
        let request = GitHub
            .merge_requests(&client(&http), "me/tower")
            .unwrap()
            .remove(0);
        let place = CommentPlace {
            path: "src/a.rs".to_string(),
            old_path: "src/a.rs".to_string(),
            line: LineRef {
                old_line: Some(4),
                new_line: Some(5),
            },
            start: Some(LineRef {
                old_line: Some(2),
                new_line: None,
            }),
            base: "b7".to_string(),
            head: "h7".to_string(),
        };
        let comments = [
            Outgoing {
                body: "Hier".to_string(),
                place: Some(place),
                counters: None,
            },
            Outgoing {
                body: "Sonst gut.".to_string(),
                place: None,
                counters: None,
            },
        ];

        GitHub
            .publish(&client(&http), "me/tower", &request, &comments)
            .unwrap();

        let sent = sent(&http);
        let review = body_of(sent.last().unwrap(), &format!("POST {PULLS}/7/reviews "));
        assert_eq!(review["event"], "COMMENT");
        assert_eq!(review["commit_id"], "h7");
        assert_eq!(review["body"], "Sonst gut.");
        assert_eq!(
            review["comments"][0],
            json!({"path": "src/a.rs", "body": "Hier", "line": 5, "side": "RIGHT",
                   "start_line": 2, "start_side": "LEFT"})
        );
    }

    #[test]
    fn answers_and_resolves_threads_and_comments_on_the_pull_request() {
        let http = ScriptedHttp::default();
        answering(&http);
        let request = GitHub
            .merge_requests(&client(&http), "me/tower")
            .unwrap()
            .remove(0);
        http.answer_to(
            Method::Post,
            "https://api.github.com/repos/me/tower/issues/7/comments",
            201,
            "{}",
        );
        http.answer_to(
            Method::Post,
            "https://api.github.com/graphql",
            200,
            r#"{"data": {}}"#,
        );
        let (general, thread) = (&request.discussions[0], &request.discussions[1]);

        GitHub
            .reply(&client(&http), "me/tower", 7, general, "Danke")
            .unwrap();
        GitHub
            .reply(&client(&http), "me/tower", 7, thread, "Passt")
            .unwrap();
        GitHub
            .resolve(&client(&http), "me/tower", 7, thread, true)
            .unwrap();
        GitHub
            .resolve(&client(&http), "me/tower", 7, general, true)
            .unwrap();

        let sent: Vec<String> = sent(&http).into_iter().skip(1).collect();
        assert_eq!(sent.len(), 3);
        assert_eq!(
            sent[0],
            r#"POST https://api.github.com/repos/me/tower/issues/7/comments {"body":"Danke"}"#
        );
        let reply = body_of(&sent[1], "POST https://api.github.com/graphql ");
        assert!(
            reply["query"]
                .as_str()
                .unwrap()
                .contains("addPullRequestReviewThreadReply")
        );
        assert_eq!(reply["variables"], json!({"thread": "T1", "body": "Passt"}));
        let resolve = body_of(&sent[2], "POST https://api.github.com/graphql ");
        assert!(
            resolve["query"]
                .as_str()
                .unwrap()
                .contains("resolveReviewThread")
        );
    }

    #[test]
    fn errors_of_graphql_are_errors() {
        let http = ScriptedHttp::default();
        answering(&http);
        let request = GitHub
            .merge_requests(&client(&http), "me/tower")
            .unwrap()
            .remove(0);
        http.answer_to(
            Method::Post,
            "https://api.github.com/graphql",
            200,
            r#"{"errors": [{"message": "no permission"}]}"#,
        );

        let result = GitHub.resolve(&client(&http), "me/tower", 7, &request.discussions[1], true);

        assert!(matches!(
            result,
            Err(ForgeError::Server { status: 200, .. })
        ));
    }

    #[test]
    fn approves_with_the_draft_in_one_review() {
        let http = ScriptedHttp::default();
        answering(&http);
        http.answer_to(Method::Post, &format!("{PULLS}/7/reviews"), 200, "{}");
        let request = GitHub
            .merge_requests(&client(&http), "me/tower")
            .unwrap()
            .remove(0);
        let approval = Approval {
            comment: "Gut.".to_string(),
            resolve: true,
            draft: vec![Outgoing {
                body: "Und hier.".to_string(),
                place: None,
                counters: None,
            }],
        };

        let done = GitHub.approve(&client(&http), "me/tower", &request, &approval);

        assert_eq!(done.failures, Vec::new());
        assert!(done.draft_sent);
        let sent = sent(&http);
        let review = body_of(sent.last().unwrap(), &format!("POST {PULLS}/7/reviews "));
        assert_eq!(review["event"], "APPROVE");
        assert_eq!(review["body"], "Gut.\n\n---\n\nUnd hier.");
    }

    #[test]
    fn sets_reviewers_by_adding_and_removing() {
        let http = ScriptedHttp::default();
        answering(&http);
        let address = format!("{PULLS}/7/requested_reviewers");
        http.answer_to(Method::Post, &address, 201, "{}");
        http.answer_to(Method::Delete, &address, 200, "{}");
        let request = GitHub
            .merge_requests(&client(&http), "me/tower")
            .unwrap()
            .remove(0);

        GitHub
            .set_reviewers(
                &client(&http),
                "me/tower",
                &request,
                &["me".to_string(), "ada".to_string()],
            )
            .unwrap();

        let sent: Vec<String> = sent(&http)
            .into_iter()
            .filter(|line| line.contains("requested_reviewers"))
            .collect();
        assert_eq!(
            sent,
            vec![
                format!(r#"POST {address} {{"reviewers":["ada"]}}"#),
                format!(r#"DELETE {address} {{"reviewers":["eva","max"]}}"#),
            ]
        );
    }

    #[test]
    fn takes_back_the_last_approve_of_the_user() {
        let http = ScriptedHttp::default();
        answering(&http);
        http.answer(
            &format!("{PULLS}/7/reviews?per_page=100&page=1"),
            200,
            r#"[{"id": 1, "user": {"login": "me"}, "state": "APPROVED"},
                {"id": 2, "user": {"login": "eva"}, "state": "APPROVED"}]"#,
        );
        http.answer_to(
            Method::Put,
            &format!("{PULLS}/7/reviews/1/dismissals"),
            200,
            "{}",
        );
        let request = GitHub
            .merge_requests(&client(&http), "me/tower")
            .unwrap()
            .remove(0);

        GitHub
            .unapprove(&client(&http), "me/tower", &request, "me")
            .unwrap();

        assert!(
            sent(&http)
                .last()
                .unwrap()
                .starts_with(&format!("PUT {PULLS}/7/reviews/1/dismissals"))
        );
    }
}
