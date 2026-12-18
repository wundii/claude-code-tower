//! What the core does with GitLab and GitHub: finds out where a project lives and signs in
//! there (spec 0027, Z1 to Z6).

use std::collections::HashSet;
use std::path::Path;
use std::sync::{Arc, Mutex};

use super::Core;
use crate::forge::{ForgeError, ForgeInstance, ForgeLogin, MergeRequestHome};
use crate::forge_auth::{ForgeLogins, ForgeOutside};
use crate::forge_http::Http;
use crate::forge_remote::{RemoteAddress, parse_remote};
use crate::merge_requests::MergeRequestStore;
use crate::mr_review_state::ReviewStateStore;

/// Tower's file with the instances of GitLab and GitHub it knows. Never with a token.
const FORGES_FILE: &str = "forges.json";
/// The remote that counts if there is one by this name (Z1).
const PREFERRED_REMOTE: &str = "origin";
/// Tower's file with the merge requests fetched last, the filters of the lists and where
/// Jira is.
const MERGE_REQUESTS_FILE: &str = "merge-requests.json";
/// Tower's file with the user's own reviews: what was seen, which head was reviewed.
const REVIEWS_FILE: &str = "merge-request-reviews.json";

/// Everything of GitLab and GitHub the core holds.
pub(crate) struct Forges {
    pub(crate) logins: ForgeLogins,
    pub(crate) http: Arc<dyn Http>,
    pub(crate) store: MergeRequestStore,
    pub(crate) reviews: ReviewStateStore,
    /// The projects whose merge requests were fetched since Tower started (N1).
    pub(crate) fetched: Mutex<HashSet<String>>,
    /// The projects whose last fetch found no network (M3).
    pub(crate) offline: Mutex<HashSet<String>>,
}

/// A project on GitLab or GitHub.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct ForgeProject {
    pub(crate) instance: ForgeInstance,
    /// The path of the project on the instance, like `team/tower`.
    pub(crate) path: String,
    /// The name of the Git remote that points there.
    pub(crate) remote: String,
}

impl Core {
    /// Lets the core talk to GitLab and GitHub.
    #[must_use]
    pub fn with_forges(mut self, outside: ForgeOutside) -> Self {
        let logins = ForgeLogins::load(
            self.file_system.clone(),
            self.data_folder.join(FORGES_FILE),
            outside.http.clone(),
            outside.secrets,
            outside.tools,
        );
        self.forges = Some(Forges {
            logins,
            http: outside.http,
            store: MergeRequestStore::load(
                self.file_system.clone(),
                self.data_folder.join(MERGE_REQUESTS_FILE),
            ),
            reviews: ReviewStateStore::load(
                self.file_system.clone(),
                self.data_folder.join(REVIEWS_FILE),
            ),
            fetched: Mutex::default(),
            offline: Mutex::default(),
        });
        self
    }

    /// The GitLab or GitHub the project lives on, `None` if it lives elsewhere or is no
    /// repository (Z1). May ask the host, so it takes a moment the first time.
    ///
    /// # Errors
    ///
    /// Fails if the host has to be asked and does not answer.
    pub fn project_forge(&self, project: &Path) -> Result<Option<ForgeInstance>, ForgeError> {
        Ok(self.forge_project(project)?.map(|found| found.instance))
    }

    /// The project on GitLab or GitHub that the folder's remote points to.
    pub(crate) fn forge_project(&self, project: &Path) -> Result<Option<ForgeProject>, ForgeError> {
        let Some(forges) = &self.forges else {
            return Ok(None);
        };
        let Some((remote, address)) = self.remote_of(project) else {
            return Ok(None);
        };
        let Some(instance) = forges.logins.instance_of(&address)? else {
            return Ok(None);
        };
        Ok(Some(ForgeProject {
            instance,
            path: address.path,
            remote,
        }))
    }

    /// Every GitLab and GitHub of the projects, with whom Tower is signed in as there (Z6).
    /// Hosts that do not answer right now are left out.
    pub fn forge_logins(&self) -> Vec<ForgeLogin> {
        let Some(forges) = &self.forges else {
            return Vec::new();
        };
        for project in self.projects() {
            // An instance that cannot be reached now is found the next time.
            self.project_forge(Path::new(&project.path)).ok();
        }
        forges.logins.logins()
    }

    /// The projects whose merge requests can be reviewed in Tower: they live on a GitLab or
    /// GitHub where Tower is signed in. A link to one of their merge requests gets a way into
    /// the review. Hosts that do not answer right now are left out.
    pub fn merge_request_homes(&self) -> Vec<MergeRequestHome> {
        let Some(forges) = &self.forges else {
            return Vec::new();
        };
        self.projects()
            .into_iter()
            .filter_map(|project| {
                let found = self.forge_project(Path::new(&project.path)).ok()??;
                forges.logins.me(&found.instance.host)?;
                Some(MergeRequestHome {
                    project_path: project.path,
                    project_name: project.name,
                    kind: found.instance.kind,
                    host: found.instance.host,
                    path: found.path,
                })
            })
            .collect()
    }

    /// Signs in at the instance anew without the user doing anything (Z2, Z4).
    ///
    /// # Errors
    ///
    /// Fails with `NeedsToken` if the user has to paste a token, and if the server does not
    /// answer.
    pub fn forge_sign_in(&self, host: &str) -> Result<ForgeLogin, ForgeError> {
        self.forges(host)?.logins.sign_in(host)
    }

