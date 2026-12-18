//! Takes a Git remote apart into the host it lives on, how ssh reaches it and the path of the
//! project there (spec 0027, Z1). Knows nothing of GitLab or GitHub: which one a host is, is
//! found out elsewhere.

/// Where a remote points to.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RemoteAddress {
    /// The host, in lower case, without user and port.
    pub host: String,
    /// The port of the web server if the remote names one (`https://host:8443/…`).
    pub web_port: Option<u16>,
    /// How ssh reaches the host, if the remote goes over ssh.
    pub ssh: Option<SshAddress>,
    /// The project on the host, without slashes at the ends and without `.git`.
    pub path: String,
}

/// The user and port of a remote that goes over ssh.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SshAddress {
    pub user: String,
    pub port: Option<u16>,
}

/// The user GitLab and GitHub expect over ssh.
const SSH_USER: &str = "git";

/// The parts of a remote URL, or `None` for a local path or a form that is not understood.
///
/// Understands `git@host:group/project.git`, `ssh://git@host:2222/group/project.git` and
/// `https://user@host:8443/group/project`.
pub fn parse_remote(url: &str) -> Option<RemoteAddress> {
    let url = url.trim();

    if let Some(rest) = url.strip_prefix("ssh://") {
        return parse_url_form(rest, true);
    }
    if let Some(rest) = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("http://"))
    {
        return parse_url_form(rest, false);
    }
    if url.contains("://") {
        return None;
    }

    parse_scp_form(url)
}

/// `user@host:path`, the short form of ssh that Git understands.
fn parse_scp_form(url: &str) -> Option<RemoteAddress> {
    let (authority, path) = url.split_once(':')?;
    // A path like `./a:b` or `/srv/a:b` is a local folder, not a host.
    if authority.contains('/') {
        return None;
    }
    let (user, host) = split_user(authority);

    Some(RemoteAddress {
        host: checked_host(host)?,
        web_port: None,
        ssh: Some(SshAddress {
            user: user.unwrap_or(SSH_USER).to_string(),
            port: None,
        }),
        path: project_path(path)?,
    })
}

/// `user@host:port/path` after the scheme.
fn parse_url_form(rest: &str, over_ssh: bool) -> Option<RemoteAddress> {
    let (authority, path) = rest.split_once('/')?;
    let (user, host_and_port) = split_user(authority);
    let (host, port) = match host_and_port.split_once(':') {
        Some((host, port)) => (host, Some(port.parse::<u16>().ok()?)),
        None => (host_and_port, None),
    };
    let host = checked_host(host)?;
    let path = project_path(path)?;

    if over_ssh {
        return Some(RemoteAddress {
            host,
            web_port: None,
            ssh: Some(SshAddress {
                user: user.unwrap_or(SSH_USER).to_string(),
                port,
            }),
            path,
        });
    }

    Some(RemoteAddress {
        host,
        web_port: port,
        ssh: None,
        path,
    })
}

fn split_user(authority: &str) -> (Option<&str>, &str) {
    match authority.rsplit_once('@') {
        Some((user, host)) => (Some(user), host),
        None => (None, authority),
    }
}

fn checked_host(host: &str) -> Option<String> {
    let host = host.trim().to_ascii_lowercase();
    let sound = !host.is_empty()
        && host
            .chars()
            .all(|letter| letter.is_ascii_alphanumeric() || letter == '.' || letter == '-');
    sound.then_some(host)
}

fn project_path(path: &str) -> Option<String> {
    let path = path.trim_matches('/');
    let path = path.strip_suffix(".git").unwrap_or(path);
    let path = path.trim_end_matches('/');
    (!path.is_empty()).then(|| path.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ssh(user: &str, port: Option<u16>) -> SshAddress {
        SshAddress {
            user: user.to_string(),
            port,
        }
    }

    #[test]
    fn reads_the_short_ssh_form() {
        assert_eq!(
            parse_remote("git@git.example.com:team/tower.git"),
            Some(RemoteAddress {
                host: "git.example.com".to_string(),
                web_port: None,
                ssh: Some(ssh("git", None)),
                path: "team/tower".to_string(),
            })
        );
    }

    #[test]
    fn keeps_groups_below_groups() {
        let remote = parse_remote("git@gitlab.com:a/b/c/tower.git").unwrap();
        assert_eq!(remote.path, "a/b/c/tower");
    }

    #[test]
    fn reads_ssh_with_scheme_and_port() {
        assert_eq!(
            parse_remote("ssh://gitlab@Git.Example.com:2222/team/tower.git/"),
            Some(RemoteAddress {
                host: "git.example.com".to_string(),
                web_port: None,
                ssh: Some(ssh("gitlab", Some(2222))),
                path: "team/tower".to_string(),
            })
        );
    }

    #[test]
    fn ssh_without_user_takes_git() {
        let remote = parse_remote("ssh://github.com/me/tower").unwrap();
        assert_eq!(remote.ssh, Some(ssh("git", None)));
    }

    #[test]
    fn reads_https_with_user_and_port() {
        assert_eq!(
            parse_remote("https://me@git.example.com:8443/team/tower"),
            Some(RemoteAddress {
                host: "git.example.com".to_string(),
                web_port: Some(8443),
                ssh: None,
                path: "team/tower".to_string(),
            })
        );
    }

    #[test]
    fn reads_plain_https() {
        let remote = parse_remote("https://github.com/me/tower.git").unwrap();
        assert_eq!(remote.host, "github.com");
        assert_eq!(remote.path, "me/tower");
        assert_eq!(remote.ssh, None);
    }

    #[test]
    fn local_folders_and_other_schemes_are_no_remote_host() {
        assert_eq!(parse_remote("/srv/git/tower.git"), None);
        assert_eq!(parse_remote("./other:name"), None);
        assert_eq!(parse_remote("file:///srv/git/tower.git"), None);
        assert_eq!(parse_remote("git://example.com/tower.git"), None);
        assert_eq!(parse_remote(""), None);
    }

    #[test]
    fn a_remote_needs_a_project_and_a_sound_port() {
        assert_eq!(parse_remote("git@example.com:"), None);
        assert_eq!(parse_remote("https://example.com/"), None);
        assert_eq!(parse_remote("https://example.com:http/a/b"), None);
    }
}
