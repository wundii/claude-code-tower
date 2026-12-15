//! The history of a repository, page by page, with its graph and narrowed by the filters of
//! the Git log (spec 0021, L1, L5 and F1 to F5). Only reads.

use std::path::Path;

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::git_changes::run;
use crate::git_graph::{self, GraphRow, Lane};
use crate::git_refs::FIELD;
use crate::git_stash::GitRunner;

/// So many commits a page has at most; a log that is read anew gets back all it had.
const MOST: u32 = 20_000;
const FORMAT: &str = "--format=%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%s";
/// So many paths are offered for what was typed.
const OFFERED_PATHS: usize = 50;

/// What the history is narrowed to. Empty lets everything through.
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitLogFilter {
    /// Branches and tags by their ids; only what can be reached from them is shown.
    pub refs: Vec<String>,
    /// Text of the message, or the start of a commit's id.
    pub text: String,
    /// The e-mail addresses of authors.
    pub authors: Vec<String>,
    /// From and until when, in seconds since 1970.
    pub since: Option<u32>,
    pub until: Option<u32>,
    /// Files and folders, from the top of the repository on.
    pub paths: Vec<String>,
}

impl GitLogFilter {
    /// Commits between those shown are left out, so lines between them would mislead (G4).
    fn leaves_gaps(&self) -> bool {
        !self.text.trim().is_empty()
            || !self.authors.is_empty()
            || self.since.is_some()
            || self.until.is_some()
            || !self.paths.is_empty()
    }
}

/// A commit in the history.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitLogCommit {
    pub id: String,
    pub parents: Vec<String>,
    pub author: String,
    pub email: String,
    /// When it was written, in seconds since 1970.
    pub at_seconds: u32,
    pub subject: String,
    /// `None` if a filter leaves out commits.
    pub graph: Option<GraphRow>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitLogPage {
    pub commits: Vec<GitLogCommit>,
    /// The lanes of the graph the next page goes on with.
    pub open: Vec<Option<Lane>>,
    /// There are more commits after these.
    pub more: bool,
}

/// Someone who wrote commits.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitAuthor {
    pub name: String,
    pub email: String,
    /// The one the repository is set up for.
    pub me: bool,
}

/// `count` commits after the first `skip`, the newest first. `open` are the lanes the page
/// before left. `None` if Git fails, e.g. because the folder is in no repository.
pub fn page(
    git: &dyn GitRunner,
    folder: &Path,
    filter: &GitLogFilter,
    skip: u32,
    count: u32,
    mut open: Vec<Option<Lane>>,
) -> Option<GitLogPage> {
    let count = count.min(MOST);
    let mut arguments = range(skip, count);
    arguments.extend(narrowed(filter));
    arguments.extend(revisions(git, folder, filter));
    arguments.push("--".to_string());
    arguments.extend(filter.paths.iter().map(|path| pathspec(path)));

    let mut commits = read(git, folder, &arguments)?;
    let more = commits.len() >= usize::try_from(count).unwrap_or(usize::MAX);

    if skip == 0
        && let Some(named) = commit_named(git, folder, &filter.text)
        && !commits.iter().any(|commit| commit.id == named.id)
    {
        commits.insert(0, named);
    }
    if !filter.leaves_gaps() {
        let rows = git_graph::lay_out(
            commits
                .iter()
                .map(|commit| (commit.id.as_str(), commit.parents.as_slice())),
            &mut open,
        );
        for (commit, row) in commits.iter_mut().zip(rows) {
            commit.graph = Some(row);
        }
    }

    Some(GitLogPage {
        commits,
        open,
        more,
    })
}

/// A pathspec that takes the path by its letters, from the top of the repository on.
pub(crate) fn pathspec(path: &str) -> String {
    format!(":(top,literal){path}")
}