    /// Signs in with a token the user pasted (Z3).
    ///
    /// # Errors
    ///
    /// Fails with `Rejected` if the server does not take it, and if it does not answer.
    pub fn forge_sign_in_with_token(
        &self,
        host: &str,
        token: &str,
    ) -> Result<ForgeLogin, ForgeError> {
        self.forges(host)?.logins.sign_in_with_token(host, token)
    }

    /// Forgets the token of the instance.
    ///
    /// # Errors
    ///
    /// Fails if the instance is unknown or the change cannot be stored.
    pub fn forge_sign_out(&self, host: &str) -> Result<ForgeLogin, ForgeError> {
        self.forges(host)?.logins.sign_out(host)
    }

    /// Opens the page of the instance where a token is made, with name and rights filled in
    /// (Z3).
    ///
    /// # Errors
    ///
    /// Fails if the instance is unknown or the browser cannot be started.
    pub fn open_forge_token_page(&self, host: &str) -> Result<(), ForgeError> {
        let page = self.forges(host)?.logins.token_page(host)?;
        self.links.open(&page).map_err(|error| ForgeError::Offline {
            host: host.to_string(),
            details: error.to_string(),
        })
    }

    pub(crate) fn forges(&self, host: &str) -> Result<&Forges, ForgeError> {
        self.forges.as_ref().ok_or_else(|| ForgeError::Unknown {
            host: host.to_string(),
        })
    }

    /// The remote `origin` of the project's repository, otherwise the first one (Z1).
    fn remote_of(&self, project: &Path) -> Option<(String, RemoteAddress)> {
        let names = self.git.run(project, &["remote"]).ok()?;
        if !names.succeeded {
            return None;
        }
        let names: Vec<&str> = names.stdout.lines().map(str::trim).collect();
        let name = names
            .iter()
            .find(|name| **name == PREFERRED_REMOTE)
            .or_else(|| names.first())?;

        let url = self.git.run(project, &["remote", "get-url", name]).ok()?;
        if !url.succeeded {
            return None;
        }
        Some(((*name).to_string(), parse_remote(&url.stdout)?))
    }
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;
    use std::sync::Arc;

    use super::*;
    use crate::environment::Environment;
    use crate::file_system::MemoryFileSystem;
    use crate::forge::ForgeKind;
    use crate::forge_http::ScriptedHttp;
    use crate::forge_secrets::MemorySecrets;
    use crate::forge_tools::ScriptedTools;
    use crate::git_stash::FakeGit;

    const PROJECT: &str = "/work/tower";

    struct Home;

    impl Environment for Home {
        fn variable(&self, name: &str) -> Option<String> {
            (name == "HOME").then(|| "/home/me".to_string())
        }
    }

    fn core(git: FakeGit) -> Core {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_folder(PROJECT);
        let mut outside = crate::core::tests::outside(&files);
        outside.git = Arc::new(git);
        let core = Core::start(&Home, outside, "0.0.0").unwrap();
        core.add_project(&PathBuf::from(PROJECT)).unwrap();

        core.with_forges(ForgeOutside {
            http: Arc::new(ScriptedHttp::default()),
            secrets: Arc::new(MemorySecrets::default()),
            tools: Arc::new(ScriptedTools::default()),
        })
    }

    fn git_with(remotes: &str, url_of: &[(&str, &str)]) -> FakeGit {
        let mut git = FakeGit::new();
        git.answer(&["remote"], remotes);
        for (name, url) in url_of {
            git.answer(&["remote", "get-url", name], url);
        }
        git
    }

    #[test]
    fn without_a_sign_in_no_project_is_a_home_of_merge_requests() {
        let core = core(git_with(
            "origin\n",
            &[("origin", "git@gitlab.com:team/tower.git\n")],
        ));

        assert_eq!(core.merge_request_homes(), Vec::new());
    }

    #[test]
    fn origin_counts_before_other_remotes() {
        let git = git_with(
            "fork\norigin\n",
            &[
                ("fork", "git@github.com:other/tower.git\n"),
                ("origin", "https://gitlab.com/team/tower.git\n"),
            ],
        );

        let found = core(git).project_forge(Path::new(PROJECT));

        assert_eq!(
            found,
            Ok(Some(ForgeInstance {
                kind: ForgeKind::GitLab,
                host: "gitlab.com".to_string(),
            }))
        );
    }

    #[test]
    fn without_origin_the_first_remote_counts() {
        let git = git_with("upstream\n", &[("upstream", "git@github.com:me/tower.git")]);

        let found = core(git).project_forge(Path::new(PROJECT));

        assert_eq!(found.unwrap().unwrap().kind, ForgeKind::GitHub);
    }

    #[test]
    fn a_folder_without_remote_lives_nowhere() {
        let found = core(git_with("", &[])).project_forge(Path::new(PROJECT));

        assert_eq!(found, Ok(None));
    }

    #[test]
    fn the_logins_hold_the_instances_of_all_projects() {
        let git = git_with("origin\n", &[("origin", "git@github.com:me/tower.git")]);

        let logins = core(git).forge_logins();

        assert_eq!(logins.len(), 1);
        assert_eq!(logins[0].instance.host, "github.com");
        assert_eq!(logins[0].signed_in, None);
    }

    #[test]
    fn without_forges_nothing_is_known() {
        let files = Arc::new(MemoryFileSystem::new());
        let core = Core::start(&Home, crate::core::tests::outside(&files), "0.0.0").unwrap();

        assert_eq!(core.forge_logins(), Vec::new());
        assert!(matches!(
            core.forge_sign_in("github.com"),
            Err(ForgeError::Unknown { .. })
        ));
    }
}
