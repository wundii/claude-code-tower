//! The merge requests of a project as the list shows them (spec 0027, L1 to L5, N1 to N3,
//! M3): what was fetched last, kept across a restart for when there is no network, searched
//! and filtered.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::file_system::FileSystem;
use crate::forge::{
    ApproveFailure, Discussion, DraftComment, ForgeInstance, ForgeKind, ForgeUser, LineRef,
    MergeRequest, Pipeline, PipelineState, Reviewer,
};
use crate::mr_diff::{ReviewCommit, ReviewFile};
use crate::project_files::TextPart;
use crate::project_files::marks::{Words, lower, parts};

/// Which merge requests the list shows (L3). One of them applies.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum MergeRequestScope {
    /// Those the user is a reviewer of.
    Reviewer,
    /// The user's own.
    Mine,
    #[default]
    All,
}

/// What the list is narrowed to (L3). Kept per project across a restart.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MergeRequestFilter {
    #[serde(default)]
    pub scope: MergeRequestScope,
    /// Only those whose pipeline failed.
    #[serde(default)]
    pub failed_pipeline: bool,
    #[serde(default)]
    pub hide_drafts: bool,
    /// Only those of this author, by user name.
    #[serde(default)]
    pub author: Option<String>,
    #[serde(default)]
    pub label: Option<String>,
}

/// How large the changes of a merge request are (L1).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ChangeSize {
    pub added: u32,
    pub removed: u32,
    pub files: u32,
}

/// Where the user's own review of a merge request stands (L1, R4).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum MyReview {
    /// The user is no reviewer and has not approved.
    None,
    /// The user's own merge request.
    Author,
    /// A reviewer who has not approved yet.
    ToReview,
    Approved,
    /// There are commits since the user's review.
    NewCommits {
        count: u32,
    },
    /// The user's own merge request has answers the user has not opened yet (E2).
    NewReplies {
        count: u32,
    },
}

/// What a fetch brought that is new for the user (N4).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum NewsKind {
    /// New commits in a merge request the user reviews.
    NewCommits,
    /// New answers in the user's discussions or own merge request.
    NewReplies { count: u32 },
    /// The pipeline failed after the user approved.
    PipelineFailed,
}

/// One piece of news of a fetch, about one merge request (N4).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MergeRequestNews {
    pub number: u32,
    /// `!482` on GitLab, `#482` on GitHub.
    pub reference: String,
    pub title: String,
    pub what: NewsKind,
}

/// A Jira ticket named in a title or branch (L1).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Ticket {
    pub key: Vec<TextPart>,
    /// The ticket in Jira, if Tower knows where Jira is.
    pub url: Option<String>,
}

/// One line of the list (L1), with what the search found marked (L2).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MergeRequestRow {
    pub number: u32,
    /// `!482` on GitLab, `#482` on GitHub.
    pub reference: Vec<TextPart>,
    pub title: Vec<TextPart>,
    pub source_branch: Vec<TextPart>,
    pub target_branch: Vec<TextPart>,
    pub author: Vec<TextPart>,
    pub draft: bool,
    pub labels: Vec<String>,
    pub pipeline: Option<PipelineState>,
    pub ticket: Option<Ticket>,
    pub size: Option<ChangeSize>,
    pub review: MyReview,
    pub open_discussions: u32,
    pub updated_seconds: u32,
    pub web_url: String,
}

/// The list of a project (L1 to L5).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MergeRequestList {
    pub instance: ForgeInstance,
    /// Who the user is there; `None` while Tower is not signed in.
    pub me: Option<String>,
    /// When the list was fetched, in seconds since 1970 (N3). `None` if never.
    pub fetched_seconds: Option<u32>,
    /// The last fetch found no network; the list is the one fetched before (M3).
    pub offline: bool,
    pub filter: MergeRequestFilter,
    /// Those that wait for the user (L4), first.
    pub waiting: Vec<MergeRequestRow>,
    pub others: Vec<MergeRequestRow>,
    /// How many there are without filter and search.
    pub total: u32,
    /// Everyone who has an open merge request, to filter by.
    pub authors: Vec<ForgeUser>,
    pub labels: Vec<String>,
    /// What the fetch that made this list brought that is new for the user (N4). Empty if
    /// the list was not fetched just now.
    pub news: Vec<MergeRequestNews>,
}

