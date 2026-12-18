//! Talks to the API of one GitLab or GitHub with a token, and the interface both of them
//! fill in (spec 0027, technical guard rails: trait `Forge`).

use serde_json::Value;

use crate::forge::{
    ApproveFailure, CommentPlace, Discussion, ForgeError, ForgeKind, ForgeUser, MergeRequest,
};
use crate::forge_http::{Http, HttpReply, Method};

/// So many entries a page of the API holds; the most both allow.
pub(crate) const PAGE_SIZE: usize = 100;
/// No list is read beyond this many pages, so a broken server cannot keep Tower busy.
const MOST_PAGES: usize = 50;
/// How many characters of a server's answer are kept for the details (M1).
const DETAILS_LIMIT: usize = 2_000;
/// So many requests run at the same time when every merge request needs its own.
pub(crate) const AT_ONCE: usize = 6;

/// What a request needs to reach the API of an instance.
pub struct Client<'a> {
    pub http: &'a dyn Http,
    pub kind: ForgeKind,
    pub host: &'a str,
    /// `https://host`, with a port if it has one.
    pub web: &'a str,
    pub token: &'a str,
}

impl Client<'_> {
    /// Where the API begins, without a slash at the end.
    pub fn api(&self) -> String {
        match self.kind {
            ForgeKind::GitLab => format!("{}/api/v4", self.web),
            ForgeKind::GitHub if self.host == "github.com" => "https://api.github.com".to_string(),
            ForgeKind::GitHub => format!("{}/api/v3", self.web),
        }
    }

    fn bearer(&self) -> String {
        format!("Bearer {}", self.token)
    }

    /// Reads one answer in JSON.
    ///
    /// # Errors
    ///
    /// Fails if the server cannot be reached, refuses the token or answers otherwise.
    pub fn get(&self, url: &str) -> Result<Value, ForgeError> {
        self.send(Method::Get, url, None)
    }

    /// Reads every page of a list.
    ///
    /// # Errors
    ///
    /// Like `get`.
    pub fn get_all(&self, url: &str) -> Result<Vec<Value>, ForgeError> {
        let glue = if url.contains('?') { '&' } else { '?' };
        let mut all = Vec::new();
        for page in 1..=MOST_PAGES {
            let answer = self.get(&format!("{url}{glue}per_page={PAGE_SIZE}&page={page}"))?;
            let Value::Array(entries) = answer else {
                return Err(self.unexpected(200, "no list"));
            };
            let last = entries.len() < PAGE_SIZE;
            all.extend(entries);
            if last {
                break;
            }
        }
        Ok(all)
    }

    /// Sends a request and reads its answer in JSON. An empty answer is `null`.
    ///
    /// # Errors
    ///
    /// Like `get`.
    pub fn send(
        &self,
        method: Method,
        url: &str,
        body: Option<&Value>,
    ) -> Result<Value, ForgeError> {
        let bearer = self.bearer();
        let headers: Vec<(&str, &str)> = match self.kind {
            ForgeKind::GitLab => vec![("PRIVATE-TOKEN", self.token)],
            ForgeKind::GitHub => vec![
                ("Authorization", bearer.as_str()),
                ("Accept", "application/vnd.github+json"),
            ],
        };
        let body = body.map(Value::to_string);

        let reply = self
            .http
            .send(method, url, &headers, body.as_deref())
            .map_err(|details| ForgeError::Offline {
                host: self.host.to_string(),
                details,
            })?;
        self.read(&reply)
    }

    fn read(&self, reply: &HttpReply) -> Result<Value, ForgeError> {
        if reply.status == 401 {
            return Err(ForgeError::Rejected {
                host: self.host.to_string(),
            });
        }
        if !reply.succeeded() {
            return Err(self.unexpected(reply.status, &reply.body));
        }
        if reply.body.trim().is_empty() {
            return Ok(Value::Null);
        }
        serde_json::from_str(&reply.body).map_err(|_| self.unexpected(reply.status, &reply.body))
    }

    pub(crate) fn unexpected(&self, status: u16, body: &str) -> ForgeError {
        ForgeError::Server {
            host: self.host.to_string(),
            status,
            details: body.chars().take(DETAILS_LIMIT).collect(),
        }
    }
}

