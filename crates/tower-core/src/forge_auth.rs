//! Signs Tower in at GitLab and GitHub and keeps the tokens (spec 0027, Z1 to Z6, ADR 0019).
//!
//! Tower knows an instance once a project lives there. Its token comes, by preference, without
//! the user doing anything: over ssh for GitLab, from `gh` for GitHub. Only if that fails does
//! the user paste one. Tokens stand in the keyring; Tower's own file only says how and as whom
//! Tower is signed in.

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::file_system::FileSystem;
use crate::forge::{ForgeError, ForgeInstance, ForgeKind, ForgeLogin, LoginWay, SignedIn};
use crate::forge_http::{Http, HttpReply};
use crate::forge_remote::RemoteAddress;
use crate::forge_secrets::Secrets;
use crate::forge_tools::Tools;

/// The one GitHub that is not run by a company of its own. GitHub Enterprise is not known.
const GITHUB_HOST: &str = "github.com";
const GITHUB_API: &str = "https://api.github.com";
/// GitLab's own instance, known without asking.
const GITLAB_HOST: &str = "gitlab.com";
/// What a GitLab answers, also without a token (Z1).
const GITLAB_VERSION: &str = "/api/v4/version";
const GITLAB_USER: &str = "/api/v4/user";
/// The rights of a GitLab token (ADR 0019): `api` to comment and approve, `read_user` to know
/// who one is.
const GITLAB_SCOPES: &str = "api,read_user";
/// How many days a GitLab token made over ssh lasts.
const GITLAB_DAYS: &str = "365";
/// What gitlab-shell puts before the new token.
const TOKEN_LINE: &str = "Token:";
/// How long ssh and gh may take.
const TOOL_LIMIT: Duration = Duration::from_secs(30);
/// How long ssh may try to connect.
const SSH_CONNECT_SECONDS: &str = "ConnectTimeout=10";
/// The name of this machine if it cannot be found out.
const UNNAMED_MACHINE: &str = "computer";
/// How many characters of a server's answer are kept for the details (M1).
const DETAILS_LIMIT: usize = 2_000;

/// What signing in at GitLab and GitHub reaches for outside of Tower.
pub struct ForgeOutside {
    pub http: Arc<dyn Http>,
    pub secrets: Arc<dyn Secrets>,
    pub tools: Arc<dyn Tools>,
}

/// The instances Tower knows, with its tokens.
pub struct ForgeLogins {
    http: Arc<dyn Http>,
    secrets: Arc<dyn Secrets>,
    tools: Arc<dyn Tools>,
    file_system: Arc<dyn FileSystem>,
    file: PathBuf,
    records: Mutex<Vec<Record>>,
    /// The tokens in use, by host. Those of `gh` and those the keyring did not take live only
    /// here.
    tokens: Mutex<HashMap<String, String>>,
    /// Hosts that turned out to be no GitLab, asked again after a restart.
    no_forge: Mutex<HashSet<String>>,
}

/// What Tower's file keeps of an instance. Never the token.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Record {
    host: String,
    kind: ForgeKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    web_port: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    ssh_user: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    ssh_port: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    login: Option<LoginRecord>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LoginRecord {
    user: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    name: Option<String>,
    way: LoginWay,
    kept: bool,
}

/// Who a token belongs to.
struct Identity {
    user: String,
    name: Option<String>,
}

impl Record {
    fn instance(&self) -> ForgeInstance {
        ForgeInstance {
            kind: self.kind,
            host: self.host.clone(),
        }
    }

    fn login(&self) -> ForgeLogin {
        ForgeLogin {
            instance: self.instance(),
            signed_in: self.login.as_ref().map(|login| SignedIn {
                user: login.user.clone(),
                name: login.name.clone(),
                way: login.way,
                kept: login.kept,
            }),
        }
    }

    fn web(&self) -> String {
        web_address(&self.host, self.web_port)
    }

    fn key(&self) -> String {
        format!("{}:{}", self.kind.key_name(), self.host)
    }

    /// Where a token is made by hand (Z3), with name and rights filled in.
    fn token_page(&self) -> String {
        match self.kind {
            ForgeKind::GitLab => format!(
                "{}/-/user_settings/personal_access_tokens?name=Tower&scopes={GITLAB_SCOPES}",
                self.web()
            ),
            ForgeKind::GitHub => format!(
                "{}/settings/tokens/new?description=Tower&scopes=repo,read:org",
                self.web()
            ),
        }
    }
}