/// What the button in the title bar shows (O1).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MergeRequestBadge {
    pub kind: ForgeKind,
    /// How many merge requests wait for the user (L4), as of the last fetch.
    pub waiting: u32,
}

/// One merge request as its review shows it (R1, R2, D1).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MergeRequestReview {
    pub instance: ForgeInstance,
    pub number: u32,
    /// `!482` on GitLab, `#482` on GitHub.
    pub reference: String,
    pub title: String,
    /// In Markdown.
    pub description: String,
    pub author: ForgeUser,
    pub source_branch: String,
    pub target_branch: String,
    pub draft: bool,
    pub labels: Vec<String>,
    pub pipeline: Option<Pipeline>,
    pub ticket: Option<Ticket>,
    pub size: Option<ChangeSize>,
    pub reviewers: Vec<Reviewer>,
    pub me: Option<String>,
    pub review: MyReview,
    pub web_url: String,
    /// When it was fetched, in seconds since 1970 (N3).
    pub fetched_seconds: Option<u32>,
    /// The last fetch found no network; this is what was fetched before (M3).
    pub offline: bool,
    /// What the changes are compared against: the merge base with the target branch (D2).
    /// `None` if the commits are not on this machine; then files and commits are empty.
    pub base: Option<String>,
    pub head: String,
    /// The head the user last reviewed (R4), if its commit is on this machine and differs
    /// from `head`: then "since my review" compares against it (D5).
    pub reviewed_head: Option<String>,
    pub files: Vec<ReviewFile>,
    pub commits: Vec<ReviewCommit>,
    pub discussions: Vec<ReviewDiscussion>,
    /// How many discussions are still to be settled (I5).
    pub open_discussions: u32,
    /// The user's comments not yet sent (K3, K4).
    pub draft_comments: Vec<DraftInReview>,
    /// The user approved it (A5).
    pub approved: bool,
}

/// How an approve went (A6): the review as it is then, and the parts that failed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ApproveResult {
    pub review: MergeRequestReview,
    pub failures: Vec<ApproveFailure>,
}

/// A discussion as the review shows it: at the lines it has in the states shown (I1), or
/// outdated if they are gone there (I4).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ReviewDiscussion {
    pub discussion: Discussion,
    /// Its last line in the states shown; `None` for a discussion about the whole and for
    /// one whose lines are gone.
    pub line: Option<LineRef>,
    /// Its first line, if it is about several.
    pub start: Option<LineRef>,
    pub outdated: bool,
}

/// A comment of the draft, at the lines it has now (K5).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DraftInReview {
    pub comment: DraftComment,
    /// Its lines are gone since it was written; its place is where it was written.
    pub gone: bool,
}

/// An open merge request as the Git log marks it (O3, O4): at its source branch on the
/// remote and at its head commit, with a card in the detail.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MergeRequestMark {
    pub number: u32,
    /// `!482` on GitLab, `#482` on GitHub.
    pub reference: String,
    pub title: String,
    pub source_branch: String,
    pub head: String,
    pub pipeline: Option<Pipeline>,
    pub ticket: Option<Ticket>,
    pub review: MyReview,
    /// The user is a reviewer of it: its mark is yellow (O3).
    pub reviewer: bool,
    /// It waits for the user (L4): the overview of the project lists it first.
    pub waiting: bool,
}

/// What was fetched for a project.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeptList {
    pub host: String,
    pub fetched_seconds: u32,
    pub requests: Vec<MergeRequest>,
    /// By number; only those whose commits are on this machine.
    #[serde(default)]
    pub sizes: BTreeMap<u32, ChangeSize>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct KeptFile {
    #[serde(default)]
    lists: BTreeMap<String, KeptList>,
    #[serde(default)]
    filters: BTreeMap<String, MergeRequestFilter>,
    /// Where Jira is, like `https://example.atlassian.net`.
    #[serde(default)]
    jira: Option<String>,
}

/// What the list knows of each project, kept in a file of Tower.
pub(crate) struct MergeRequestStore {
    file_system: Arc<dyn FileSystem>,
    file: PathBuf,
    kept: Mutex<KeptFile>,
}

