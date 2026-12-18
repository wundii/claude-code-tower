//! Reviewers and approve of a merge request (spec 0027, A1 to A6). Tower writes them only on
//! the user's click (ADR 0020); an approve always comes from a dialog.

use std::path::Path;

use super::Core;
use super::merge_request_comments::{kept, write};
use super::merge_requests::key;
use crate::forge::{ForgeError, ForgeUser};
use crate::forge_client::{Approval, Client, forge_of};
use crate::merge_requests::{ApproveResult, MergeRequestReview};

impl Core {
    /// The members of the project whose name holds `search`, to pick reviewers (A1).
    ///
    /// # Errors
    ///
    /// Like `merge_requests`, and if the server refuses it.
    pub fn merge_request_members(
        &self,
        project: &Path,
        search: &str,
    ) -> Result<Vec<ForgeUser>, ForgeError> {
        let (found, forges) = self.forge_of_project(project)?;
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
            forge_of(found.instance.kind).members(&client, &found.path, search)
        })
    }

    /// Makes these users, by user name, the reviewers of the merge request (A1, A2).
    ///
    /// # Errors
    ///
    /// Fails if the server refuses it.
    pub fn set_merge_request_reviewers(
        &self,
        project: &Path,
        number: u32,
        reviewers: &[String],
    ) -> Result<MergeRequestReview, ForgeError> {
        let (found, forges) = self.forge_of_project(project)?;
        let request = kept(forges, &found, project, number)?;
        write(forges, &found, |forge, client| {
            forge.set_reviewers(client, &found.path, &request, reviewers)
        })?;
        self.after_writing(project, &found, number)
    }

    /// Approves (A3, A4): first the draft if `with_draft`, then the comment, marked as done
    /// if `resolve`, then the approve. A part that fails is told; the others stay done and
    /// the draft stays if it did not go (A6). An approve that went counts as review (R4).
    ///
    /// # Errors
    ///
    /// Fails before anything is written: if the merge request is not known or Tower is not
    /// signed in.
    pub fn approve_merge_request(
        &self,
        project: &Path,
        number: u32,
        comment: &str,
        resolve: bool,
        with_draft: bool,
    ) -> Result<ApproveResult, ForgeError> {
        let (found, forges) = self.forge_of_project(project)?;
        let review = self.review_of(project, &found, number)?;
        let request = kept(forges, &found, project, number)?;
        let going: Vec<&str> = if with_draft {
            review
                .draft_comments
                .iter()
                .filter(|kept| !kept.gone)
                .map(|kept| kept.comment.id.as_str())
                .collect()
        } else {
            Vec::new()
        };
        let approval = Approval {
            comment: comment.to_string(),
            resolve,
            draft: review
                .draft_comments
                .iter()
                .filter(|kept| going.contains(&kept.comment.id.as_str()))
                .map(|kept| self.outgoing(project, &kept.comment))
                .collect(),
        };

        let done = write(forges, &found, |forge, client| {
            Ok(forge.approve(client, &found.path, &request, &approval))
        })?;
        let approved = !done
            .failures
            .iter()
            .any(|failure| failure.step == crate::forge::ApproveStep::Approve);
        forges.reviews.change(&key(project), number, |memory| {
            if done.draft_sent {
                memory
                    .draft
                    .retain(|kept| !going.contains(&kept.id.as_str()));
            }
            if approved {
                memory.reviewed_head = Some(request.head.clone());
            }
        });
        Ok(ApproveResult {
            review: self.after_writing(project, &found, number)?,
            failures: done.failures,
        })
    }

    /// Takes the user's approve back (A5).
    ///
    /// # Errors
    ///
    /// Fails if the server refuses it.
    pub fn unapprove_merge_request(
        &self,
        project: &Path,
        number: u32,
    ) -> Result<MergeRequestReview, ForgeError> {
        let (found, forges) = self.forge_of_project(project)?;
        let request = kept(forges, &found, project, number)?;
        let me = forges.logins.me(&found.instance.host).unwrap_or_default();
        write(forges, &found, |forge, client| {
            forge.unapprove(client, &found.path, &request, &me)
        })?;
        self.after_writing(project, &found, number)
    }
}