fn web_address(host: &str, port: Option<u16>) -> String {
    match port {
        Some(port) => format!("https://{host}:{port}"),
        None => format!("https://{host}"),
    }
}

fn shortened(text: &str) -> String {
    text.chars().take(DETAILS_LIMIT).collect()
}

impl ForgeLogins {
    /// The instances from Tower's file. A file that is missing or broken means none.
    pub fn load(
        file_system: Arc<dyn FileSystem>,
        file: PathBuf,
        http: Arc<dyn Http>,
        secrets: Arc<dyn Secrets>,
        tools: Arc<dyn Tools>,
    ) -> Self {
        let mut records: Vec<Record> = file_system
            .read_text(&file)
            .ok()
            .flatten()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();

        // A token that was only in memory is gone after a restart, except one of `gh`.
        for record in &mut records {
            if record
                .login
                .as_ref()
                .is_some_and(|login| !login.kept && login.way != LoginWay::Gh)
            {
                record.login = None;
            }
        }

        Self {
            http,
            secrets,
            tools,
            file_system,
            file,
            records: Mutex::new(records),
            tokens: Mutex::default(),
            no_forge: Mutex::default(),
        }
    }

    /// Every instance Tower knows, in the order it got to know them.
    pub fn logins(&self) -> Vec<ForgeLogin> {
        self.lock_records().iter().map(Record::login).collect()
    }

    /// The GitLab or GitHub the remote points to, or `None` if it is neither (Z1). A new
    /// instance is remembered, signed out.
    ///
    /// # Errors
    ///
    /// Fails if the host has to be asked and does not answer, or if the instance cannot be
    /// stored.
    pub fn instance_of(&self, remote: &RemoteAddress) -> Result<Option<ForgeInstance>, ForgeError> {
        if let Some(known) = self.record(&remote.host) {
            self.complete_ssh(remote)?;
            return Ok(Some(known.instance()));
        }
        if self
            .no_forge
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .contains(&remote.host)
        {
            return Ok(None);
        }

        let Some(kind) = self.kind_of(remote)? else {
            self.no_forge
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .insert(remote.host.clone());
            return Ok(None);
        };

        let record = Record {
            host: remote.host.clone(),
            kind,
            web_port: remote.web_port,
            ssh_user: remote.ssh.as_ref().map(|ssh| ssh.user.clone()),
            ssh_port: remote.ssh.as_ref().and_then(|ssh| ssh.port),
            login: None,
        };
        let instance = record.instance();
        self.change(|records| records.push(record))?;

        Ok(Some(instance))
    }

    /// The token for the instance. If Tower has none yet, or lost it, it signs in by itself
    /// (Z2, Z4, Z5).
    ///
    /// # Errors
    ///
    /// Fails with `NeedsToken` if Tower cannot sign in by itself, and as signing in does.
    pub fn token(&self, host: &str) -> Result<String, ForgeError> {
        if let Some(token) = self.cached_token(host) {
            return Ok(token);
        }
        let record = self.known(host)?;

        let found = match record.login.as_ref().map(|login| login.way) {
            None => None,
            Some(LoginWay::Gh) => self.gh_token(&record),
            Some(LoginWay::Ssh | LoginWay::Manual) => {
                self.secrets.read(&record.key()).ok().flatten()
            }
        };
        if let Some(token) = found {
            self.cache_token(host, &token);
            return Ok(token);
        }

        self.sign_in(host)?;
        self.cached_token(host)
            .ok_or_else(|| ForgeError::NeedsToken {
                host: host.to_string(),
                page: record.token_page(),
            })
    }

    /// The server did not take the token: it is forgotten, and the next `token` signs in anew
    /// (Z5).
    pub fn token_rejected(&self, host: &str) {
        self.forget_token(host);
    }