/// What Tower asks of GitLab and GitHub alike. `project` is the path of the project on the
/// instance (`team/tower`).
pub trait Forge: Send + Sync {
    /// The open merge requests with their reviewers, pipeline and discussions.
    ///
    /// # Errors
    ///
    /// Fails if a request fails.
    fn merge_requests(
        &self,
        client: &Client,
        project: &str,
    ) -> Result<Vec<MergeRequest>, ForgeError>;

    /// One merge request, open or not, as it is now.
    ///
    /// # Errors
    ///
    /// Fails if a request fails.
    fn merge_request(
        &self,
        client: &Client,
        project: &str,
        number: u32,
    ) -> Result<MergeRequest, ForgeError>;

    /// Writes one comment at once, at its lines or about the merge request as a whole (K3).
    ///
    /// # Errors
    ///
    /// Fails if the server refuses it.
    fn comment(
        &self,
        client: &Client,
        project: &str,
        request: &MergeRequest,
        comment: &Outgoing,
    ) -> Result<(), ForgeError>;

    /// Sends the comments of the draft together, so the author hears of them once (K3).
    /// Either all go or, as far as the server lets Tower take them back, none.
    ///
    /// # Errors
    ///
    /// Fails if the server refuses one of them.
    fn publish(
        &self,
        client: &Client,
        project: &str,
        request: &MergeRequest,
        comments: &[Outgoing],
    ) -> Result<(), ForgeError>;

    /// Answers in a discussion (I2).
    ///
    /// # Errors
    ///
    /// Fails if the server refuses it.
    fn reply(
        &self,
        client: &Client,
        project: &str,
        number: u32,
        discussion: &Discussion,
        body: &str,
    ) -> Result<(), ForgeError>;

    /// Marks a discussion as done or opens it again (I2).
    ///
    /// # Errors
    ///
    /// Fails if the server refuses it.
    fn resolve(
        &self,
        client: &Client,
        project: &str,
        number: u32,
        discussion: &Discussion,
        resolved: bool,
    ) -> Result<(), ForgeError>;

    /// The members of the project whose name or user name holds `search` (A1).
    ///
    /// # Errors
    ///
    /// Fails if the server refuses it.
    fn members(
        &self,
        client: &Client,
        project: &str,
        search: &str,
    ) -> Result<Vec<ForgeUser>, ForgeError>;

    /// Makes these users, by user name, the reviewers of the merge request (A1).
    ///
    /// # Errors
    ///
    /// Fails if the server refuses it.
    fn set_reviewers(
        &self,
        client: &Client,
        project: &str,
        request: &MergeRequest,
        reviewers: &[String],
    ) -> Result<(), ForgeError>;

    /// Approves with a comment and the draft (A4). Each part that fails is told; the others
    /// are done all the same (A6).
    fn approve(
        &self,
        client: &Client,
        project: &str,
        request: &MergeRequest,
        approval: &Approval,
    ) -> ApproveDone;

    /// Takes the user's approve back (A5).
    ///
    /// # Errors
    ///
    /// Fails if the server refuses it.
    fn unapprove(
        &self,
        client: &Client,
        project: &str,
        request: &MergeRequest,
        me: &str,
    ) -> Result<(), ForgeError>;
}

/// What goes with an approve (A3).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Approval {
    /// Markdown; empty for none.
    pub comment: String,
    /// The comment is marked as done at once, where the server has that.
    pub resolve: bool,
    /// The comments of the draft that go with it; empty for none.
    pub draft: Vec<Outgoing>,
}

/// How an approve went.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct ApproveDone {
    pub failures: Vec<ApproveFailure>,
    /// The comments of the draft reached the server.
    pub draft_sent: bool,
}

/// A comment on its way to the server.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Outgoing {
    /// Markdown.
    pub body: String,
    /// `None` for a comment about the merge request as a whole.
    pub place: Option<CommentPlace>,
    /// What a diff counts at the first and the last line, as `(old, new)` each; GitLab
    /// needs it for a comment on several lines.
    pub counters: Option<((u32, u32), (u32, u32))>,
}