/// The start of every reading of the history.
fn range(skip: u32, count: u32) -> Vec<String> {
    [
        "log",
        "--topo-order",
        "-z",
        "--no-show-signature",
        FORMAT,
        &format!("--skip={skip}"),
        "-n",
        &count.to_string(),
    ]
    .map(str::to_string)
    .to_vec()
}

fn narrowed(filter: &GitLogFilter) -> Vec<String> {
    let mut arguments = Vec::new();
    let text = filter.text.trim();
    if !text.is_empty() || !filter.authors.is_empty() {
        // By its letters, whatever the case.
        arguments.extend(["-i", "-F"].map(str::to_string));
    }
    if !text.is_empty() {
        arguments.push(format!("--grep={text}"));
    }
    arguments.extend(
        filter
            .authors
            .iter()
            .map(|email| format!("--author=<{email}>")),
    );
    arguments.extend(filter.since.map(|at| format!("--since=@{at}")));
    arguments.extend(filter.until.map(|at| format!("--until=@{at}")));

    arguments
}

/// Where the history starts: the chosen branches, or all of them and what is checked out.
fn revisions(git: &dyn GitRunner, folder: &Path, filter: &GitLogFilter) -> Vec<String> {
    // Only whole names: nothing else may reach Git as an option or a range.
    let chosen: Vec<String> = filter
        .refs
        .iter()
        .filter(|id| id.starts_with("refs/"))
        .cloned()
        .collect();
    if !chosen.is_empty() {
        return chosen;
    }

    let mut all: Vec<String> = ["--branches", "--remotes", "--tags"]
        .map(str::to_string)
        .to_vec();
    // Before the first commit there is no HEAD, and Git would fail.
    if run(git, folder, &["rev-parse", "--verify", "-q", "HEAD"]).is_some() {
        all.push("HEAD".to_string());
    }
    all
}

/// At most `count` commits that can be reached from these revisions, without a graph.
pub(crate) fn of(
    git: &dyn GitRunner,
    folder: &Path,
    count: &str,
    revisions: &[&str],
) -> Option<Vec<GitLogCommit>> {
    let mut arguments = range(0, 0);
    arguments.pop();
    arguments.push(count.to_string());
    arguments.extend(revisions.iter().map(ToString::to_string));
    arguments.push("--".to_string());

    read(git, folder, &arguments)
}

/// The commit whose id starts with the text, if it looks like one.
fn commit_named(git: &dyn GitRunner, folder: &Path, text: &str) -> Option<GitLogCommit> {
    let text = text.trim();
    if !(4..=40).contains(&text.len()) || !is_id(text) {
        return None;
    }
    let id = run(
        git,
        folder,
        &["rev-parse", "--verify", "-q", &format!("{text}^{{commit}}")],
    )?;
    let mut arguments = range(0, 1);
    arguments.extend([id.trim().to_string(), "--".to_string()]);

    read(git, folder, &arguments)?.into_iter().next()
}

/// Whether the text can be the id of a commit, and nothing Git would take for an option.
pub(crate) fn is_id(text: &str) -> bool {
    !text.is_empty() && text.chars().all(|character| character.is_ascii_hexdigit())
}

fn read(git: &dyn GitRunner, folder: &Path, arguments: &[String]) -> Option<Vec<GitLogCommit>> {
    let arguments: Vec<&str> = arguments.iter().map(String::as_str).collect();
    let commits = run(git, folder, &arguments)?;

    Some(commits.split('\0').filter_map(parse).collect())
}

fn parse(entry: &str) -> Option<GitLogCommit> {
    let mut fields = entry.splitn(6, FIELD);
    let mut next = || fields.next();

    Some(GitLogCommit {
        id: next()?.to_string(),
        parents: next()?.split_whitespace().map(str::to_string).collect(),
        author: next()?.to_string(),
        email: next()?.to_string(),
        at_seconds: next()?.parse().unwrap_or_default(),
        subject: next()?.to_string(),
        graph: None,
    })
}

