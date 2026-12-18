//! What Tower knows of GitLab and GitHub, in words that fit both (spec 0027). What the spec
//! calls a merge request is a pull request on GitHub.

use std::fmt;

use serde::{Deserialize, Serialize};
use specta::Type;

/// The platform a project lives on.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ForgeKind {
    GitLab,
    GitHub,
}

impl ForgeKind {
    /// The name in the key of the keyring.
    pub(crate) fn key_name(self) -> &'static str {
        match self {
            ForgeKind::GitLab => "gitlab",
            ForgeKind::GitHub => "github",
        }
    }
}

/// One server of GitLab or GitHub, like `gitlab.com` or a GitLab of one's own.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ForgeInstance {
    pub kind: ForgeKind,
    pub host: String,
}

/// A project of Tower that lives on GitLab or GitHub where Tower is signed in: a link to one of
/// its merge requests can open the review in Tower.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MergeRequestHome {
    pub project_path: String,
    pub project_name: String,
    pub kind: ForgeKind,
    /// The host in lower case, as in the address of a link.
    pub host: String,
    /// The project on the host, without slashes at the ends: `fastbill/document-service`.
    pub path: String,
}

/// How Tower got its token (Z6).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum LoginWay {
    /// Over the ssh access the project has anyway (Z2).
    Ssh,
    /// From the GitHub command line `gh` (Z4).
    Gh,
    /// Pasted by the user (Z3).
    Manual,
}

/// Who Tower is on an instance.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SignedIn {
    /// The user name on the instance.
    pub user: String,
    /// The full name, if the user gave one.
    pub name: Option<String>,
    pub way: LoginWay,
    /// The token is kept in the keyring. Without a keyring it lasts only until Tower ends.
    pub kept: bool,
}

/// An instance with what Tower is there.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ForgeLogin {
    pub instance: ForgeInstance,
    /// `None` while Tower is not signed in there.
    pub signed_in: Option<SignedIn>,
}

/// Why something with GitLab or GitHub did not work (M1, M2).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ForgeError {
    /// The server did not answer.
    Offline { host: String, details: String },
    /// Tower is not signed in and cannot sign in by itself (Z3): the user pastes a token made
    /// on this page.
    NeedsToken { host: String, page: String },
    /// The server did not take the token.
    Rejected { host: String },
    /// The server answered something Tower did not expect.
    Server {
        host: String,
        status: u16,
        details: String,
    },
    /// Tower knows no GitLab or GitHub by this name.
    Unknown { host: String },
    /// Tower's own file about the instances could not be written.
    Storage { reason: String },
}

impl fmt::Display for ForgeError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ForgeError::Offline { host, details } => {
                write!(formatter, "{host} cannot be reached: {details}")
            }
            ForgeError::NeedsToken { host, .. } => {
                write!(formatter, "Tower cannot sign in at {host} by itself")
            }
            ForgeError::Rejected { host } => write!(formatter, "{host} refused the token"),
            ForgeError::Server {
                host,
                status,
                details,
            } => write!(formatter, "{host} answered {status}: {details}"),
            ForgeError::Unknown { host } => write!(formatter, "{host} is no known instance"),
            ForgeError::Storage { reason } => {
                write!(formatter, "the instances cannot be stored: {reason}")
            }
        }
    }
}

impl std::error::Error for ForgeError {}

/// Someone on GitLab or GitHub.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ForgeUser {
    /// The user name, without `@`.
    pub user: String,
    /// The full name, if it is known.
    pub name: Option<String>,
}

/// How the newest pipeline of a merge request stands.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum PipelineState {
    Pending,
    Running,
    Success,
    Failed,
    Canceled,
    Skipped,
    /// Waits for someone to start a job by hand.
    Manual,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Pipeline {
    pub state: PipelineState,
    /// Where it is shown in the browser.
    pub web_url: Option<String>,
    /// How long it ran, in seconds, once it is done.
    pub duration_seconds: Option<u32>,
}

