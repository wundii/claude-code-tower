//! Comments, the draft and discussions of a review (spec 0027, K1 to K5, I1 to I5). Tower
//! writes to GitLab and GitHub only here and only on the user's click (ADR 0020).

use std::path::Path;

use super::Core;
use super::forges::{ForgeProject, Forges};
use super::merge_requests::{kept_request, key};
use crate::forge::{CommentPlace, Discussion, DraftComment, ForgeError, MergeRequest};
use crate::forge_client::{Client, Forge, Outgoing, forge_of};
use crate::merge_requests::{DraftInReview, MergeRequestReview, ReviewDiscussion, reference};
use crate::mr_comments::{LineMoves, Shown, counters, moved_place, moved_position};
use crate::mr_diff;

impl Core {
    /// Puts a comment into the draft, or changes one that is in it (K3, K4). A comment
    /// without an ID is new; one without text is taken out. Asks no server.
    ///
    /// # Errors
    ///
    /// Like `merge_request_review`.
    pub fn save_draft_comment(
        &self,
        project: &Path,
        number: u32,
        comment: DraftComment,
    ) -> Result<MergeRequestReview, ForgeError> {
        let (found, forges) = self.forge_of_project(project)?;
        forges.reviews.change(&key(project), number, |memory| {
            if comment.body.trim().is_empty() {
                memory.draft.retain(|kept| kept.id != comment.id);
                return;
            }
            if let Some(kept) = memory.draft.iter_mut().find(|kept| kept.id == comment.id) {
                *kept = comment;
                return;
            }
            memory.drafted += 1;
            memory.draft.push(DraftComment {
                id: format!("d{}", memory.drafted),
                ..comment
            });
        });
        self.review_of(project, &found, number)
    }

    /// Takes a comment out of the draft (K4).
    ///
    /// # Errors
    ///
    /// Like `merge_request_review`.
    pub fn delete_draft_comment(
        &self,
        project: &Path,
        number: u32,
        id: &str,
    ) -> Result<MergeRequestReview, ForgeError> {
        let (found, forges) = self.forge_of_project(project)?;
        forges.reviews.change(&key(project), number, |memory| {
            memory.draft.retain(|kept| kept.id != id);
        });
        self.review_of(project, &found, number)
    }

    /// Sends the comments of the draft together (K3). Those whose lines are gone stay in the
    /// draft (K5); the rest leave it once the server took them, and the head counts as
    /// reviewed (R4).
    ///
    /// # Errors
    ///
    /// Fails if the server refuses them; then the draft stays as it was (A6).
    pub fn send_draft(
        &self,
        project: &Path,
        number: u32,
    ) -> Result<MergeRequestReview, ForgeError> {
        let (found, forges) = self.forge_of_project(project)?;
        let review = self.review_of(project, &found, number)?;
        let request = kept(forges, &found, project, number)?;
        let going: Vec<&DraftInReview> = review
            .draft_comments
            .iter()
            .filter(|kept| !kept.gone)
            .collect();
        if going.is_empty() {
            return Ok(review);
        }
        let outgoing: Vec<Outgoing> = going
            .iter()
            .map(|kept| self.outgoing(project, &kept.comment))
            .collect();

        write(forges, &found, |forge, client| {
            forge.publish(client, &found.path, &request, &outgoing)
        })?;
        let sent: Vec<&str> = going.iter().map(|kept| kept.comment.id.as_str()).collect();
        forges.reviews.change(&key(project), number, |memory| {
            memory
                .draft
                .retain(|kept| !sent.contains(&kept.id.as_str()));
            // Sending a draft is reviewing: the head as it is now counts as reviewed (R4).
            memory.reviewed_head = Some(request.head.clone());
        });
        self.after_writing(project, &found, number)
    }

    /// Sends one comment at once (K3), from the draft or new. One from the draft leaves it.
    /// The place counts in the states the review shows.
    ///
    /// # Errors
    ///
    /// Fails if the server refuses it; a comment of the draft then stays in it.
    pub fn send_comment(
        &self,
        project: &Path,
        number: u32,
        comment: &DraftComment,
    ) -> Result<MergeRequestReview, ForgeError> {
        let (found, forges) = self.forge_of_project(project)?;
        let request = kept(forges, &found, project, number)?;
        let outgoing = self.outgoing(project, comment);

        write(forges, &found, |forge, client| {
            forge.comment(client, &found.path, &request, &outgoing)
        })?;
        forges.reviews.change(&key(project), number, |memory| {
            memory.draft.retain(|kept| kept.id != comment.id);
        });
        self.after_writing(project, &found, number)
    }

    /// Answers in a discussion (I2). The answer goes at once, not over the draft.
    ///
    /// # Errors
    ///
    /// Fails if the server refuses it, and with status 404 for a discussion that is not
    /// known.
    pub fn reply_to_discussion(
        &self,
        project: &Path,
        number: u32,
        discussion: &str,
        body: &str,
    ) -> Result<MergeRequestReview, ForgeError> {
        let (found, forges) = self.forge_of_project(project)?;
        let found_discussion = discussion_of(forges, &found, project, number, discussion)?;
        write(forges, &found, |forge, client| {
            forge.reply(client, &found.path, number, &found_discussion, body)
        })?;
        self.after_writing(project, &found, number)
    }