impl MergeRequestStore {
    pub(crate) fn load(file_system: Arc<dyn FileSystem>, file: PathBuf) -> Self {
        let kept = file_system
            .read_text(&file)
            .ok()
            .flatten()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        Self {
            file_system,
            file,
            kept: Mutex::new(kept),
        }
    }

    pub(crate) fn list(&self, project: &str) -> Option<KeptList> {
        self.lock().lists.get(project).cloned()
    }

    pub(crate) fn keep_list(&self, project: &str, list: KeptList) {
        self.change(|kept| {
            kept.lists.insert(project.to_string(), list);
        });
    }

    /// Puts one merge request in place of the one kept with its number.
    pub(crate) fn keep_request(&self, project: &str, request: MergeRequest) {
        self.change(|kept| {
            if let Some(list) = kept.lists.get_mut(project) {
                match list
                    .requests
                    .iter_mut()
                    .find(|known| known.number == request.number)
                {
                    Some(known) => *known = request,
                    None => list.requests.push(request),
                }
            }
        });
    }

    pub(crate) fn filter(&self, project: &str) -> MergeRequestFilter {
        self.lock()
            .filters
            .get(project)
            .cloned()
            .unwrap_or_default()
    }

    pub(crate) fn keep_filter(&self, project: &str, filter: MergeRequestFilter) {
        if self.filter(project) == filter {
            return;
        }
        self.change(|kept| {
            kept.filters.insert(project.to_string(), filter);
        });
    }

    pub(crate) fn jira(&self) -> Option<String> {
        self.lock().jira.clone()
    }

    pub(crate) fn keep_jira(&self, address: Option<String>) {
        self.change(|kept| kept.jira = address);
    }

    /// Changes what is kept and writes it. A file that cannot be written loses nothing but
    /// the list after a restart, so that is no error for the user.
    fn change(&self, edit: impl FnOnce(&mut KeptFile)) {
        let mut kept = self.lock();
        edit(&mut kept);
        if let Ok(text) = serde_json::to_string(&*kept) {
            self.file_system.write_text(&self.file, &text).ok();
        }
    }