    /// Signs in anew without the user doing anything: over ssh for GitLab, with `gh` for
    /// GitHub (Z2, Z4). An earlier token is forgotten first.
    ///
    /// # Errors
    ///
    /// Fails with `NeedsToken` if that does not work, with `Offline` if the server does not
    /// answer, and if the login cannot be stored.
    pub fn sign_in(&self, host: &str) -> Result<ForgeLogin, ForgeError> {
        let record = self.known(host)?;
        self.forget_token(host);

        let (token, way) = match record.kind {
            ForgeKind::GitLab => (self.ssh_token(&record), LoginWay::Ssh),
            ForgeKind::GitHub => (self.gh_token(&record), LoginWay::Gh),
        };
        let needs_token = || ForgeError::NeedsToken {
            host: host.to_string(),
            page: record.token_page(),
        };
        let token = token.ok_or_else(needs_token)?;

        match self.identity(&record, &token) {
            Ok(identity) => self.keep(&record, &token, way, identity),
            Err(ForgeError::Rejected { .. }) => Err(needs_token()),
            Err(error) => Err(error),
        }
    }

    /// Signs in with a token the user pasted (Z3).
    ///
    /// # Errors
    ///
    /// Fails with `Rejected` if the server does not take it, with `Offline` if it does not
    /// answer, and if the login cannot be stored.
    pub fn sign_in_with_token(&self, host: &str, token: &str) -> Result<ForgeLogin, ForgeError> {
        let record = self.known(host)?;
        let token = token.trim();
        if token.is_empty() {
            return Err(ForgeError::Rejected {
                host: host.to_string(),
            });
        }

        let identity = self.identity(&record, token)?;
        self.forget_token(host);
        self.keep(&record, token, LoginWay::Manual, identity)
    }

    /// Takes the token out of Tower and the keyring. On the server it stays valid (ADR 0019).
    ///
    /// # Errors
    ///
    /// Fails if the instance is unknown or the change cannot be stored.
    pub fn sign_out(&self, host: &str) -> Result<ForgeLogin, ForgeError> {
        self.known(host)?;
        self.forget_token(host);
        self.change(|records| {
            if let Some(record) = records.iter_mut().find(|record| record.host == host) {
                record.login = None;
            }
        })?;
        self.known(host).map(|record| record.login())
    }

    /// The user name Tower is signed in as on the instance.
    pub fn me(&self, host: &str) -> Option<String> {
        self.record(host)?.login.map(|login| login.user)
    }

    /// `https://host`, with the port of the web server if it has one.
    ///
    /// # Errors
    ///
    /// Fails if the instance is unknown.
    pub fn web(&self, host: &str) -> Result<String, ForgeError> {
        self.known(host).map(|record| record.web())
    }

    /// Runs `work` with the token of the instance. If the server refuses the token, Tower
    /// gets a new one once and tries again (Z5).
    ///
    /// # Errors
    ///
    /// Fails if there is no token, and as `work` does.
    pub fn with_token<T>(
        &self,
        host: &str,
        work: impl Fn(&str) -> Result<T, ForgeError>,
    ) -> Result<T, ForgeError> {
        let token = self.token(host)?;
        match work(&token) {
            Err(ForgeError::Rejected { .. }) => {
                self.token_rejected(host);
                let token = self.token(host)?;
                work(&token)
            }
            done => done,
        }
    }

    /// The page of the instance where a token is made by hand (Z3).
    ///
    /// # Errors
    ///
    /// Fails if the instance is unknown.
    pub fn token_page(&self, host: &str) -> Result<String, ForgeError> {
        self.known(host).map(|record| record.token_page())
    }

    /// Whether the host is a GitLab or GitHub, asking the host itself if need be (Z1).
    fn kind_of(&self, remote: &RemoteAddress) -> Result<Option<ForgeKind>, ForgeError> {
        if remote.host == GITHUB_HOST {
            return Ok(Some(ForgeKind::GitHub));
        }
        if remote.host == GITLAB_HOST {
            return Ok(Some(ForgeKind::GitLab));
        }

        let address = format!(
            "{}{GITLAB_VERSION}",
            web_address(&remote.host, remote.web_port)
        );
        let reply = self
            .http
            .get(&address, &[])
            .map_err(|details| ForgeError::Offline {
                host: remote.host.clone(),
                details,
            })?;

        Ok(answers_like_gitlab(&reply).then_some(ForgeKind::GitLab))
    }

