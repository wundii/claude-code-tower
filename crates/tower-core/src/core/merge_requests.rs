//! What the core does with the merge requests of a project (spec 0027, O1, L1 to L5, N1 to
//! N3, M2, M3): fetches them when the list is opened the first time or the user asks, keeps
//! what was fetched for when there is no network, and shows it searched and filtered.

use std::collections::BTreeMap;
use std::path::Path;
use std::sync::PoisonError;
use std::time::Duration;

use super::Core;
use super::forges::{ForgeProject, Forges};
use super::merge_request_comments::{placed_discussions, placed_draft};
use crate::forge::{ForgeError, ForgeKind, MergeRequest};
use crate::forge_client::{Client, forge_of};
use crate::merge_requests::{
    ChangeSize, KeptList, ListContext, MergeRequestBadge, MergeRequestFilter, MergeRequestList,
    MergeRequestMark, MergeRequestNews, MergeRequestReview, MyReview, ReviewContext, list_view,
    my_review, news_of, notes_for, reference, review_view, review_with, size_of_shortstat, ticket,
    waits,
};
use crate::mr_comments::{LineMoves, Shown};
use crate::mr_diff::{self, CommitChanges, ReviewDiff};
use crate::project_files::marks::Words;

/// How long fetching the commits of the merge requests may take (N2).
const HEADS_LIMIT: Duration = Duration::from_secs(180);

impl Core {
    /// What the button in the title bar shows for the project (O1): `None` if it lives on
    /// neither GitLab nor GitHub. Asks no server but, the first time, the host whether it is
    /// a GitLab.
    pub fn merge_request_badge(&self, project: &Path) -> Option<MergeRequestBadge> {
        let found = self.forge_project(project).ok()??;
        let forges = self.forges.as_ref()?;
        let me = forges.logins.me(&found.instance.host);
        let waiting = forges.store.list(&key(project)).map_or(0, |kept| {
            kept.requests
                .iter()
                .filter(|request| waits(self.review_in_list(project, request, me.as_deref())))
                .count()
        });

        Some(MergeRequestBadge {
            kind: found.instance.kind,
            waiting: u32::try_from(waiting).unwrap_or(u32::MAX),
        })
    }

    /// The list of the project, filtered and searched for `text`. The first time since Tower
    /// started it fetches from the server (N1); otherwise it shows what was fetched. A
    /// `filter` is kept for the project; without one the kept one counts (L3).
    ///
    /// # Errors
    ///
    /// Fails with `NeedsToken` if Tower is not signed in and cannot sign in by itself (M2),
    /// and if the project lives on neither GitLab nor GitHub. No network is no error: the list
    /// fetched before is shown (M3).
    pub fn merge_requests(
        &self,
        project: &Path,
        filter: Option<MergeRequestFilter>,
        text: &str,
    ) -> Result<MergeRequestList, ForgeError> {
        let found = self.known_forge_project(project)?;
        let forges = self.forges(&found.instance.host)?;
        let first_time = !forges
            .fetched
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .contains(&key(project));
        if first_time {
            self.fetch_into_store(project, &found, false)?;
        }

        Ok(self.list_of(forges, project, &found, filter, text))
    }

    /// Fetches the merge requests of the project anew (N3). After "fetch all" in the Git log
    /// it also fetches their commits, so that diffs need no more network (N2).
    ///
    /// # Errors
    ///
    /// Like `merge_requests`.
    pub fn fetch_merge_requests(
        &self,
        project: &Path,
        with_commits: bool,
    ) -> Result<MergeRequestList, ForgeError> {
        let found = self.known_forge_project(project)?;
        let news = self.fetch_into_store(project, &found, with_commits)?;
        let forges = self.forges(&found.instance.host)?;
        if with_commits {
            // "Fetch all" clears away the worktrees of what is merged or closed (W5).
            let open: Vec<u32> = forges.store.list(&key(project)).map_or_default(|kept| {
                kept.requests.iter().map(|request| request.number).collect()
            });
            self.remove_closed_worktrees(project, &open);
        }
        let mut list = self.list_of(forges, project, &found, None, "");
        list.news = news;
        Ok(list)
    }

    /// The review of one merge request (R1, R2, D1). The first time since Tower started it
    /// fetches the merge request anew (N1) and its commits if they are not on this machine.
    ///
    /// # Errors
    ///
    /// Like `merge_requests`, and `Server` with status 404 if the project has no open merge
    /// request with this number.
    pub fn merge_request_review(
        &self,
        project: &Path,
        number: u32,
    ) -> Result<MergeRequestReview, ForgeError> {
        let found = self.known_forge_project(project)?;
        let forges = self.forges(&found.instance.host)?;
        let key = key(project);
        let first_time = forges
            .fetched
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(format!("{key}#{number}"));
        if forges.store.list(&key).is_none() {
            self.fetch_into_store(project, &found, false)?;
        }
        if first_time {
            match fetch_one(forges, &found, number) {
                Ok(request) => forges.store.keep_request(&key, request),
                Err(ForgeError::Offline { .. }) => {}
                Err(error) => return Err(error),
            }
        }

        if let Some(request) = kept_request(forges, &key, number)
            && !self.has_commit(project, &request.head)
        {
            self.fetch_heads(project, &found, std::slice::from_ref(&request));
        }
        self.review_of(project, &found, number)
    }

    /// Marks a file of a review as seen or not (D6). Once all files are seen, the head counts
    /// as reviewed (R4).
    ///
    /// # Errors
    ///
    /// Like `merge_request_review`; it asks no server.
    pub fn set_review_file_seen(
        &self,
        project: &Path,
        number: u32,
        path: &str,
        seen: bool,
    ) -> Result<MergeRequestReview, ForgeError> {
        let found = self.known_forge_project(project)?;
        let forges = self.forges(&found.instance.host)?;
        let key = key(project);
        let review = self.review_of(project, &found, number)?;
        if review.base.is_none() {
            return Ok(review);
        }
        let paths: Vec<&str> = review.files.iter().map(|file| file.path.as_str()).collect();
        let blobs = mr_diff::blobs(self.git.as_ref(), project, &review.head, &paths);
        let all_seen = review
            .files
            .iter()
            .all(|file| if file.path == path { seen } else { file.seen });

        forges.reviews.change(&key, number, |memory| {
            if seen {
                memory
                    .seen
                    .insert(path.to_string(), blob_or_gone(&blobs, path));
            } else {
                memory.seen.remove(path);
            }
            if all_seen && !review.files.is_empty() {
                memory.reviewed_head = Some(review.head.clone());
            }
        });
        self.review_of(project, &found, number)
    }