    fn lock(&self) -> MutexGuard<'_, KeptFile> {
        self.kept.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// The Jira ticket a title names, otherwise the branch: capital letters, a dash and digits
/// (L1, `[A-Z]+-\d+`).
pub fn ticket_of(title: &str, branch: &str) -> Option<String> {
    first_ticket(title).or_else(|| first_ticket(branch))
}

fn first_ticket(text: &str) -> Option<String> {
    let bytes = text.as_bytes();
    let mut at = 0;
    while at < bytes.len() {
        let starts_word = at == 0 || !bytes[at - 1].is_ascii_alphanumeric();
        if starts_word && bytes[at].is_ascii_uppercase() {
            let letters_end = (at..bytes.len())
                .find(|&index| !bytes[index].is_ascii_uppercase())
                .unwrap_or(bytes.len());
            if bytes.get(letters_end) == Some(&b'-') {
                let digits_end = (letters_end + 1..bytes.len())
                    .find(|&index| !bytes[index].is_ascii_digit())
                    .unwrap_or(bytes.len());
                if digits_end > letters_end + 1 {
                    return Some(text[at..digits_end].to_string());
                }
            }
            at = letters_end;
            continue;
        }
        at += 1;
    }
    None
}

/// The sign before a number: `!` on GitLab, `#` on GitHub.
pub fn reference(kind: ForgeKind, number: u32) -> String {
    match kind {
        ForgeKind::GitLab => format!("!{number}"),
        ForgeKind::GitHub => format!("#{number}"),
    }
}

/// Where the user's review of a merge request stands, without what Tower remembers of it.
pub fn my_review(request: &MergeRequest, me: Option<&str>) -> MyReview {
    let Some(me) = me else {
        return MyReview::None;
    };
    if request.author.user == me {
        return MyReview::Author;
    }
    if request.approved_by.iter().any(|user| user == me) {
        return MyReview::Approved;
    }
    if request
        .reviewers
        .iter()
        .any(|reviewer| reviewer.user.user == me)
    {
        return MyReview::ToReview;
    }
    MyReview::None
}

/// Where the user's review stands when `new_commits` came since their last review (R4).
pub fn review_with(review: MyReview, new_commits: usize) -> MyReview {
    if review == MyReview::Author || new_commits == 0 {
        return review;
    }
    MyReview::NewCommits {
        count: u32::try_from(new_commits).unwrap_or(u32::MAX),
    }
}

/// Whether a merge request waits for the user (L4).
pub fn waits(review: MyReview) -> bool {
    matches!(
        review,
        MyReview::ToReview | MyReview::NewCommits { .. } | MyReview::NewReplies { .. }
    )
}

/// The notes of others the user would want to read: all in the user's own merge request,
/// otherwise those in discussions the user took part in.
pub(crate) fn notes_for(request: &MergeRequest, me: &str) -> Vec<String> {
    let own = request.author.user == me;
    request
        .discussions
        .iter()
        .filter(|discussion| own || discussion.notes.iter().any(|note| note.author.user == me))
        .flat_map(|discussion| &discussion.notes)
        .filter(|note| note.author.user != me)
        .map(|note| note.id.clone())
        .collect()
}

/// What is new for the user in `new` compared with `old` (N4): new commits where the user
/// reviews, new answers in the user's discussions or own merge requests, and a pipeline that
/// failed after the user approved.
pub fn news_of(
    old: &[MergeRequest],
    new: &[MergeRequest],
    me: Option<&str>,
    kind: ForgeKind,
) -> Vec<MergeRequestNews> {
    let Some(me) = me else {
        return Vec::new();
    };
    let mut news = Vec::new();
    for request in new {
        let Some(before) = old.iter().find(|known| known.number == request.number) else {
            continue;
        };
        let mut tell = |what| {
            news.push(MergeRequestNews {
                number: request.number,
                reference: reference(kind, request.number),
                title: request.title.clone(),
                what,
            });
        };
        let reviews = request
            .reviewers
            .iter()
            .any(|reviewer| reviewer.user.user == me)
            || request.approved_by.iter().any(|user| user == me);
        if reviews && request.author.user != me && before.head != request.head {
            tell(NewsKind::NewCommits);
        }
        let known = notes_for(before, me);
        let replies = notes_for(request, me)
            .iter()
            .filter(|note| !known.contains(note))
            .count();
        if replies > 0 {
            tell(NewsKind::NewReplies {
                count: u32::try_from(replies).unwrap_or(u32::MAX),
            });
        }
        let failed = |request: &MergeRequest| {
            request
                .pipeline
                .as_ref()
                .is_some_and(|pipeline| pipeline.state == PipelineState::Failed)
        };
        if request.approved_by.iter().any(|user| user == me)
            && failed(request)
            && (!failed(before) || before.head != request.head)
        {
            tell(NewsKind::PipelineFailed);
        }
    }
    news
}

/// What the list needs besides the merge requests.
pub struct ListContext<'a> {
    pub instance: ForgeInstance,
    pub me: Option<&'a str>,
    pub jira: Option<&'a str>,
    pub offline: bool,
    /// Where the user's review stands, by number, if Tower remembers more than the server.
    pub reviews: &'a dyn Fn(&MergeRequest) -> MyReview,
}

fn author_name(user: &ForgeUser) -> String {
    match &user.name {
        Some(name) => format!("{name} (@{})", user.user),
        None => format!("@{}", user.user),
    }
}

fn marked(text: &str, words: &Words) -> Vec<TextPart> {
    parts(text, 0..text.len(), &words.places_in(text))
}

/// The ticket named in a title or branch, linked if Tower knows where Jira is.
pub(crate) fn ticket(request: &MergeRequest, jira: Option<&str>, words: &Words) -> Option<Ticket> {
    ticket_of(&request.title, &request.source_branch).map(|key| Ticket {
        url: jira.map(|jira| format!("{}/browse/{key}", jira.trim_end_matches('/'))),
        key: marked(&key, words),
    })
}