    /// A GitLab gets to know the ssh access only through a project that uses it.
    fn complete_ssh(&self, remote: &RemoteAddress) -> Result<(), ForgeError> {
        let Some(ssh) = &remote.ssh else {
            return Ok(());
        };
        let missing = self
            .record(&remote.host)
            .is_some_and(|record| record.ssh_user.is_none());
        if !missing {
            return Ok(());
        }

        self.change(|records| {
            if let Some(record) = records.iter_mut().find(|record| record.host == remote.host) {
                record.ssh_user = Some(ssh.user.clone());
                record.ssh_port = ssh.port;
            }
        })
    }

    /// Makes a token over ssh: `ssh git@host personal_access_token …` (Z2).
    fn ssh_token(&self, record: &Record) -> Option<String> {
        let user = record.ssh_user.as_deref()?;
        let mut arguments = vec![
            "-o".to_string(),
            "BatchMode=yes".to_string(),
            "-o".to_string(),
            SSH_CONNECT_SECONDS.to_string(),
        ];
        if let Some(port) = record.ssh_port {
            arguments.push("-p".to_string());
            arguments.push(port.to_string());
        }
        arguments.extend([
            format!("{user}@{}", record.host),
            "personal_access_token".to_string(),
            format!("tower-{}", self.machine_name()),
            GITLAB_SCOPES.to_string(),
            GITLAB_DAYS.to_string(),
        ]);

        let ran = self.tools.run("ssh", &arguments, TOOL_LIMIT).ok()?;
        if !ran.succeeded {
            return None;
        }
        ran.stdout.lines().find_map(|line| {
            let token = line.trim().strip_prefix(TOKEN_LINE)?.trim();
            (!token.is_empty()).then(|| token.to_string())
        })
    }

    /// The token `gh` is signed in with (Z4).
    fn gh_token(&self, record: &Record) -> Option<String> {
        let arguments = [
            "auth".to_string(),
            "token".to_string(),
            "--hostname".to_string(),
            record.host.clone(),
        ];
        let ran = self.tools.run("gh", &arguments, TOOL_LIMIT).ok()?;
        let token = ran.stdout.trim();
        (ran.succeeded && !token.is_empty()).then(|| token.to_string())
    }

    fn machine_name(&self) -> String {
        self.tools
            .run("uname", &["-n".to_string()], TOOL_LIMIT)
            .ok()
            .filter(|ran| ran.succeeded)
            .map(|ran| ran.stdout.trim().to_string())
            .filter(|name| !name.is_empty())
            .unwrap_or_else(|| UNNAMED_MACHINE.to_string())
    }

    /// Who the token belongs to. Asking also proves that the server takes it.
    fn identity(&self, record: &Record, token: &str) -> Result<Identity, ForgeError> {
        let bearer = format!("Bearer {token}");
        let (address, headers): (String, Vec<(&str, &str)>) = match record.kind {
            ForgeKind::GitLab => (
                format!("{}{GITLAB_USER}", record.web()),
                vec![("PRIVATE-TOKEN", token)],
            ),
            ForgeKind::GitHub => (
                format!("{GITHUB_API}/user"),
                vec![
                    ("Authorization", bearer.as_str()),
                    ("Accept", "application/vnd.github+json"),
                ],
            ),
        };

        let reply = self
            .http
            .get(&address, &headers)
            .map_err(|details| ForgeError::Offline {
                host: record.host.clone(),
                details,
            })?;
        if reply.status == 401 {
            return Err(ForgeError::Rejected {
                host: record.host.clone(),
            });
        }
        let unexpected = || ForgeError::Server {
            host: record.host.clone(),
            status: reply.status,
            details: shortened(&reply.body),
        };
        if !reply.succeeded() {
            return Err(unexpected());
        }

        let user: serde_json::Value =
            serde_json::from_str(&reply.body).map_err(|_| unexpected())?;
        let name_field = match record.kind {
            ForgeKind::GitLab => "username",
            ForgeKind::GitHub => "login",
        };
        let name = user["name"]
            .as_str()
            .filter(|name| !name.trim().is_empty())
            .map(ToString::to_string);

        Ok(Identity {
            user: user[name_field]
                .as_str()
                .ok_or_else(unexpected)?
                .to_string(),
            name,
        })
    }