    /// The changes of one commit of a merge request (C2). `None` for what is no commit ID and
    /// for a commit without parent.
    pub fn merge_request_commit(&self, project: &Path, id: &str) -> Option<CommitChanges> {
        if !is_id(id) {
            return None;
        }
        let parent = mr_diff::parent(self.git.as_ref(), project, id)?;
        let files = mr_diff::files(self.git.as_ref(), project, &parent, id);
        Some(CommitChanges { parent, files })
    }

    /// The diff of one file of a review from `base` to `head` over the whole file (D2, D3,
    /// D8), with the lines that came since `reviewed` (D5). `None` if Git cannot show it, and
    /// for states that are no commit IDs.
    pub fn merge_request_diff(
        &self,
        project: &Path,
        states: (&str, &str),
        file: (&str, Option<&str>),
        ignore_blanks: bool,
        reviewed: Option<&str>,
    ) -> Option<ReviewDiff> {
        if !is_id(states.0) || !is_id(states.1) {
            return None;
        }
        let diff = mr_diff::file_diff(self.git.as_ref(), project, states, file, ignore_blanks)?;
        let new_lines = reviewed
            .filter(|reviewed| is_id(reviewed) && *reviewed != states.0)
            .and_then(|reviewed| {
                mr_diff::file_diff(
                    self.git.as_ref(),
                    project,
                    (reviewed, states.1),
                    file,
                    ignore_blanks,
                )
            })
            .map_or_default(|since| mr_diff::added_lines(&since.diff));
        Some(ReviewDiff { diff, new_lines })
    }

    /// The review as it is kept, laid out with the commits on this machine and what Tower
    /// remembers of the user's review. Asks no server.
    pub(super) fn review_of(
        &self,
        project: &Path,
        found: &ForgeProject,
        number: u32,
    ) -> Result<MergeRequestReview, ForgeError> {
        let forges = self.forges(&found.instance.host)?;
        let key = key(project);
        let kept = forges.store.list(&key);
        let request = kept_request(forges, &key, number).ok_or_else(|| ForgeError::Server {
            host: found.instance.host.clone(),
            status: 404,
            details: reference(found.instance.kind, number),
        })?;
        let me = forges.logins.me(&found.instance.host);
        if let Some(me) = me.as_deref() {
            let notes = notes_for(&request, me);
            forges.reviews.change(&key, number, |memory| {
                memory.known_notes = Some(notes.into_iter().collect());
            });
        }
        let mut memory = forges.reviews.get(&key, number);
        if my_review(&request, me.as_deref()) == MyReview::Approved
            && memory.reviewed_head.is_none()
        {
            // Approved elsewhere before Tower knew: the head as it is now counts as reviewed.
            forges.reviews.change(&key, number, |kept| {
                kept.reviewed_head = Some(request.head.clone());
            });
            memory.reviewed_head = Some(request.head.clone());
        }

        let base = self.compared_base(project, found, &request);
        let moves = LineMoves::new(self.git.as_ref(), project);
        let shown = base.as_deref().map(|base| Shown {
            base,
            head: &request.head,
        });
        let discussions = placed_discussions(&moves, &request.discussions, shown);
        let draft_comments = placed_draft(&moves, &memory.draft, shown);
        let reviewed_head = memory
            .reviewed_head
            .clone()
            .filter(|reviewed| *reviewed != request.head && self.has_commit(project, reviewed));
        let new_commits = match &reviewed_head {
            Some(reviewed) => {
                mr_diff::commits_between(self.git.as_ref(), project, reviewed, &request.head)
            }
            None => Vec::new(),
        };
        let changed = match &reviewed_head {
            Some(reviewed) => {
                mr_diff::changed_paths(self.git.as_ref(), project, reviewed, &request.head)
            }
            None => Vec::new(),
        };

        let (mut files, mut commits) = match &base {
            Some(base) => (
                mr_diff::files(self.git.as_ref(), project, base, &request.head),
                mr_diff::commits(self.git.as_ref(), project, base, &request.head),
            ),
            None => (Vec::new(), Vec::new()),
        };
        let paths: Vec<&str> = files.iter().map(|file| file.path.as_str()).collect();
        let blobs = if memory.seen.is_empty() {
            BTreeMap::new()
        } else {
            mr_diff::blobs(self.git.as_ref(), project, &request.head, &paths)
        };
        for file in &mut files {
            file.seen = memory
                .seen
                .get(&file.path)
                .is_some_and(|blob| *blob == blob_or_gone(&blobs, &file.path));
            file.new_since_review = changed.contains(&file.path);
        }
        for commit in &mut commits {
            commit.new_since_review = new_commits.contains(&commit.id);
        }

        let jira = forges.store.jira();
        let offline = forges
            .offline
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .contains(&key);
        let review = review_with(my_review(&request, me.as_deref()), new_commits.len());

        Ok(review_view(
            request,
            ReviewContext {
                instance: found.instance.clone(),
                me: me.as_deref(),
                jira: jira.as_deref(),
                offline,
                fetched_seconds: kept.as_ref().map(|kept| kept.fetched_seconds),
                size: kept
                    .as_ref()
                    .and_then(|kept| kept.sizes.get(&number).copied()),
                base,
                reviewed_head,
                review,
                files,
                commits,
                discussions,
                draft_comments,
            },
        ))
    }