/// What the review needs besides the merge request.
pub struct ReviewContext<'a> {
    pub instance: ForgeInstance,
    pub me: Option<&'a str>,
    pub jira: Option<&'a str>,
    pub offline: bool,
    pub fetched_seconds: Option<u32>,
    pub size: Option<ChangeSize>,
    /// The merge base, if the commits are on this machine.
    pub base: Option<String>,
    pub reviewed_head: Option<String>,
    /// Where the user's review stands, with what Tower remembers (R4).
    pub review: MyReview,
    pub files: Vec<ReviewFile>,
    pub commits: Vec<ReviewCommit>,
    pub discussions: Vec<ReviewDiscussion>,
    pub draft_comments: Vec<DraftInReview>,
}

/// The review of a merge request as it is shown (R1, R2, D1).
pub fn review_view(request: MergeRequest, context: ReviewContext) -> MergeRequestReview {
    let kind = context.instance.kind;
    MergeRequestReview {
        approved: context
            .me
            .is_some_and(|me| request.approved_by.iter().any(|user| user == me)),
        open_discussions: request.open_discussions(),
        discussions: context.discussions,
        draft_comments: context.draft_comments,
        reference: reference(kind, request.number),
        ticket: ticket(&request, context.jira, &Words::of("")),
        review: context.review,
        reviewed_head: context.reviewed_head,
        me: context.me.map(ToString::to_string),
        instance: context.instance,
        size: context.size,
        fetched_seconds: context.fetched_seconds,
        offline: context.offline,
        base: context.base,
        files: context.files,
        commits: context.commits,
        number: request.number,
        title: request.title,
        description: request.description,
        author: request.author,
        source_branch: request.source_branch,
        target_branch: request.target_branch,
        draft: request.draft,
        labels: request.labels,
        pipeline: request.pipeline,
        reviewers: request.reviewers,
        web_url: request.web_url,
        head: request.head,
    }
}

/// The list as it is shown: filtered, searched for `text`, the waiting ones first, each
/// group with the most recently changed on top.
pub fn list_view(
    kept: Option<&KeptList>,
    filter: MergeRequestFilter,
    text: &str,
    context: &ListContext,
) -> MergeRequestList {
    let words = Words::of(text);
    let requests: &[MergeRequest] = kept.map_or(&[], |kept| kept.requests.as_slice());
    let kind = context.instance.kind;

    let mut authors: Vec<ForgeUser> = Vec::new();
    let mut labels: Vec<String> = Vec::new();
    for request in requests {
        if !authors
            .iter()
            .any(|known| known.user == request.author.user)
        {
            authors.push(request.author.clone());
        }
        for label in &request.labels {
            if !labels.contains(label) {
                labels.push(label.clone());
            }
        }
    }
    authors.sort_by_key(|author| lower(&author_name(author)));
    labels.sort_by_key(|label| lower(label));

    let mut shown: Vec<&MergeRequest> = requests
        .iter()
        .filter(|request| passes(request, &filter, context.me))
        .filter(|request| {
            let ticket = ticket_of(&request.title, &request.source_branch).unwrap_or_default();
            let searched = lower(&format!(
                "{} {} {} {} {} {ticket}",
                reference(kind, request.number),
                request.title,
                request.source_branch,
                request.target_branch,
                author_name(&request.author),
            ));
            words.all_in(&searched)
        })
        .collect();
    shown.sort_by_key(|request| std::cmp::Reverse(request.updated_seconds));

    let mut waiting = Vec::new();
    let mut others = Vec::new();
    for request in shown {
        let review = (context.reviews)(request);
        let row = MergeRequestRow {
            number: request.number,
            reference: marked(&reference(kind, request.number), &words),
            title: marked(&request.title, &words),
            source_branch: marked(&request.source_branch, &words),
            target_branch: marked(&request.target_branch, &words),
            author: marked(&author_name(&request.author), &words),
            draft: request.draft,
            labels: request.labels.clone(),
            pipeline: request.pipeline.as_ref().map(|pipeline| pipeline.state),
            ticket: ticket(request, context.jira, &words),
            size: kept.and_then(|kept| kept.sizes.get(&request.number).copied()),
            review,
            open_discussions: request.open_discussions(),
            updated_seconds: request.updated_seconds,
            web_url: request.web_url.clone(),
        };
        if waits(review) {
            waiting.push(row);
        } else {
            others.push(row);
        }
    }

    MergeRequestList {
        instance: context.instance.clone(),
        me: context.me.map(ToString::to_string),
        fetched_seconds: kept.map(|kept| kept.fetched_seconds),
        offline: context.offline,
        filter,
        waiting,
        others,
        total: u32::try_from(requests.len()).unwrap_or(u32::MAX),
        authors,
        labels,
        news: Vec::new(),
    }
}