/// The forge for a kind of instance.
pub fn forge_of(kind: ForgeKind) -> &'static dyn Forge {
    match kind {
        ForgeKind::GitLab => &crate::gitlab::GitLab,
        ForgeKind::GitHub => &crate::github::GitHub,
    }
}

/// Runs `work` for each item, a few at the same time, and keeps the order.
pub(crate) fn each_at_once<T: Sync, R: Send>(items: &[T], work: impl Fn(&T) -> R + Sync) -> Vec<R> {
    let mut results = Vec::with_capacity(items.len());
    for chunk in items.chunks(AT_ONCE) {
        let done: Vec<R> = std::thread::scope(|scope| {
            let running: Vec<_> = chunk
                .iter()
                .map(|item| scope.spawn(|| work(item)))
                .collect();
            running
                .into_iter()
                .filter_map(|thread| thread.join().ok())
                .collect()
        });
        results.extend(done);
    }
    results
}

/// The text of a field, or an empty text.
pub(crate) fn text(value: &Value) -> String {
    value.as_str().unwrap_or_default().to_string()
}

/// A text that is there and not blank.
pub(crate) fn some_text(value: &Value) -> Option<String> {
    value
        .as_str()
        .filter(|text| !text.trim().is_empty())
        .map(ToString::to_string)
}

/// A line number, if it is one.
pub(crate) fn line(value: &Value) -> Option<u32> {
    value.as_u64().and_then(|number| u32::try_from(number).ok())
}

/// Seconds since 1970 of a time like `2026-12-16T09:30:00.000Z`; 0 if it is none.
pub(crate) fn seconds(value: &Value) -> u32 {
    value
        .as_str()
        .and_then(|time| chrono::DateTime::parse_from_rfc3339(time).ok())
        .and_then(|time| u32::try_from(time.timestamp()).ok())
        .unwrap_or(0)
}

/// A part of a path in an address, with everything but letters, digits and `-._~` escaped.
pub(crate) fn escaped(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'_' | b'~') {
            out.push(char::from(byte));
        } else {
            const HEX: &[u8; 16] = b"0123456789ABCDEF";
            out.push('%');
            out.push(char::from(HEX[usize::from(byte >> 4)]));
            out.push(char::from(HEX[usize::from(byte & 0xF)]));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::forge_http::ScriptedHttp;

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
    fn escapes_a_project_path() {
        assert_eq!(escaped("team/sub/tower"), "team%2Fsub%2Ftower");
        assert_eq!(escaped("a b"), "a%20b");
    }

    #[test]
    fn reads_every_page() {
        let http = ScriptedHttp::default();
        let full: Vec<u32> = (0..100).collect();
        http.answer(
            "https://x/list?per_page=100&page=1",
            200,
            &serde_json::to_string(&full).unwrap(),
        );
        http.answer("https://x/list?per_page=100&page=2", 200, "[1,2]");

        let all = client(&http).get_all("https://x/list").unwrap();

        assert_eq!(all.len(), 102);
    }

    #[test]
    fn a_refused_token_and_an_odd_answer_are_told_apart() {
        let http = ScriptedHttp::default();
        http.answer("https://x/a", 401, "{}");
        http.answer("https://x/b", 403, "{\"message\":\"403 Forbidden\"}");

        assert!(matches!(
            client(&http).get("https://x/a"),
            Err(ForgeError::Rejected { .. })
        ));
        assert_eq!(
            client(&http).get("https://x/b"),
            Err(ForgeError::Server {
                host: "git.example.com".to_string(),
                status: 403,
                details: "{\"message\":\"403 Forbidden\"}".to_string(),
            })
        );
    }

    #[test]
    fn reads_times() {
        assert_eq!(seconds(&Value::from("1970-01-01T00:01:00.000Z")), 60);
        assert_eq!(seconds(&Value::Null), 0);
    }

    #[test]
    fn keeps_the_order_of_work_done_at_once() {
        let items: Vec<u32> = (0..20).collect();
        assert_eq!(
            each_at_once(&items, |item| item * 2),
            (0..20).map(|n| n * 2).collect::<Vec<_>>()
        );
    }
}