    /// Marks a discussion as done or opens it again (I2).
    ///
    /// # Errors
    ///
    /// Like `reply_to_discussion`.
    pub fn resolve_discussion(
        &self,
        project: &Path,
        number: u32,
        discussion: &str,
        resolved: bool,
    ) -> Result<MergeRequestReview, ForgeError> {
        let (found, forges) = self.forge_of_project(project)?;
        let found_discussion = discussion_of(forges, &found, project, number, discussion)?;
        write(forges, &found, |forge, client| {
            forge.resolve(client, &found.path, number, &found_discussion, resolved)
        })?;
        self.after_writing(project, &found, number)
    }

    pub(super) fn forge_of_project(
        &self,
        project: &Path,
    ) -> Result<(ForgeProject, &Forges), ForgeError> {
        let found = self.known_forge_project(project)?;
        let forges = self.forges(&found.instance.host)?;
        Ok((found, forges))
    }

    /// A comment as it goes to the server, with what a diff counts at its lines.
    pub(super) fn outgoing(&self, project: &Path, comment: &DraftComment) -> Outgoing {
        let counters = comment.place.as_ref().and_then(|place| {
            let start = place.start?;
            let diff = mr_diff::file_diff(
                self.git.as_ref(),
                project,
                (&place.base, &place.head),
                (&place.path, Some(&place.old_path)),
                false,
            )?;
            Some((
                counters(&diff.diff, start)?,
                counters(&diff.diff, place.line)?,
            ))
        });
        Outgoing {
            body: comment.body.clone(),
            place: comment.place.clone(),
            counters,
        }
    }

    /// The review after something was written: fetched anew, so it shows what the server
    /// made of it. Without network it shows what was kept.
    pub(super) fn after_writing(
        &self,
        project: &Path,
        found: &ForgeProject,
        number: u32,
    ) -> Result<MergeRequestReview, ForgeError> {
        let forges = self.forges(&found.instance.host)?;
        if let Ok(request) = super::merge_requests::fetch_one(forges, found, number) {
            forges.store.keep_request(&key(project), request);
        }
        self.review_of(project, found, number)
    }
}

pub(super) fn kept(
    forges: &Forges,
    found: &ForgeProject,
    project: &Path,
    number: u32,
) -> Result<MergeRequest, ForgeError> {
    kept_request(forges, &key(project), number).ok_or_else(|| ForgeError::Server {
        host: found.instance.host.clone(),
        status: 404,
        details: reference(found.instance.kind, number),
    })
}

fn discussion_of(
    forges: &Forges,
    found: &ForgeProject,
    project: &Path,
    number: u32,
    id: &str,
) -> Result<Discussion, ForgeError> {
    kept(forges, found, project, number)?
        .discussions
        .into_iter()
        .find(|discussion| discussion.id == id)
        .ok_or_else(|| ForgeError::Server {
            host: found.instance.host.clone(),
            status: 404,
            details: id.to_string(),
        })
}

/// Runs what writes, with the token of the instance. It is repeated only once with a new
/// token after the server refused the old one, so nothing arrives twice (ADR 0020).
pub(super) fn write<T>(
    forges: &Forges,
    found: &ForgeProject,
    work: impl Fn(&dyn Forge, &Client) -> Result<T, ForgeError>,
) -> Result<T, ForgeError> {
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
        work(forge_of(found.instance.kind), &client)
    })
}

/// The discussions at the lines they have in the states shown (I1, I4). Without the
/// commits on this machine they stand where the server says.
pub(super) fn placed_discussions(
    moves: &LineMoves,
    discussions: &[Discussion],
    shown: Option<Shown>,
) -> Vec<ReviewDiscussion> {
    discussions
        .iter()
        .map(|discussion| {
            let Some(position) = &discussion.position else {
                return ReviewDiscussion {
                    discussion: discussion.clone(),
                    line: None,
                    start: None,
                    outdated: false,
                };
            };
            let placed = match shown {
                Some(shown) => moved_position(moves, position, shown),
                None => Some((
                    crate::forge::LineRef {
                        old_line: position.old_line,
                        new_line: position.new_line,
                    },
                    position.start,
                )),
            };
            ReviewDiscussion {
                discussion: discussion.clone(),
                line: placed.map(|(line, _)| line),
                start: placed.and_then(|(_, start)| start),
                outdated: placed.is_none(),
            }
        })
        .collect()
}

/// The comments of the draft at the lines they have now (K5).
pub(super) fn placed_draft(
    moves: &LineMoves,
    draft: &[DraftComment],
    shown: Option<Shown>,
) -> Vec<DraftInReview> {
    draft
        .iter()
        .map(|comment| {
            let placed: Option<Option<CommentPlace>> = match (&comment.place, shown) {
                (Some(place), Some(shown)) => moved_place(moves, place, shown).map(Some),
                (place, _) => Some(place.clone()),
            };
            match placed {
                Some(place) => DraftInReview {
                    comment: DraftComment {
                        place,
                        ..comment.clone()
                    },
                    gone: false,
                },
                None => DraftInReview {
                    comment: comment.clone(),
                    gone: true,
                },
            }
        })
        .collect()
}