    /// Keeps the token and writes down how and as whom Tower is signed in.
    fn keep(
        &self,
        record: &Record,
        token: &str,
        way: LoginWay,
        identity: Identity,
    ) -> Result<ForgeLogin, ForgeError> {
        // A token of `gh` stays with `gh`, so that signing out there counts for Tower too.
        let kept = match way {
            LoginWay::Gh => true,
            LoginWay::Ssh | LoginWay::Manual => self.secrets.write(&record.key(), token).is_ok(),
        };
        self.cache_token(&record.host, token);

        let login = LoginRecord {
            user: identity.user,
            name: identity.name,
            way,
            kept,
        };
        self.change(|records| {
            if let Some(known) = records.iter_mut().find(|known| known.host == record.host) {
                known.login = Some(login);
            }
        })?;
        self.known(&record.host).map(|record| record.login())
    }

    fn forget_token(&self, host: &str) {
        self.tokens
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(host);
        if let Some(record) = self.record(host) {
            // A keyring that cannot be reached holds nothing of Tower's to take away.
            self.secrets.delete(&record.key()).ok();
        }
    }

    fn cached_token(&self, host: &str) -> Option<String> {
        self.tokens
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(host)
            .cloned()
    }

    fn cache_token(&self, host: &str, token: &str) {
        self.tokens
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(host.to_string(), token.to_string());
    }

    fn record(&self, host: &str) -> Option<Record> {
        self.lock_records()
            .iter()
            .find(|record| record.host == host)
            .cloned()
    }

    fn known(&self, host: &str) -> Result<Record, ForgeError> {
        self.record(host).ok_or_else(|| ForgeError::Unknown {
            host: host.to_string(),
        })
    }

    /// Changes the records and writes them to the file. If the file cannot be written, the
    /// change is taken back.
    fn change(&self, edit: impl FnOnce(&mut Vec<Record>)) -> Result<(), ForgeError> {
        let mut records = self.lock_records();
        let mut changed = records.clone();
        edit(&mut changed);

        let text = serde_json::to_string_pretty(&changed).map_err(|error| ForgeError::Storage {
            reason: error.to_string(),
        })?;
        self.file_system
            .write_text(&self.file, &text)
            .map_err(|error| ForgeError::Storage {
                reason: format!("{}: {error}", self.file.display()),
            })?;

        *records = changed;
        Ok(())
    }