fn passes(request: &MergeRequest, filter: &MergeRequestFilter, me: Option<&str>) -> bool {
    let in_scope = match filter.scope {
        MergeRequestScope::All => true,
        MergeRequestScope::Mine => me.is_some_and(|me| request.author.user == me),
        MergeRequestScope::Reviewer => me.is_some_and(|me| {
            request
                .reviewers
                .iter()
                .any(|reviewer| reviewer.user.user == me)
        }),
    };
    let failed = request
        .pipeline
        .as_ref()
        .is_some_and(|pipeline| pipeline.state == PipelineState::Failed);

    in_scope
        && (!filter.failed_pipeline || failed)
        && (!filter.hide_drafts || !request.draft)
        && filter
            .author
            .as_ref()
            .is_none_or(|author| &request.author.user == author)
        && filter
            .label
            .as_ref()
            .is_none_or(|label| request.labels.contains(label))
}

/// Reads `git diff --shortstat`: `3 files changed, 10 insertions(+), 2 deletions(-)`.
pub(crate) fn size_of_shortstat(text: &str) -> ChangeSize {
    let mut size = ChangeSize {
        added: 0,
        removed: 0,
        files: 0,
    };
    for part in text.split(',') {
        let mut words = part.split_whitespace();
        let Some(count) = words.next().and_then(|number| number.parse::<u32>().ok()) else {
            continue;
        };
        match words.next() {
            Some(word) if word.starts_with("file") => size.files = count,
            Some(word) if word.starts_with("insertion") => size.added = count,
            Some(word) if word.starts_with("deletion") => size.removed = count,
            _ => {}
        }
    }
    size
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::forge::{Discussion, Pipeline, Reviewer};

    pub(crate) fn request(number: u32, title: &str, author: &str) -> MergeRequest {
        MergeRequest {
            number,
            title: title.to_string(),
            description: String::new(),
            source_branch: format!("feature/{number}"),
            target_branch: "main".to_string(),
            author: ForgeUser {
                user: author.to_string(),
                name: None,
            },
            draft: false,
            labels: Vec::new(),
            updated_seconds: number,
            web_url: String::new(),
            head: format!("head{number}"),
            base: None,
            reviewers: Vec::new(),
            start: None,
            approved_by: Vec::new(),
            pipeline: None,
            discussions: Vec::new(),
        }
    }

    fn reviewer(user: &str) -> Reviewer {
        Reviewer {
            user: ForgeUser {
                user: user.to_string(),
                name: None,
            },
            approved: false,
        }
    }

    fn view(
        requests: Vec<MergeRequest>,
        filter: MergeRequestFilter,
        text: &str,
    ) -> MergeRequestList {
        let kept = KeptList {
            host: "git.example.com".to_string(),
            fetched_seconds: 100,
            requests,
            sizes: BTreeMap::new(),
        };
        let context = ListContext {
            instance: ForgeInstance {
                kind: ForgeKind::GitLab,
                host: "git.example.com".to_string(),
            },
            me: Some("aw"),
            jira: Some("https://jira.example.com/"),
            offline: false,
            reviews: &|request| my_review(request, Some("aw")),
        };
        list_view(Some(&kept), filter, text, &context)
    }

    fn numbers(rows: &[MergeRequestRow]) -> Vec<u32> {
        rows.iter().map(|row| row.number).collect()
    }

    #[test]
    fn finds_the_ticket_in_title_or_branch() {
        assert_eq!(ticket_of("FB-1234: PDF", "x"), Some("FB-1234".to_string()));
        assert_eq!(
            ticket_of("PDF", "feature/AB-7-pdf"),
            Some("AB-7".to_string())
        );
        assert_eq!(ticket_of("Fix A- and MB-x", "main"), None);
        assert_eq!(ticket_of("xFB-12", "main"), None);
    }

    #[test]
    fn those_waiting_for_me_come_first() {
        let mut to_review = request(1, "Older", "kai");
        to_review.reviewers.push(reviewer("aw"));
        let mut approved = request(3, "Approved", "kai");
        approved.reviewers.push(reviewer("aw"));
        approved.approved_by.push("aw".to_string());
        let other = request(2, "Other", "kai");

        let list = view(
            vec![to_review, approved, other],
            MergeRequestFilter::default(),
            "",
        );

        assert_eq!(numbers(&list.waiting), vec![1]);
        assert_eq!(numbers(&list.others), vec![3, 2]);
        assert_eq!(list.others[0].review, MyReview::Approved);
    }

    #[test]
    fn the_scope_narrows_to_mine_or_where_i_review() {
        let mut reviewing = request(1, "A", "kai");
        reviewing.reviewers.push(reviewer("aw"));
        let mine = request(2, "B", "aw");
        let other = request(3, "C", "kai");
        let all = vec![reviewing, mine, other];
        let scoped = |scope| {
            let list = view(
                all.clone(),
                MergeRequestFilter {
                    scope,
                    ..MergeRequestFilter::default()
                },
                "",
            );
            let mut found = numbers(&list.waiting);
            found.extend(numbers(&list.others));
            found
        };

        assert_eq!(scoped(MergeRequestScope::Reviewer), vec![1]);
        assert_eq!(scoped(MergeRequestScope::Mine), vec![2]);
        assert_eq!(scoped(MergeRequestScope::All), vec![1, 3, 2]);
    }

    #[test]
    fn filters_by_pipeline_drafts_author_and_label() {
        let mut failed = request(1, "A", "kai");
        failed.pipeline = Some(Pipeline {
            state: PipelineState::Failed,
            web_url: None,
            duration_seconds: None,
        });
        let mut draft = request(2, "B", "eva");
        draft.draft = true;
        draft.labels.push("ui".to_string());
        let all = vec![failed, draft];
        let only = |filter: MergeRequestFilter| numbers(&view(all.clone(), filter, "").others);

        assert_eq!(
            only(MergeRequestFilter {
                failed_pipeline: true,
                ..MergeRequestFilter::default()
            }),
            vec![1]
        );
        assert_eq!(
            only(MergeRequestFilter {
                hide_drafts: true,
                ..MergeRequestFilter::default()
            }),
            vec![1]
        );
        assert_eq!(
            only(MergeRequestFilter {
                author: Some("eva".to_string()),
                ..MergeRequestFilter::default()
            }),
            vec![2]
        );
        assert_eq!(
            only(MergeRequestFilter {
                label: Some("ui".to_string()),
                ..MergeRequestFilter::default()
            }),
            vec![2]
        );
    }

    #[test]
    fn the_search_needs_every_word_and_marks_them() {
        let list = view(
            vec![
                request(482, "FB-12 Rechnungen als PDF", "kai"),
                request(7, "Other", "kai"),
            ],
            MergeRequestFilter::default(),
            "pdf !482",
        );

        assert_eq!(numbers(&list.others), vec![482]);
        let row = &list.others[0];
        assert!(
            row.title
                .iter()
                .any(|part| part.found && part.text == "PDF")
        );
        assert!(row.reference.iter().all(|part| part.found));
        let ticket = row.ticket.as_ref().unwrap();
        assert_eq!(
            ticket.url.as_deref(),
            Some("https://jira.example.com/browse/FB-12")
        );
    }

    #[test]
    fn the_search_finds_author_and_ticket() {
        let list = view(
            vec![request(1, "FB-12 PDF", "kai"), request(2, "Other", "eva")],
            MergeRequestFilter::default(),
            "fb-12 @kai",
        );

        assert_eq!(numbers(&list.others), vec![1]);
    }

    #[test]
    fn counts_open_discussions_and_offers_authors_and_labels() {
        let mut with_talk = request(1, "A", "kai");
        with_talk.labels = vec!["ui".to_string(), "backend".to_string()];
        with_talk.discussions.push(Discussion {
            id: "d".to_string(),
            resolvable: true,
            resolved: false,
            position: None,
            notes: Vec::new(),
        });

        let list = view(
            vec![with_talk, request(2, "B", "eva")],
            MergeRequestFilter::default(),
            "",
        );

        assert_eq!(list.others[1].open_discussions, 1);
        assert_eq!(
            list.authors
                .iter()
                .map(|author| author.user.as_str())
                .collect::<Vec<_>>(),
            vec!["eva", "kai"]
        );
        assert_eq!(list.labels, vec!["backend".to_string(), "ui".to_string()]);
        assert_eq!(list.total, 2);
    }

    #[test]
    fn reads_the_size_git_tells() {
        assert_eq!(
            size_of_shortstat(" 3 files changed, 10 insertions(+), 2 deletions(-)\n"),
            ChangeSize {
                added: 10,
                removed: 2,
                files: 3
            }
        );
        assert_eq!(
            size_of_shortstat(" 1 file changed, 1 deletion(-)"),
            ChangeSize {
                added: 0,
                removed: 1,
                files: 1
            }
        );
    }

    fn talk(id: &str, notes: &[(&str, &str)]) -> Discussion {
        Discussion {
            id: id.to_string(),
            resolvable: true,
            resolved: false,
            position: None,
            notes: notes
                .iter()
                .map(|(note, author)| crate::forge::Note {
                    id: (*note).to_string(),
                    author: ForgeUser {
                        user: (*author).to_string(),
                        name: None,
                    },
                    body: String::new(),
                    created_seconds: 0,
                })
                .collect(),
        }
    }

    fn whats(news: &[MergeRequestNews]) -> Vec<(u32, NewsKind)> {
        news.iter()
            .map(|news| (news.number, news.what.clone()))
            .collect()
    }

    #[test]
    fn a_fetch_tells_of_new_commits_where_the_user_reviews() {
        let mut before = request(1, "PDF", "kai");
        before.reviewers = vec![reviewer("aw")];
        let mut after = before.clone();
        after.head = "newer".to_string();
        let mut other = request(2, "Suche", "kai");
        let before_other = other.clone();
        other.head = "newer".to_string();

        let news = news_of(
            &[before, before_other],
            &[after, other],
            Some("aw"),
            ForgeKind::GitLab,
        );

        assert_eq!(whats(&news), vec![(1, NewsKind::NewCommits)]);
        assert_eq!(news[0].reference, "!1");
    }

    #[test]
    fn a_fetch_tells_of_answers_in_own_merge_requests_and_own_discussions() {
        let mut own = request(1, "Mein MR", "aw");
        own.discussions = vec![talk("d1", &[("n1", "kai")])];
        let mut own_after = own.clone();
        own_after.discussions = vec![talk("d1", &[("n1", "kai"), ("n2", "eva")])];
        let mut theirs = request(2, "Fremd", "kai");
        theirs.discussions = vec![talk("d2", &[("n3", "aw")]), talk("d3", &[("n4", "eva")])];
        let mut theirs_after = theirs.clone();
        theirs_after.discussions = vec![
            talk("d2", &[("n3", "aw"), ("n5", "kai")]),
            talk("d3", &[("n4", "eva"), ("n6", "kai")]),
        ];

        let news = news_of(
            &[own, theirs],
            &[own_after, theirs_after],
            Some("aw"),
            ForgeKind::GitLab,
        );

        assert_eq!(
            whats(&news),
            vec![
                (1, NewsKind::NewReplies { count: 1 }),
                (2, NewsKind::NewReplies { count: 1 })
            ]
        );
    }

    #[test]
    fn a_fetch_tells_of_a_pipeline_that_failed_after_the_approve() {
        let mut before = request(1, "PDF", "kai");
        before.approved_by = vec!["aw".to_string()];
        before.pipeline = Some(Pipeline {
            state: PipelineState::Success,
            web_url: None,
            duration_seconds: None,
        });
        let mut after = before.clone();
        after.pipeline = Some(Pipeline {
            state: PipelineState::Failed,
            web_url: None,
            duration_seconds: None,
        });

        let news = news_of(&[before], &[after.clone()], Some("aw"), ForgeKind::GitHub);
        let again = news_of(&[after.clone()], &[after], Some("aw"), ForgeKind::GitHub);

        assert_eq!(whats(&news), vec![(1, NewsKind::PipelineFailed)]);
        assert_eq!(news[0].reference, "#1");
        assert_eq!(again, Vec::new());
    }
}