/// Everyone who wrote commits, the one with the most first, led by the user.
pub fn authors(git: &dyn GitRunner, folder: &Path) -> Vec<GitAuthor> {
    let own = run(git, folder, &["config", "user.email"]).unwrap_or_default();
    let own = own.trim();
    let lines = run(
        git,
        folder,
        &[
            "shortlog",
            "-sne",
            "--branches",
            "--remotes",
            "--tags",
            "--",
        ],
    )
    .unwrap_or_default();

    let mut authors: Vec<GitAuthor> = Vec::new();
    for line in lines.lines() {
        let Some((name, email)) = line
            .split_once('\t')
            .and_then(|(_, who)| who.strip_suffix('>')?.rsplit_once(" <"))
        else {
            continue;
        };
        // One address under two names is one author.
        if authors
            .iter()
            .any(|author| author.email.eq_ignore_ascii_case(email))
        {
            continue;
        }
        authors.push(GitAuthor {
            name: name.to_string(),
            email: email.to_string(),
            me: !own.is_empty() && email.eq_ignore_ascii_case(own),
        });
    }
    authors.sort_by_key(|author| !author.me);
    authors
}

/// Files and folders whose path holds the text, whatever the case, folders with a `/` at
/// their end. Those where the text stands in the name come first.
pub fn paths(git: &dyn GitRunner, folder: &Path, text: &str) -> Vec<String> {
    let wanted = text.trim().to_lowercase();
    let files = run(
        git,
        folder,
        &["ls-tree", "-r", "-z", "--name-only", "--full-tree", "HEAD"],
    )
    .unwrap_or_default();

    let mut all = std::collections::BTreeSet::new();
    for file in files.split('\0').filter(|file| !file.is_empty()) {
        for (end, _) in file.match_indices('/') {
            all.insert(&file[..=end]);
        }
        all.insert(file);
    }

    let mut found: Vec<(bool, usize, &str)> = all
        .into_iter()
        .filter(|path| path.to_lowercase().contains(&wanted))
        .map(|path| {
            let name = path
                .trim_end_matches('/')
                .rsplit('/')
                .next()
                .unwrap_or(path);
            (!name.to_lowercase().contains(&wanted), path.len(), path)
        })
        .collect();
    found.sort_unstable();
    found
        .into_iter()
        .take(OFFERED_PATHS)
        .map(|(_, _, path)| path.to_string())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git_stash::FakeGit;

    const ALL: [&str; 4] = ["--branches", "--remotes", "--tags", "HEAD"];

    fn folder() -> &'static Path {
        Path::new("/work/tower")
    }

    fn git() -> FakeGit {
        let mut git = FakeGit::new();
        git.answer(&["rev-parse", "--verify", "-q", "HEAD"], "aaaa\n");
        git
    }

    fn answer_log(git: &mut FakeGit, count: &str, rest: &[&str], commits: &str) {
        let start = [
            "log",
            "--topo-order",
            "-z",
            "--no-show-signature",
            FORMAT,
            "--skip=0",
            "-n",
            count,
        ];
        git.answer(
            &[&start, rest].concat(),
            &commits.replace('|', "\u{1f}").replace('\n', "\0"),
        );
    }

    fn ids(page: &GitLogPage) -> Vec<&str> {
        page.commits
            .iter()
            .map(|commit| commit.id.as_str())
            .collect()
    }

    #[test]
    fn reads_the_commits_of_all_branches_with_their_graph() {
        let mut git = git();
        answer_log(
            &mut git,
            "2",
            &[&ALL[..], &["--"]].concat(),
            "bbbb|aaaa|Ada|ada@x.org|1700000000|Zwei | Teile\naaaa||Ada|ada@x.org|1600000000|Eins\n",
        );

        let page = page(&git, folder(), &GitLogFilter::default(), 0, 2, Vec::new()).unwrap();

        assert_eq!(ids(&page), ["bbbb", "aaaa"]);
        assert_eq!(page.commits[0].subject, "Zwei \u{1f} Teile");
        assert_eq!(page.commits[0].parents, ["aaaa"]);
        assert!(page.commits.iter().all(|commit| commit.graph.is_some()));
        assert!(page.more);
    }

    #[test]
    fn hands_the_filters_to_git_and_draws_no_graph_then() {
        let mut git = git();
        answer_log(
            &mut git,
            "500",
            &[
                "-i",
                "-F",
                "--grep=Limit",
                "--author=<ada@x.org>",
                "--since=@100",
                "--until=@200",
                "refs/heads/main",
                "--",
                ":(top,literal)src/*.rs",
            ],
            "aaaa||Ada|ada@x.org|150|Limit\n",
        );
        let filter = GitLogFilter {
            refs: vec!["refs/heads/main".to_string(), "--output=x".to_string()],
            text: " Limit ".to_string(),
            authors: vec!["ada@x.org".to_string()],
            since: Some(100),
            until: Some(200),
            paths: vec!["src/*.rs".to_string()],
        };

        let page = page(&git, folder(), &filter, 0, 500, Vec::new()).unwrap();

        assert_eq!(ids(&page), ["aaaa"]);
        assert_eq!(page.commits[0].graph, None);
        assert!(!page.more);
    }

    #[test]
    fn finds_a_commit_by_the_start_of_its_id() {
        let mut git = git();
        answer_log(
            &mut git,
            "500",
            &[&["-i", "-F", "--grep=beef"], &ALL[..], &["--"]].concat(),
            "",
        );
        git.answer(
            &["rev-parse", "--verify", "-q", "beef^{commit}"],
            "beef1234\n",
        );
        answer_log(
            &mut git,
            "1",
            &["beef1234", "--"],
            "beef1234||Ada|ada@x.org|1|Gefunden\n",
        );
        let filter = GitLogFilter {
            text: "beef".to_string(),
            ..GitLogFilter::default()
        };

        let page = page(&git, folder(), &filter, 0, 500, Vec::new()).unwrap();

        assert_eq!(ids(&page), ["beef1234"]);
    }

    #[test]
    fn a_repository_before_its_first_commit_has_an_empty_history() {
        let mut git = FakeGit::new();
        answer_log(&mut git, "500", &[&ALL[..3], &["--"]].concat(), "");

        let page = page(&git, folder(), &GitLogFilter::default(), 0, 500, Vec::new()).unwrap();

        assert_eq!(ids(&page), [] as [&str; 0]);
    }

    #[test]
    fn without_a_repository_there_is_no_page() {
        let page = page(
            &FakeGit::new(),
            folder(),
            &GitLogFilter::default(),
            0,
            500,
            Vec::new(),
        );

        assert_eq!(page, None);
    }

    #[test]
    fn the_user_leads_the_authors_and_each_address_counts_once() {
        let mut git = git();
        git.answer(&["config", "user.email"], "Me@x.org\n");
        git.answer(
            &[
                "shortlog",
                "-sne",
                "--branches",
                "--remotes",
                "--tags",
                "--",
            ],
            "    9\tAda <ada@x.org>\n    3\tMe <me@x.org>\n     1\tAda L. <ADA@x.org>\n",
        );

        let authors = authors(&git, folder());

        let seen: Vec<(&str, bool)> = authors
            .iter()
            .map(|author| (author.name.as_str(), author.me))
            .collect();
        assert_eq!(seen, [("Me", true), ("Ada", false)]);
    }

    #[test]
    fn offers_folders_and_files_the_best_match_first() {
        let mut git = git();
        git.answer(
            &["ls-tree", "-r", "-z", "--name-only", "--full-tree", "HEAD"],
            "src/lib/usage.ts\0src/Lib.rs\0README.md\0",
        );

        assert_eq!(
            paths(&git, folder(), "lib"),
            ["src/lib/", "src/Lib.rs", "src/lib/usage.ts"]
        );
        assert_eq!(paths(&git, folder(), "nirgends"), [] as [&str; 0]);
    }
}