    fn lock_records(&self) -> std::sync::MutexGuard<'_, Vec<Record>> {
        self.records.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// GitLab answers its version with the version, or without a token with a short refusal in
/// JSON.
fn answers_like_gitlab(reply: &HttpReply) -> bool {
    let Ok(body) = serde_json::from_str::<serde_json::Value>(&reply.body) else {
        return false;
    };
    match reply.status {
        200 => body["version"].is_string(),
        401 => body["message"].is_string(),
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;
    use crate::file_system::MemoryFileSystem;
    use crate::forge_http::ScriptedHttp;
    use crate::forge_remote::parse_remote;
    use crate::forge_secrets::MemorySecrets;
    use crate::forge_tools::ScriptedTools;

    const FILE: &str = "/config/forges.json";
    const OWN_GITLAB: &str = "git.example.com";
    const SSH: &str = "ssh -o BatchMode=yes -o ConnectTimeout=10 git@git.example.com personal_access_token tower-laptop api,read_user 365";
    const SSH_ANSWER: &str =
        "Token:   glpat-fromssh\nScopes:  api,read_user\nExpires: 2027-12-17\n";
    const GH: &str = "gh auth token --hostname github.com";
    const GITLAB_ME: &str = r#"{"username":"aw","name":"Andreas"}"#;

    struct World {
        files: Arc<MemoryFileSystem>,
        http: Arc<ScriptedHttp>,
        secrets: Arc<MemorySecrets>,
        tools: Arc<ScriptedTools>,
    }

    impl World {
        fn new() -> Self {
            Self::with_secrets(MemorySecrets::default())
        }

        fn with_secrets(secrets: MemorySecrets) -> Self {
            let tools = ScriptedTools::default();
            tools.answer("uname -n", true, "laptop\n");
            Self {
                files: Arc::new(MemoryFileSystem::new()),
                http: Arc::new(ScriptedHttp::default()),
                secrets: Arc::new(secrets),
                tools: Arc::new(tools),
            }
        }

        fn logins(&self) -> ForgeLogins {
            ForgeLogins::load(
                self.files.clone(),
                PathBuf::from(FILE),
                self.http.clone(),
                self.secrets.clone(),
                self.tools.clone(),
            )
        }

        /// A GitLab of one's own that answers like 18.8 without a token.
        fn own_gitlab(&self) {
            self.http.answer(
                "https://git.example.com/api/v4/version",
                401,
                r#"{"message":"401 Unauthorized"}"#,
            );
        }

        /// The GitLab takes every token as one of `aw`.
        fn gitlab_knows_me(&self) {
            self.http
                .answer("https://git.example.com/api/v4/user", 200, GITLAB_ME);
        }
    }

    fn remote(url: &str) -> RemoteAddress {
        parse_remote(url).unwrap()
    }

    fn instance(kind: ForgeKind, host: &str) -> ForgeInstance {
        ForgeInstance {
            kind,
            host: host.to_string(),
        }
    }

    #[test]
    fn knows_github_and_gitlab_com_without_asking() {
        let world = World::new();
        let logins = world.logins();

        assert_eq!(
            logins.instance_of(&remote("git@github.com:me/tower.git")),
            Ok(Some(instance(ForgeKind::GitHub, "github.com")))
        );
        assert_eq!(
            logins.instance_of(&remote("https://gitlab.com/me/tower")),
            Ok(Some(instance(ForgeKind::GitLab, "gitlab.com")))
        );
        assert_eq!(world.http.asked(), Vec::<String>::new());
    }

    #[test]
    fn a_gitlab_of_ones_own_answers_its_version() {
        let world = World::new();
        world.own_gitlab();

        let found = world
            .logins()
            .instance_of(&remote("git@git.example.com:team/tower.git"));

        assert_eq!(found, Ok(Some(instance(ForgeKind::GitLab, OWN_GITLAB))));
    }

    #[test]
    fn a_host_that_answers_otherwise_is_no_forge_and_is_asked_once() {
        let world = World::new();
        world
            .http
            .answer("https://example.org/api/v4/version", 404, "<html>");
        let logins = world.logins();

        assert_eq!(logins.instance_of(&remote("git@example.org:a/b")), Ok(None));
        assert_eq!(logins.instance_of(&remote("git@example.org:a/b")), Ok(None));
        assert_eq!(world.http.asked().len(), 1);
        assert_eq!(logins.logins(), Vec::new());
    }

    #[test]
    fn a_host_without_answer_is_offline() {
        let world = World::new();

        let found = world
            .logins()
            .instance_of(&remote("git@nowhere.example:a/b"));

        assert!(matches!(found, Err(ForgeError::Offline { .. })));
    }

    #[test]
    fn a_new_instance_is_remembered_signed_out() {
        let world = World::new();
        world.own_gitlab();
        world
            .logins()
            .instance_of(&remote("git@git.example.com:team/tower.git"))
            .unwrap();

        let logins = world.logins().logins();

        assert_eq!(logins.len(), 1);
        assert_eq!(logins[0].signed_in, None);
    }

    #[test]
    fn signs_in_at_gitlab_over_ssh_and_keeps_the_token_in_the_keyring() {
        let world = World::new();
        world.own_gitlab();
        world.tools.answer(SSH, true, SSH_ANSWER);
        world.gitlab_knows_me();
        let logins = world.logins();
        logins
            .instance_of(&remote("git@git.example.com:team/tower.git"))
            .unwrap();

        let login = logins.sign_in(OWN_GITLAB).unwrap();

        assert_eq!(
            login.signed_in,
            Some(SignedIn {
                user: "aw".to_string(),
                name: Some("Andreas".to_string()),
                way: LoginWay::Ssh,
                kept: true,
            })
        );
        assert_eq!(
            world.secrets.read("gitlab:git.example.com"),
            Ok(Some("glpat-fromssh".to_string()))
        );
        assert!(world.http.asked().contains(
            &"https://git.example.com/api/v4/user PRIVATE-TOKEN=glpat-fromssh".to_string()
        ));
    }

    #[test]
    fn the_file_never_holds_the_token() {
        let world = World::new();
        world.own_gitlab();
        world.tools.answer(SSH, true, SSH_ANSWER);
        world.gitlab_knows_me();
        let logins = world.logins();
        logins
            .instance_of(&remote("git@git.example.com:team/tower.git"))
            .unwrap();
        logins.sign_in(OWN_GITLAB).unwrap();

        let file = world.files.read_text(Path::new(FILE)).unwrap().unwrap();

        assert!(file.contains("\"way\": \"ssh\""));
        assert!(!file.contains("glpat"));
    }

    #[test]
    fn ssh_on_another_port_is_reached_there() {
        let world = World::new();
        world.own_gitlab();
        let logins = world.logins();
        logins
            .instance_of(&remote("ssh://git@git.example.com:2222/team/tower.git"))
            .unwrap();

        logins.sign_in(OWN_GITLAB).unwrap_err();

        assert!(world.tools.started().iter().any(|started| {
            started.starts_with(
                "ssh -o BatchMode=yes -o ConnectTimeout=10 -p 2222 git@git.example.com",
            )
        }));
    }

    #[test]
    fn without_ssh_the_user_is_sent_to_the_page_for_a_token() {
        let world = World::new();
        world.own_gitlab();
        world
            .tools
            .answer(SSH, false, "Permission denied (publickey).");
        let logins = world.logins();
        logins
            .instance_of(&remote("https://git.example.com/team/tower.git"))
            .unwrap();

        let result = logins.sign_in(OWN_GITLAB);

        assert_eq!(
            result,
            Err(ForgeError::NeedsToken {
                host: OWN_GITLAB.to_string(),
                page: "https://git.example.com/-/user_settings/personal_access_tokens?name=Tower&scopes=api,read_user".to_string(),
            })
        );
    }

    #[test]
    fn a_pasted_token_is_checked_and_kept() {
        let world = World::new();
        world.own_gitlab();
        world.gitlab_knows_me();
        let logins = world.logins();
        logins
            .instance_of(&remote("https://git.example.com/team/tower.git"))
            .unwrap();

        let login = logins
            .sign_in_with_token(OWN_GITLAB, " glpat-pasted\n")
            .unwrap();

        assert_eq!(login.signed_in.unwrap().way, LoginWay::Manual);
        assert_eq!(logins.token(OWN_GITLAB), Ok("glpat-pasted".to_string()));
    }

    #[test]
    fn a_pasted_token_the_server_refuses_changes_nothing() {
        let world = World::new();
        world.own_gitlab();
        world.http.answer(
            "https://git.example.com/api/v4/user",
            401,
            r#"{"message":"401 Unauthorized"}"#,
        );
        let logins = world.logins();
        logins
            .instance_of(&remote("https://git.example.com/team/tower.git"))
            .unwrap();

        let result = logins.sign_in_with_token(OWN_GITLAB, "wrong");

        assert_eq!(
            result,
            Err(ForgeError::Rejected {
                host: OWN_GITLAB.to_string()
            })
        );
        assert_eq!(logins.logins()[0].signed_in, None);
    }

    #[test]
    fn the_first_need_of_a_token_signs_in_by_itself() {
        let world = World::new();
        world.own_gitlab();
        world.tools.answer(SSH, true, SSH_ANSWER);
        world.gitlab_knows_me();
        let logins = world.logins();
        logins
            .instance_of(&remote("git@git.example.com:team/tower.git"))
            .unwrap();

        assert_eq!(logins.token(OWN_GITLAB), Ok("glpat-fromssh".to_string()));
    }

    #[test]
    fn after_a_restart_the_token_comes_from_the_keyring() {
        let world = World::new();
        world.own_gitlab();
        world.tools.answer(SSH, true, SSH_ANSWER);
        world.gitlab_knows_me();
        let first = world.logins();
        first
            .instance_of(&remote("git@git.example.com:team/tower.git"))
            .unwrap();
        first.sign_in(OWN_GITLAB).unwrap();
        let ssh_runs = world.tools.started().len();

        let again = world.logins();

        assert_eq!(again.token(OWN_GITLAB), Ok("glpat-fromssh".to_string()));
        assert_eq!(world.tools.started().len(), ssh_runs);
    }

    #[test]
    fn a_rejected_token_is_replaced_over_ssh() {
        let world = World::new();
        world.own_gitlab();
        world.tools.answer(SSH, true, SSH_ANSWER);
        world.gitlab_knows_me();
        let logins = world.logins();
        logins
            .instance_of(&remote("git@git.example.com:team/tower.git"))
            .unwrap();
        logins.sign_in_with_token(OWN_GITLAB, "glpat-old").unwrap();

        logins.token_rejected(OWN_GITLAB);

        assert_eq!(logins.token(OWN_GITLAB), Ok("glpat-fromssh".to_string()));
        assert_eq!(
            logins.logins()[0].signed_in.as_ref().unwrap().way,
            LoginWay::Ssh
        );
    }

    #[test]
    fn without_a_keyring_the_token_lasts_until_tower_ends() {
        let world = World::with_secrets(MemorySecrets::broken());
        world.own_gitlab();
        world.tools.answer(SSH, true, SSH_ANSWER);
        world.gitlab_knows_me();
        let logins = world.logins();
        logins
            .instance_of(&remote("git@git.example.com:team/tower.git"))
            .unwrap();

        let login = logins.sign_in(OWN_GITLAB).unwrap();

        assert!(!login.signed_in.unwrap().kept);
        assert_eq!(logins.token(OWN_GITLAB), Ok("glpat-fromssh".to_string()));
        assert_eq!(world.logins().logins()[0].signed_in, None);
    }

    #[test]
    fn github_takes_the_token_of_gh_without_keeping_it() {
        let world = World::new();
        world.tools.answer(GH, true, "gho_fromgh\n");
        world.http.answer(
            "https://api.github.com/user",
            200,
            r#"{"login":"octo","name":null}"#,
        );
        let logins = world.logins();
        logins
            .instance_of(&remote("git@github.com:me/tower.git"))
            .unwrap();

        let login = logins.sign_in("github.com").unwrap();

        assert_eq!(
            login.signed_in,
            Some(SignedIn {
                user: "octo".to_string(),
                name: None,
                way: LoginWay::Gh,
                kept: true,
            })
        );
        assert_eq!(world.secrets.read("github:github.com"), Ok(None));
        assert!(world.http.asked().contains(
            &"https://api.github.com/user Authorization=Bearer gho_fromgh Accept=application/vnd.github+json".to_string()
        ));
        assert_eq!(
            world.logins().token("github.com"),
            Ok("gho_fromgh".to_string())
        );
    }

    #[test]
    fn github_without_gh_sends_the_user_to_the_page_for_a_token() {
        let world = World::new();
        let logins = world.logins();
        logins
            .instance_of(&remote("https://github.com/me/tower"))
            .unwrap();

        assert_eq!(
            logins.sign_in("github.com"),
            Err(ForgeError::NeedsToken {
                host: "github.com".to_string(),
                page:
                    "https://github.com/settings/tokens/new?description=Tower&scopes=repo,read:org"
                        .to_string(),
            })
        );
    }

    #[test]
    fn signing_out_takes_the_token_out_of_the_keyring() {
        let world = World::new();
        world.own_gitlab();
        world.gitlab_knows_me();
        let logins = world.logins();
        logins
            .instance_of(&remote("https://git.example.com/team/tower.git"))
            .unwrap();
        logins
            .sign_in_with_token(OWN_GITLAB, "glpat-pasted")
            .unwrap();

        let login = logins.sign_out(OWN_GITLAB).unwrap();

        assert_eq!(login.signed_in, None);
        assert_eq!(world.secrets.read("gitlab:git.example.com"), Ok(None));
    }

    #[test]
    fn an_unknown_host_is_an_error() {
        let world = World::new();

        assert_eq!(
            world.logins().sign_in("nowhere"),
            Err(ForgeError::Unknown {
                host: "nowhere".to_string()
            })
        );
    }

    #[test]
    fn the_server_answer_goes_into_the_details() {
        let world = World::new();
        world.own_gitlab();
        world
            .http
            .answer("https://git.example.com/api/v4/user", 500, "kaputt");
        let logins = world.logins();
        logins
            .instance_of(&remote("https://git.example.com/team/tower.git"))
            .unwrap();

        assert_eq!(
            logins.sign_in_with_token(OWN_GITLAB, "glpat-x"),
            Err(ForgeError::Server {
                host: OWN_GITLAB.to_string(),
                status: 500,
                details: "kaputt".to_string(),
            })
        );
    }
}