    /// Where the user's review of a merge request in the list stands (L1, R4): with the
    /// commits that came since the head the user last reviewed.
    fn review_in_list(&self, project: &Path, request: &MergeRequest, me: Option<&str>) -> MyReview {
        let review = my_review(request, me);
        let Some(forges) = &self.forges else {
            return review;
        };
        let memory = forges.reviews.get(&key(project), request.number);
        if review == MyReview::Author {
            let (Some(me), Some(known)) = (me, &memory.known_notes) else {
                return review;
            };
            let replies = notes_for(request, me)
                .iter()
                .filter(|note| !known.contains(*note))
                .count();
            return if replies == 0 {
                review
            } else {
                MyReview::NewReplies {
                    count: u32::try_from(replies).unwrap_or(u32::MAX),
                }
            };
        }
        let new_commits = memory
            .reviewed_head
            .filter(|reviewed| {
                *reviewed != request.head
                    && self.has_commit(project, reviewed)
                    && self.has_commit(project, &request.head)
            })
            .map_or(0, |reviewed| {
                mr_diff::commits_between(self.git.as_ref(), project, &reviewed, &request.head).len()
            });
        review_with(review, new_commits)
    }

    /// Where the target branch and the merge request part (D2): the merge base of what the
    /// server names as base, or else the target branch of the remote, with the head.
    fn compared_base(
        &self,
        project: &Path,
        found: &ForgeProject,
        request: &MergeRequest,
    ) -> Option<String> {
        if !self.has_commit(project, &request.head) {
            return None;
        }
        let target = format!("{}/{}", found.remote, request.target_branch);
        request
            .base
            .iter()
            .filter(|base| self.has_commit(project, base))
            .cloned()
            .chain(std::iter::once(target))
            .find_map(|base| mr_diff::merge_base(self.git.as_ref(), project, &base, &request.head))
    }

    /// The open merge requests as the Git log marks them (O3, O4), from what was fetched
    /// last. Asks no server; empty for a project on neither GitLab nor GitHub.
    pub fn merge_request_marks(&self, project: &Path) -> Vec<MergeRequestMark> {
        let Ok(Some(found)) = self.forge_project(project) else {
            return Vec::new();
        };
        let Some(forges) = &self.forges else {
            return Vec::new();
        };
        let Some(kept) = forges.store.list(&key(project)) else {
            return Vec::new();
        };
        let me = forges.logins.me(&found.instance.host);
        let jira = forges.store.jira();
        let nothing = Words::of("");
        kept.requests
            .iter()
            .map(|request| {
                let review = self.review_in_list(project, request, me.as_deref());
                MergeRequestMark {
                    number: request.number,
                    reference: reference(found.instance.kind, request.number),
                    title: request.title.clone(),
                    source_branch: request.source_branch.clone(),
                    head: request.head.clone(),
                    pipeline: request.pipeline.clone(),
                    ticket: ticket(request, jira.as_deref(), &nothing),
                    review,
                    reviewer: me.as_deref().is_some_and(|me| {
                        request
                            .reviewers
                            .iter()
                            .any(|reviewer| reviewer.user.user == me)
                    }),
                    waiting: waits(review),
                }
            })
            .collect()
    }

    /// Where Jira is, to link tickets (L1, R2).
    pub fn jira_address(&self) -> Option<String> {
        self.forges.as_ref()?.store.jira()
    }

    /// Sets where Jira is; an empty text forgets it.
    pub fn set_jira_address(&self, address: &str) {
        let Some(forges) = &self.forges else {
            return;
        };
        let address = address.trim().trim_end_matches('/');
        forges
            .store
            .keep_jira((!address.is_empty()).then(|| address.to_string()));
    }

    pub(super) fn known_forge_project(&self, project: &Path) -> Result<ForgeProject, ForgeError> {
        self.forge_project(project)?
            .ok_or_else(|| ForgeError::Unknown {
                host: project.display().to_string(),
            })
    }

    fn list_of(
        &self,
        forges: &Forges,
        project: &Path,
        found: &ForgeProject,
        filter: Option<MergeRequestFilter>,
        text: &str,
    ) -> MergeRequestList {
        let key = key(project);
        let filter = match filter {
            Some(filter) => {
                forges.store.keep_filter(&key, filter.clone());
                filter
            }
            None => forges.store.filter(&key),
        };
        let me = forges.logins.me(&found.instance.host);
        let jira = forges.store.jira();
        let offline = forges
            .offline
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .contains(&key);
        let reviews = |request: &MergeRequest| self.review_in_list(project, request, me.as_deref());
        let context = ListContext {
            instance: found.instance.clone(),
            me: me.as_deref(),
            jira: jira.as_deref(),
            offline,
            reviews: &reviews,
        };

        list_view(forges.store.list(&key).as_ref(), filter, text, &context)
    }

    /// Fetches from the server and keeps it. Without network the kept list stays and is
    /// marked as offline (M3).
    fn fetch_into_store(
        &self,
        project: &Path,
        found: &ForgeProject,
        with_commits: bool,
    ) -> Result<Vec<MergeRequestNews>, ForgeError> {
        let forges = self.forges(&found.instance.host)?;
        let key = key(project);

        let fetched = fetch_from_server(forges, found);
        forges
            .fetched
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(key.clone());
        let mut offline = forges
            .offline
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        let requests = match fetched {
            Ok(requests) => {
                offline.remove(&key);
                requests
            }
            Err(ForgeError::Offline { .. }) => {
                offline.insert(key);
                return Ok(Vec::new());
            }
            Err(error) => return Err(error),
        };
        drop(offline);

        if with_commits {
            self.fetch_heads(project, found, &requests);
        }
        let sizes = self.sizes(project, &requests);
        let me = forges.logins.me(&found.instance.host);
        let before = forges.store.list(&key).map_or_default(|kept| kept.requests);
        let news = news_of(&before, &requests, me.as_deref(), found.instance.kind);
        if let Some(me) = me.as_deref() {
            // What stands in the user's own merge requests when Tower first sees them counts as
            // read; only what comes later waits (E2).
            for request in requests.iter().filter(|request| request.author.user == me) {
                let notes = notes_for(request, me);
                forges.reviews.change(&key, request.number, |memory| {
                    if memory.known_notes.is_none() {
                        memory.known_notes = Some(notes.into_iter().collect());
                    }
                });
            }
        }
        forges.store.keep_list(
            &key,
            KeptList {
                host: found.instance.host.clone(),
                fetched_seconds: (self.now)(),
                requests,
                sizes,
            },
        );
        Ok(news)
    }