/// Someone asked to review, and whether they approved.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Reviewer {
    pub user: ForgeUser,
    pub approved: bool,
}

/// Where in the changes a discussion stands. Lines count from 1.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LinePosition {
    /// The file as it is in the new state.
    pub path: String,
    /// The file as it was, if it was renamed.
    pub old_path: String,
    /// The line in the new state; `None` for a line that was removed.
    pub new_line: Option<u32>,
    /// The line in the old state; `None` for a line that was added.
    pub old_line: Option<u32>,
    /// The first line of a comment on several lines, as `(old, new)`.
    pub start: Option<LineRef>,
    /// The commit the comment was written on.
    pub head: Option<String>,
    /// The commit its old lines count in, if the server says.
    #[serde(default)]
    pub base: Option<String>,
}

/// One line, by its number before and after.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LineRef {
    pub old_line: Option<u32>,
    pub new_line: Option<u32>,
}

/// One comment in a discussion.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub id: String,
    pub author: ForgeUser,
    /// Markdown.
    pub body: String,
    /// When it was written, in seconds since 1970.
    pub created_seconds: u32,
}

/// A comment with its answers (I1 to I5).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Discussion {
    pub id: String,
    /// It can be marked as done.
    pub resolvable: bool,
    pub resolved: bool,
    /// `None` for a discussion about the merge request as a whole.
    pub position: Option<LinePosition>,
    pub notes: Vec<Note>,
}

impl Discussion {
    /// Still to be settled (I5).
    pub fn open(&self) -> bool {
        self.resolvable && !self.resolved
    }
}

/// A merge request as GitLab or GitHub tell it, in words that fit both.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MergeRequest {
    /// `!482` on GitLab, `#482` on GitHub.
    pub number: u32,
    pub title: String,
    /// Markdown.
    pub description: String,
    pub source_branch: String,
    pub target_branch: String,
    pub author: ForgeUser,
    pub draft: bool,
    pub labels: Vec<String>,
    /// When it last changed, in seconds since 1970.
    pub updated_seconds: u32,
    pub web_url: String,
    /// The commit at its tip.
    pub head: String,
    /// The commit of the target branch it starts from, if the server says.
    pub base: Option<String>,
    /// The tip of the target branch the server compares with; GitLab needs it to place a
    /// comment.
    #[serde(default)]
    pub start: Option<String>,
    pub reviewers: Vec<Reviewer>,
    /// Everyone who approved, reviewer or not, by user name.
    pub approved_by: Vec<String>,
    pub pipeline: Option<Pipeline>,
    pub discussions: Vec<Discussion>,
}

impl MergeRequest {
    pub fn open_discussions(&self) -> u32 {
        let open = self
            .discussions
            .iter()
            .filter(|discussion| discussion.open())
            .count();
        u32::try_from(open).unwrap_or(u32::MAX)
    }
}

/// Where a new comment stands: one line, or several from `start` to `line` (K1).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommentPlace {
    /// The file as it is in the new state.
    pub path: String,
    /// The file as it was, if it was renamed.
    pub old_path: String,
    /// The last line the comment is about.
    pub line: LineRef,
    /// The first line, if the comment is about several.
    pub start: Option<LineRef>,
    /// The states the lines count in: the start of the comparison and the head.
    pub base: String,
    pub head: String,
}

/// A comment in the user's draft (K3, K4), not yet sent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DraftComment {
    /// Given by Tower; empty for a comment that is new.
    pub id: String,
    /// Markdown.
    pub body: String,
    /// `None` for a comment about the merge request as a whole.
    pub place: Option<CommentPlace>,
}

/// The parts of an approve, in the order they are done (A4).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ApproveStep {
    /// Sending the comments of the draft.
    Draft,
    /// Writing the comment of the approve.
    Comment,
    /// Marking that comment as done.
    Resolve,
    /// The approve itself.
    Approve,
}

/// A part of an approve that failed (A6); the others stay done.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ApproveFailure {
    pub step: ApproveStep,
    pub error: ForgeError,
}