    /// Fetches the commits of merge requests that are not on this machine yet (N2). If that
    /// fails, the diffs need the network later; that is no error now.
    fn fetch_heads(&self, project: &Path, found: &ForgeProject, requests: &[MergeRequest]) {
        let missing: Vec<String> = requests
            .iter()
            .filter(|request| !self.has_commit(project, &request.head))
            .map(|request| head_ref(found.instance.kind, request.number))
            .collect();
        if missing.is_empty() {
            return;
        }
        let Ok(running) = self.git_changes.begin(self.git.as_ref(), project) else {
            return;
        };

        let mut arguments = vec!["fetch", "--no-tags", "--no-write-fetch-head", &found.remote];
        arguments.extend(missing.iter().map(String::as_str));
        self.git
            .change(project, &arguments, HEADS_LIMIT, running.stop())
            .ok();
    }

    /// The size of each merge request whose commits are on this machine (L1).
    fn sizes(&self, project: &Path, requests: &[MergeRequest]) -> BTreeMap<u32, ChangeSize> {
        let mut sizes = BTreeMap::new();
        for request in requests {
            let Some(base) = &request.base else {
                continue;
            };
            let range = format!("{base}...{}", request.head);
            let Ok(ran) = self.git.run(project, &["diff", "--shortstat", &range]) else {
                continue;
            };
            if ran.succeeded {
                sizes.insert(request.number, size_of_shortstat(&ran.stdout));
            }
        }
        sizes
    }

    pub(crate) fn has_commit(&self, project: &Path, id: &str) -> bool {
        let object = format!("{id}^{{commit}}");
        self.git
            .run(project, &["cat-file", "-e", &object])
            .is_ok_and(|ran| ran.succeeded)
    }
}

/// The project folder as the key of what is kept.
pub(crate) fn key(project: &Path) -> String {
    project.display().to_string()
}

/// Where the server keeps the commits of a merge request.
pub(crate) fn head_ref(kind: ForgeKind, number: u32) -> String {
    match kind {
        ForgeKind::GitLab => format!("refs/merge-requests/{number}/head"),
        ForgeKind::GitHub => format!("refs/pull/{number}/head"),
    }
}

/// What is a full or short commit ID, and so cannot be taken for an option of Git.
fn is_id(id: &str) -> bool {
    !id.is_empty() && id.chars().all(|letter| letter.is_ascii_hexdigit())
}

/// A file that is gone in the head has no blob; seeing it counts as long as it stays gone.
fn blob_or_gone(blobs: &BTreeMap<String, String>, path: &str) -> String {
    blobs
        .get(path)
        .cloned()
        .unwrap_or_else(|| "gone".to_string())
}

pub(super) fn kept_request(forges: &Forges, key: &str, number: u32) -> Option<MergeRequest> {
    forges
        .store
        .list(key)?
        .requests
        .into_iter()
        .find(|request| request.number == number)
}

pub(super) fn fetch_one(
    forges: &Forges,
    found: &ForgeProject,
    number: u32,
) -> Result<MergeRequest, ForgeError> {
    let host = &found.instance.host;
    let web = forges.logins.web(host)?;
    forges.logins.with_token(host, |token| {
        let client = Client {
            http: forges.http.as_ref(),
            kind: found.instance.kind,
            host,
            web: &web,
            token,
        };
        forge_of(found.instance.kind).merge_request(&client, &found.path, number)
    })
}

fn fetch_from_server(
    forges: &Forges,
    found: &ForgeProject,
) -> Result<Vec<MergeRequest>, ForgeError> {
    let host = &found.instance.host;
    let web = forges.logins.web(host)?;
    forges.logins.with_token(host, |token| {
        let client = Client {
            http: forges.http.as_ref(),
            kind: found.instance.kind,
            host,
            web: &web,
            token,
        };
        forge_of(found.instance.kind).merge_requests(&client, &found.path)
    })
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;
    use std::sync::Arc;

    use super::*;
    use crate::environment::Environment;
    use crate::file_system::MemoryFileSystem;
    use crate::forge_auth::ForgeOutside;
    use crate::forge_http::{Method, ScriptedHttp};
    use crate::forge_secrets::MemorySecrets;
    use crate::forge_tools::ScriptedTools;
    use crate::git_stash::FakeGit;
    use crate::gitlab::tests::{API, answering};
    use crate::merge_requests::{MergeRequestScope, MyReview};

    const PROJECT: &str = "/work/tower";
    const HOST: &str = "git.example.com";

    struct Home;

    impl Environment for Home {
        fn variable(&self, name: &str) -> Option<String> {
            (name == "HOME").then(|| "/home/me".to_string())
        }
    }

    struct World {
        core: Core,
        http: Arc<ScriptedHttp>,
        files: Arc<MemoryFileSystem>,
        secrets: Arc<MemorySecrets>,
        git: FakeGit,
    }

    fn world_with(
        files: Arc<MemoryFileSystem>,
        http: Arc<ScriptedHttp>,
        secrets: Arc<MemorySecrets>,
    ) -> World {
        files.add_folder(PROJECT);
        let mut git = FakeGit::new();
        git.answer(&["remote"], "origin\n");
        git.answer(
            &["remote", "get-url", "origin"],
            "git@git.example.com:team/tower.git\n",
        );
        git.answer(
            &["diff", "--shortstat", "base1...head1"],
            " 2 files changed, 5 insertions(+)\n",
        );
        git.answer(&["cat-file", "-e", "head1^{commit}"], "");
        git.answer(&["cat-file", "-e", "base1^{commit}"], "");
        git.answer(&["merge-base", "base1", "head1"], "base1\n");
        git.answer(
            &["diff", "-M", "--name-status", "-z", "base1", "head1"],
            "M\0src/a.rs\0A\0Cargo.lock\0",
        );
        git.answer(
            &["diff", "-M", "--numstat", "-z", "base1", "head1"],
            "4\t1\tsrc/a.rs\0900\t0\tCargo.lock\0",
        );
        git.answer(
            &[
                "log",
                "--format=%H%x1f%an%x1f%at%x1f%s",
                "base1..head1",
                "--",
            ],
            "head1\x1fKai\x1f1796400000\x1fPDF bauen\n",
        );
        git.answer(
            &[
                "ls-tree",
                "-r",
                "-z",
                "head1",
                "--",
                "src/a.rs",
                "Cargo.lock",
            ],
            "100644 blob b1\tsrc/a.rs\x00100644 blob b2\tCargo.lock\x00",
        );
        git.answer(&["cat-file", "-e", "old1^{commit}"], "");
        git.answer(&["rev-list", "old1..head1", "--"], "head1\n");
        git.answer(
            &[
                "diff",
                "--no-color",
                "--no-ext-diff",
                "--unified=0",
                "old1",
                "head1",
                "--",
                "src/a.rs",
            ],
            "@@ -3 +3,2 @@\n@@ -10,0 +12,4 @@\n",
        );
        git.answer(
            &["diff", "--name-only", "-z", "old1", "head1", "--"],
            "src/a.rs\0",
        );
        git.answer(
            &[
                "worktree",
                "add",
                "--detach",
                "/home/me/.local/share/tower/worktrees/tower-482",
                "head1",
            ],
            "",
        );
        git.answer(&["rev-parse", "HEAD"], "head1\n");
        git.answer(
            &["worktree", "list", "--porcelain"],
            "worktree /work/tower\nHEAD head0\n\nworktree /home/me/.local/share/tower/worktrees/tower-482\nHEAD head1\ndetached\n\nworktree /home/me/.local/share/tower/worktrees/tower-470\nHEAD h470\ndetached\n\nworktree /elsewhere/tower-9\n",
        );
        let git_runs = git.clone();
        let mut outside = crate::core::tests::outside(&files);
        outside.git = Arc::new(git);
        let core = Core::start(&Home, outside, "0.0.0").unwrap();
        core.add_project(&PathBuf::from(PROJECT)).unwrap();
        let core = core.with_forges(ForgeOutside {
            http: http.clone(),
            secrets: secrets.clone(),
            tools: Arc::new(ScriptedTools::default()),
        });
        World {
            core,
            http,
            files,
            secrets,
            git: git_runs,
        }
    }

    /// Tower signed in at a GitLab of one's own as `aw`, with `!482` open.
    fn world() -> World {
        let http = Arc::new(ScriptedHttp::default());
        http.answer(
            "https://git.example.com/api/v4/version",
            401,
            r#"{"message":"401 Unauthorized"}"#,
        );
        http.answer(
            "https://git.example.com/api/v4/user",
            200,
            r#"{"username":"aw","name":"Andreas"}"#,
        );
        answering(&http);
        let world = world_with(Arc::new(MemoryFileSystem::new()), http, Arc::default());
        world.core.project_forge(Path::new(PROJECT)).unwrap();
        world
            .core
            .forge_sign_in_with_token(HOST, "glpat-x")
            .unwrap();
        world
    }

    fn list_asks(world: &World) -> usize {
        world
            .http
            .asked()
            .iter()
            .filter(|asked| asked.starts_with(&format!("{API}?state=opened")))
            .count()
    }

    #[test]
    fn the_list_is_fetched_when_it_is_opened_the_first_time() {
        let world = world();

        let list = world
            .core
            .merge_requests(Path::new(PROJECT), None, "")
            .unwrap();
        world
            .core
            .merge_requests(Path::new(PROJECT), None, "pdf")
            .unwrap();

        assert_eq!(list_asks(&world), 1);
        assert_eq!(list.me.as_deref(), Some("aw"));
        assert_eq!(list.waiting.len(), 1);
        assert_eq!(list.waiting[0].review, MyReview::ToReview);
        assert_eq!(
            list.waiting[0].size,
            Some(ChangeSize {
                added: 5,
                removed: 0,
                files: 2
            })
        );
        assert_eq!(list.fetched_seconds, Some(0));
    }

    #[test]
    fn reloading_fetches_again() {
        let world = world();
        world
            .core
            .merge_requests(Path::new(PROJECT), None, "")
            .unwrap();

        world
            .core
            .fetch_merge_requests(Path::new(PROJECT), false)
            .unwrap();

        assert_eq!(list_asks(&world), 2);
    }

    #[test]
    fn without_network_the_list_fetched_before_stays() {
        let world = world();
        world
            .core
            .merge_requests(Path::new(PROJECT), None, "")
            .unwrap();
        let offline_http = Arc::new(ScriptedHttp::default());
        let again = world_with(world.files.clone(), offline_http, world.secrets.clone());

        let list = again
            .core
            .merge_requests(Path::new(PROJECT), None, "")
            .unwrap();

        assert!(list.offline);
        assert_eq!(list.waiting.len(), 1);
    }

    #[test]
    fn the_badge_counts_what_waits_without_asking_the_server() {
        let world = world();
        assert_eq!(
            world.core.merge_request_badge(Path::new(PROJECT)),
            Some(MergeRequestBadge {
                kind: ForgeKind::GitLab,
                waiting: 0
            })
        );
        world
            .core
            .merge_requests(Path::new(PROJECT), None, "")
            .unwrap();

        let badge = world.core.merge_request_badge(Path::new(PROJECT)).unwrap();

        assert_eq!(badge.waiting, 1);
        assert_eq!(list_asks(&world), 1);
    }

    #[test]
    fn the_filter_is_kept_for_the_project() {
        let world = world();
        let mine = MergeRequestFilter {
            scope: MergeRequestScope::Mine,
            ..MergeRequestFilter::default()
        };
        world
            .core
            .merge_requests(Path::new(PROJECT), Some(mine.clone()), "")
            .unwrap();

        let again = world_with(
            world.files.clone(),
            world.http.clone(),
            world.secrets.clone(),
        );
        let list = again
            .core
            .merge_requests(Path::new(PROJECT), None, "")
            .unwrap();

        assert_eq!(list.filter, mine);
        assert!(list.waiting.is_empty() && list.others.is_empty());
    }

    #[test]
    fn jira_links_the_ticket() {
        let world = world();
        world.core.set_jira_address(" https://jira.example.com/ ");

        let list = world
            .core
            .merge_requests(Path::new(PROJECT), None, "")
            .unwrap();

        assert_eq!(
            list.waiting[0].ticket.as_ref().unwrap().url.as_deref(),
            Some("https://jira.example.com/browse/FB-1234")
        );
    }

    fn single_asks(world: &World) -> usize {
        let single = format!("{API}/482 ");
        world
            .http
            .asked()
            .iter()
            .filter(|asked| asked.starts_with(&single))
            .count()
    }

    #[test]
    fn the_review_shows_the_merge_request_with_its_files_and_commits() {
        let world = world();

        let review = world
            .core
            .merge_request_review(Path::new(PROJECT), 482)
            .unwrap();

        assert_eq!(review.reference, "!482");
        assert_eq!(review.description, "Macht **PDF**.");
        assert_eq!(review.base.as_deref(), Some("base1"));
        assert_eq!(review.head, "head1");
        let paths: Vec<(&str, bool)> = review
            .files
            .iter()
            .map(|file| (file.path.as_str(), file.generated))
            .collect();
        assert_eq!(paths, vec![("src/a.rs", false), ("Cargo.lock", true)]);
        assert_eq!(review.files[0].added, Some(4));
        assert_eq!(review.commits.len(), 1);
        assert_eq!(review.commits[0].subject, "PDF bauen");
        assert_eq!(review.review, MyReview::ToReview);
    }

    #[test]
    fn the_review_fetches_its_merge_request_once_per_run() {
        let world = world();
        world
            .core
            .merge_requests(Path::new(PROJECT), None, "")
            .unwrap();
        let before = single_asks(&world);

        world
            .core
            .merge_request_review(Path::new(PROJECT), 482)
            .unwrap();
        world
            .core
            .merge_request_review(Path::new(PROJECT), 482)
            .unwrap();

        assert_eq!(single_asks(&world), before + 1);
    }

    #[test]
    fn a_review_of_an_unknown_number_fails() {
        let world = world();

        let error = world
            .core
            .merge_request_review(Path::new(PROJECT), 7)
            .unwrap_err();

        assert!(matches!(error, ForgeError::Server { status: 404, .. }));
    }

    #[test]
    fn the_diff_takes_only_commit_ids() {
        let world = world();

        let diff = world.core.merge_request_diff(
            Path::new(PROJECT),
            ("--output=/tmp/x", "head1"),
            ("src/a.rs", None),
            false,
            None,
        );

        assert_eq!(diff, None);
    }

    #[test]
    fn seeing_all_files_makes_the_head_the_reviewed_one() {
        let world = world();
        let project = Path::new(PROJECT);
        world.core.merge_request_review(project, 482).unwrap();

        let review = world
            .core
            .set_review_file_seen(project, 482, "src/a.rs", true)
            .unwrap();
        assert!(review.files[0].seen);
        assert!(!review.files[1].seen);
        assert_eq!(
            world
                .core
                .forges
                .as_ref()
                .unwrap()
                .reviews
                .get(PROJECT, 482)
                .reviewed_head,
            None
        );

        world
            .core
            .set_review_file_seen(project, 482, "Cargo.lock", true)
            .unwrap();

        let memory = world
            .core
            .forges
            .as_ref()
            .unwrap()
            .reviews
            .get(PROJECT, 482);
        assert_eq!(memory.reviewed_head.as_deref(), Some("head1"));
        assert_eq!(memory.seen.get("src/a.rs").map(String::as_str), Some("b1"));
    }

    #[test]
    fn commits_since_the_review_count_and_are_marked() {
        let world = world();
        world
            .core
            .forges
            .as_ref()
            .unwrap()
            .reviews
            .change(PROJECT, 482, |memory| {
                memory.reviewed_head = Some("old1".to_string());
                memory.seen.insert("src/a.rs".to_string(), "b0".to_string());
            });

        let list = world
            .core
            .merge_requests(Path::new(PROJECT), None, "")
            .unwrap();
        let review = world
            .core
            .merge_request_review(Path::new(PROJECT), 482)
            .unwrap();

        assert_eq!(list.waiting[0].review, MyReview::NewCommits { count: 1 });
        assert_eq!(review.review, MyReview::NewCommits { count: 1 });
        assert_eq!(review.reviewed_head.as_deref(), Some("old1"));
        assert!(review.files[0].new_since_review && !review.files[0].seen);
        assert!(!review.files[1].new_since_review);
        assert!(review.commits[0].new_since_review);
    }

    #[test]
    fn the_git_log_marks_the_merge_requests_fetched_last() {
        let world = world();
        assert_eq!(
            world.core.merge_request_marks(Path::new(PROJECT)),
            Vec::new()
        );
        world
            .core
            .merge_requests(Path::new(PROJECT), None, "")
            .unwrap();

        let marks = world.core.merge_request_marks(Path::new(PROJECT));

        assert_eq!(marks.len(), 1);
        assert_eq!(marks[0].reference, "!482");
        assert_eq!(marks[0].source_branch, "feature/pdf");
        assert_eq!(marks[0].head, "head1");
        assert!(marks[0].reviewer);
        assert!(marks[0].waiting);
        assert_eq!(marks[0].review, MyReview::ToReview);
    }

    #[test]
    fn answers_in_an_own_merge_request_wait_until_it_is_opened() {
        let world = world();
        let project = Path::new(PROJECT);
        world.core.forge_sign_out(HOST).unwrap();
        world.http.answer(
            "https://git.example.com/api/v4/user",
            200,
            r#"{"username":"kollege","name":"Kai"}"#,
        );
        world
            .core
            .forge_sign_in_with_token(HOST, "glpat-y")
            .unwrap();
        world.core.merge_requests(project, None, "").unwrap();
        let mine = |world: &World| {
            let list = world.core.merge_requests(project, None, "").unwrap();
            list.waiting
                .iter()
                .chain(&list.others)
                .find(|row| row.number == 482)
                .unwrap()
                .review
        };
        assert_eq!(mine(&world), MyReview::Author);

        world
            .core
            .forges
            .as_ref()
            .unwrap()
            .reviews
            .change(PROJECT, 482, |memory| {
                memory.known_notes = Some(std::collections::BTreeSet::new());
            });
        assert_eq!(mine(&world), MyReview::NewReplies { count: 2 });

        world.core.merge_request_review(project, 482).unwrap();
        assert_eq!(mine(&world), MyReview::Author);
    }

    #[test]
    fn a_project_elsewhere_has_no_merge_requests() {
        let world = world_with(
            Arc::new(MemoryFileSystem::new()),
            Arc::default(),
            Arc::default(),
        );

        assert_eq!(world.core.merge_request_badge(Path::new(PROJECT)), None);
    }

    fn comment(
        id: &str,
        body: &str,
        place: Option<crate::forge::CommentPlace>,
    ) -> crate::forge::DraftComment {
        crate::forge::DraftComment {
            id: id.to_string(),
            body: body.to_string(),
            place,
        }
    }

    fn on_line(head: &str, new_line: u32) -> crate::forge::CommentPlace {
        crate::forge::CommentPlace {
            path: "src/a.rs".to_string(),
            old_path: "src/a.rs".to_string(),
            line: crate::forge::LineRef {
                old_line: None,
                new_line: Some(new_line),
            },
            start: None,
            base: "base1".to_string(),
            head: head.to_string(),
        }
    }

    #[test]
    fn the_draft_keeps_new_comments_changes_them_and_takes_out_empty_ones() {
        let world = world();
        let project = Path::new(PROJECT);
        world.core.merge_request_review(project, 482).unwrap();

        let review = world
            .core
            .save_draft_comment(
                project,
                482,
                comment("", "Warum?", Some(on_line("head1", 4))),
            )
            .unwrap();
        assert_eq!(review.draft_comments.len(), 1);
        assert_eq!(review.draft_comments[0].comment.id, "d1");

        let review = world
            .core
            .save_draft_comment(
                project,
                482,
                comment("d1", "Wozu?", Some(on_line("head1", 4))),
            )
            .unwrap();
        assert_eq!(review.draft_comments[0].comment.body, "Wozu?");

        let review = world
            .core
            .save_draft_comment(project, 482, comment("d1", " ", None))
            .unwrap();
        assert_eq!(review.draft_comments, Vec::new());
    }

    #[test]
    fn a_comment_of_the_draft_follows_its_line_or_is_gone() {
        let world = world();
        let project = Path::new(PROJECT);
        world.core.merge_request_review(project, 482).unwrap();
        world
            .core
            .save_draft_comment(project, 482, comment("", "Hier", Some(on_line("old1", 5))))
            .unwrap();

        let review = world
            .core
            .save_draft_comment(project, 482, comment("", "Weg", Some(on_line("old1", 3))))
            .unwrap();

        let follows = &review.draft_comments[0];
        assert!(!follows.gone);
        let place = follows.comment.place.as_ref().unwrap();
        assert_eq!(place.line.new_line, Some(6));
        assert_eq!(place.head, "head1");
        assert!(review.draft_comments[1].gone);
    }

    #[test]
    fn discussions_stand_at_their_lines_and_count_when_open() {
        let world = world();
        let review = world
            .core
            .merge_request_review(Path::new(PROJECT), 482)
            .unwrap();

        assert_eq!(review.open_discussions, 1);
        let on_lines = &review.discussions[0];
        assert_eq!(on_lines.line.and_then(|line| line.new_line), Some(12));
        assert_eq!(on_lines.start.and_then(|line| line.new_line), Some(10));
        assert!(!on_lines.outdated);
        assert_eq!(review.discussions[1].line, None);
    }

    #[test]
    fn sending_the_draft_publishes_it_and_empties_it() {
        let world = world();
        let project = Path::new(PROJECT);
        world.core.merge_request_review(project, 482).unwrap();
        world
            .core
            .save_draft_comment(project, 482, comment("", "Gut so.", None))
            .unwrap();
        world.http.answer_to(
            Method::Post,
            &format!("{API}/482/draft_notes"),
            201,
            r#"{"id": 7}"#,
        );
        world.http.answer_to(
            Method::Post,
            &format!("{API}/482/draft_notes/bulk_publish"),
            204,
            "",
        );

        let review = world.core.send_draft(project, 482).unwrap();

        assert_eq!(review.draft_comments, Vec::new());
        let memory = world
            .core
            .forges
            .as_ref()
            .unwrap()
            .reviews
            .get(PROJECT, 482);
        assert_eq!(memory.reviewed_head.as_deref(), Some("head1"));
        assert!(
            world
                .http
                .asked()
                .iter()
                .any(|line| line.starts_with(&format!("POST {API}/482/draft_notes/bulk_publish")))
        );
    }

    #[test]
    fn a_refused_draft_stays() {
        let world = world();
        let project = Path::new(PROJECT);
        world.core.merge_request_review(project, 482).unwrap();
        world
            .core
            .save_draft_comment(project, 482, comment("", "Gut so.", None))
            .unwrap();
        world.http.answer_to(
            Method::Post,
            &format!("{API}/482/draft_notes"),
            403,
            r#"{"message": "403 Forbidden"}"#,
        );

        let result = world.core.send_draft(project, 482);

        assert!(matches!(
            result,
            Err(ForgeError::Server { status: 403, .. })
        ));
        let memory = world
            .core
            .forges
            .as_ref()
            .unwrap()
            .reviews
            .get(PROJECT, 482);
        assert_eq!(memory.draft.len(), 1);
    }

    #[test]
    fn answers_and_resolves_a_discussion_and_fetches_anew() {
        let world = world();
        let project = Path::new(PROJECT);
        world.core.merge_request_review(project, 482).unwrap();
        world.http.answer_to(
            Method::Post,
            &format!("{API}/482/discussions/d1/notes"),
            201,
            "{}",
        );
        world.http.answer_to(
            Method::Put,
            &format!("{API}/482/discussions/d1?resolved=true"),
            200,
            "{}",
        );
        let before = world.http.asked().len();

        world
            .core
            .reply_to_discussion(project, 482, "d1", "Erledigt.")
            .unwrap();
        world
            .core
            .resolve_discussion(project, 482, "d1", true)
            .unwrap();

        let asked = world.http.asked();
        let asked = &asked[before..];
        assert!(asked[0].starts_with(&format!("POST {API}/482/discussions/d1/notes")));
        assert!(
            asked
                .iter()
                .any(|line| line.starts_with(&format!("{API}/482 ")))
        );
        assert!(
            world
                .core
                .resolve_discussion(project, 482, "nope", true)
                .is_err()
        );
    }

    #[test]
    fn approving_sends_the_draft_first_and_counts_as_review() {
        let world = world();
        let project = Path::new(PROJECT);
        world.core.merge_request_review(project, 482).unwrap();
        world
            .core
            .save_draft_comment(project, 482, comment("", "Gut so.", None))
            .unwrap();
        for (method, address, answer) in [
            (
                Method::Post,
                format!("{API}/482/draft_notes"),
                r#"{"id": 7}"#,
            ),
            (
                Method::Post,
                format!("{API}/482/draft_notes/bulk_publish"),
                "",
            ),
            (
                Method::Post,
                format!("{API}/482/discussions"),
                r#"{"id": "d9"}"#,
            ),
            (
                Method::Put,
                format!("{API}/482/discussions/d9?resolved=true"),
                "{}",
            ),
            (Method::Post, format!("{API}/482/approve"), "{}"),
        ] {
            world.http.answer_to(method, &address, 200, answer);
        }

        let result = world
            .core
            .approve_merge_request(project, 482, "Passt.", true, true)
            .unwrap();

        assert_eq!(result.failures, Vec::new());
        assert_eq!(result.review.draft_comments, Vec::new());
        let memory = world
            .core
            .forges
            .as_ref()
            .unwrap()
            .reviews
            .get(PROJECT, 482);
        assert_eq!(memory.reviewed_head.as_deref(), Some("head1"));
    }

    #[test]
    fn a_refused_approve_keeps_the_draft_that_did_not_go() {
        let world = world();
        let project = Path::new(PROJECT);
        world.core.merge_request_review(project, 482).unwrap();
        world
            .core
            .save_draft_comment(project, 482, comment("", "Gut so.", None))
            .unwrap();
        world.http.answer_to(
            Method::Post,
            &format!("{API}/482/draft_notes"),
            403,
            r#"{"message": "403 Forbidden"}"#,
        );
        world
            .http
            .answer_to(Method::Post, &format!("{API}/482/approve"), 201, "{}");

        let result = world
            .core
            .approve_merge_request(project, 482, "", true, true)
            .unwrap();

        assert_eq!(result.failures.len(), 1);
        assert_eq!(result.failures[0].step, crate::forge::ApproveStep::Draft);
        assert_eq!(result.review.draft_comments.len(), 1);
    }

    #[test]
    fn a_project_on_a_signed_in_gitlab_is_a_home_of_merge_requests() {
        let world = world();
        world
            .core
            .merge_request_review(Path::new(PROJECT), 482)
            .unwrap();

        let homes = world.core.merge_request_homes();

        assert_eq!(
            homes,
            vec![crate::forge::MergeRequestHome {
                project_path: PROJECT.to_string(),
                project_name: "tower".to_string(),
                kind: crate::forge::ForgeKind::GitLab,
                host: "git.example.com".to_string(),
                path: "team/tower".to_string(),
            }]
        );
    }

    #[test]
    fn lays_out_the_worktree_of_a_merge_request_without_a_branch() {
        let world = world();
        let project = Path::new(PROJECT);
        world.core.merge_request_review(project, 482).unwrap();

        let folder = world.core.merge_request_worktree(project, 482).unwrap();

        assert_eq!(
            folder,
            Some(PathBuf::from(
                "/home/me/.local/share/tower/worktrees/tower-482"
            ))
        );
        assert!(
            world.git.runs().contains(
                &[
                    "worktree",
                    "add",
                    "--detach",
                    "/home/me/.local/share/tower/worktrees/tower-482",
                    "head1"
                ]
                .map(String::from)
                .to_vec()
            )
        );
    }

    #[test]
    fn brings_the_worktree_to_the_new_head() {
        let world = world();
        let project = Path::new(PROJECT);
        world.core.merge_request_review(project, 482).unwrap();
        world.files.add_file(
            "/home/me/.local/share/tower/worktrees/tower-482/.git",
            "gitdir: /work/tower/.git/worktrees/x",
        );

        world
            .core
            .update_merge_request_worktree(project, 482)
            .unwrap();

        assert!(
            world
                .git
                .runs()
                .contains(&["checkout", "--detach", "head1"].map(String::from).to_vec())
        );
    }

    #[test]
    fn fetching_all_removes_the_worktrees_of_closed_merge_requests() {
        let world = world();
        let project = Path::new(PROJECT);

        let _ = world.core.fetch_merge_requests(project, true);

        let runs = world.git.runs();
        let removed: Vec<&Vec<String>> = runs
            .iter()
            .filter(|run| run.first().map(String::as_str) == Some("worktree"))
            .filter(|run| run.get(1).map(String::as_str) != Some("list"))
            .collect();
        assert_eq!(
            removed,
            vec![
                &[
                    "worktree",
                    "remove",
                    "--force",
                    "/home/me/.local/share/tower/worktrees/tower-470"
                ]
                .map(String::from)
                .to_vec(),
                &["worktree", "prune"].map(String::from).to_vec(),
            ]
        );
    }
}
