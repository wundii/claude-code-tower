use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;

use super::install::ServerFiles;
use super::*;

const PHP: LanguageServerKind = LanguageServerKind::Php;
const RUST: LanguageServerKind = LanguageServerKind::Rust;

/// Starts nothing; for the tests of loading and switching.
struct NoStarter;

impl Starter for NoStarter {
    fn start(&self, _kind: LanguageServerKind, _root: &Path) -> Result<pool::Running, String> {
        Err("not in tests".into())
    }
}

/// A folder of its own for a test, gone with it.
struct Folder(PathBuf);

impl Folder {
    fn new(name: &str) -> Self {
        let folder = std::env::temp_dir().join(format!(
            "tower-language-servers-{name}-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&folder);
        fs::create_dir_all(&folder).unwrap();
        Self(folder)
    }

    /// An archive with a program of this name in it, and its SHA-256.
    fn archive(&self, program: &str) -> (PathBuf, String) {
        let inside = self.0.join("inside");
        fs::create_dir_all(&inside).unwrap();
        fs::write(inside.join(program), "#!/bin/sh\n").unwrap();
        let archive = self.0.join("origin.tar.gz");
        let made = Command::new("tar")
            .arg("-czf")
            .arg(&archive)
            .arg("-C")
            .arg(&inside)
            .arg(program)
            .status()
            .unwrap();
        assert!(made.success());
        let sum = Command::new("sha256sum").arg(&archive).output().unwrap();
        let sum = String::from_utf8_lossy(&sum.stdout)
            .split_whitespace()
            .next()
            .unwrap()
            .to_string();
        (archive, sum)
    }

    fn programs(&self) -> PathBuf {
        self.0.join("language-servers")
    }

    /// The program alone, compressed with gzip like `rust-analyzer`, and its SHA-256.
    fn gzipped(&self) -> (PathBuf, String) {
        let program = self.0.join("rust-analyzer");
        fs::write(&program, "#!/bin/sh\n").unwrap();
        let made = Command::new("gzip")
            .arg("-f")
            .arg(&program)
            .status()
            .unwrap();
        assert!(made.success());
        let archive = self.0.join("rust-analyzer.gz");
        let sum = Command::new("sha256sum").arg(&archive).output().unwrap();
        let sum = String::from_utf8_lossy(&sum.stdout)
            .split_whitespace()
            .next()
            .unwrap()
            .to_string();
        (archive, sum)
    }

    /// Language servers that load from a file of this folder instead of from the net.
    fn servers(&self, origin: &Path, checksum: &str) -> LanguageServers {
        self.servers_packed(origin, checksum, catalog::Packing::TarGz)
    }

    fn servers_packed(
        &self,
        origin: &Path,
        checksum: &str,
        packing: catalog::Packing,
    ) -> LanguageServers {
        let origin = origin.to_path_buf();
        let checksum = checksum.to_string();
        let bytes = fs::metadata(&origin).map_or(1, |file| file.len());
        LanguageServers::with_files(
            ServerFiles::from_source(
                self.programs(),
                Box::new(move |_| test_source(&origin, &checksum, bytes, packing)),
            ),
            self.0.join("language-servers.json"),
            Box::new(NoStarter),
        )
    }

    fn entries(&self) -> Vec<String> {
        let mut names: Vec<_> = fs::read_dir(self.programs()).map_or_else(
            |_| Vec::new(),
            |entries| {
                entries
                    .flatten()
                    .map(|entry| entry.file_name().to_string_lossy().into_owned())
                    .collect()
            },
        );
        names.sort();
        names
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn switching_php_on_loads_phpantom_and_keeps_the_choice() {
    let folder = Folder::new("on");
    let (archive, sum) = folder.archive("phpantom_lsp");
    let servers = folder.servers(&archive, &sum);
    let told = Mutex::new(Vec::new());

    servers
        .enable(PHP, &|percent| told.lock().unwrap().push(percent))
        .unwrap();

    assert_eq!(told.lock().unwrap().last(), Some(&100));
    assert_eq!(folder.entries(), ["phpantom-1.1.0"]);
    assert!(servers.is_ready(PHP));
    let program = servers.program(PHP).unwrap();
    assert!(program.ends_with("phpantom-1.1.0/phpantom_lsp"));

    let again = folder.servers(&archive, &sum);
    assert_eq!(
        again.list()[0],
        LanguageServerState {
            kind: PHP,
            name: "PHPantom".into(),
            version: "1.1.0".into(),
            megabytes: 23,
            enabled: true,
            installed: true,
            problem: None,
            missing: None,
        }
    );
}

#[test]
fn switching_rust_on_unpacks_the_gzipped_rust_analyzer() {
    let folder = Folder::new("rust");
    let (archive, sum) = folder.gzipped();
    let servers = folder.servers_packed(&archive, &sum, catalog::Packing::Gzip);

    servers.enable(RUST, &|_| {}).unwrap();

    assert_eq!(folder.entries(), ["rust-analyzer-2026-12-14"]);
    let program = servers.program(RUST).unwrap();
    assert!(program.ends_with("rust-analyzer-2026-12-14/rust-analyzer"));
    assert_eq!(fs::read_to_string(&program).unwrap(), "#!/bin/sh\n");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(
            fs::metadata(&program).unwrap().permissions().mode() & 0o111,
            0o111
        );
    }
}

#[test]
fn a_gzipped_download_that_is_no_gzip_counts_as_failed() {
    let folder = Folder::new("nogzip");
    let (archive, sum) = folder.archive("rust-analyzer");
    fs::write(&archive, "plain").unwrap();
    let sum_of_plain = Command::new("sha256sum").arg(&archive).output().unwrap();
    let sum_of_plain = String::from_utf8_lossy(&sum_of_plain.stdout)
        .split_whitespace()
        .next()
        .unwrap()
        .to_string();
    assert_ne!(sum, sum_of_plain);
    let servers = folder.servers_packed(&archive, &sum_of_plain, catalog::Packing::Gzip);

    assert!(matches!(
        servers.enable(RUST, &|_| {}),
        Err(InstallError::Failed { .. })
    ));
    assert_eq!(folder.entries(), Vec::<String>::new());
}

#[test]
fn only_rust_analyzer_needs_cargo() {
    assert_eq!(PHP.needs(), None);
    assert_eq!(RUST.needs(), Some("cargo"));
    assert!(is_on_computer("sh"));
    assert!(!is_on_computer("tower-no-such-program"));
}

#[test]
fn cargo_comes_from_a_checked_rustup_that_leaves_the_shell_alone() {
    assert_eq!(PHP.installer(), None);
    let rustup = RUST.installer().unwrap();
    let source = rustup.source();

    assert_eq!(source.packing, catalog::Packing::Plain);
    assert!(
        source
            .address
            .starts_with("https://static.rust-lang.org/rustup/archive/")
    );
    assert_eq!(source.checksum.len(), 64);
    let arguments = rustup.arguments();
    for wanted in ["-y", "--no-modify-path", "minimal", "rust-src"] {
        assert!(arguments.contains(&wanted), "{wanted}");
    }
}

/// An installer that writes down what it was started with, or fails with some words.
fn fake_installer(folder: &Folder, works: bool) -> (PathBuf, String, PathBuf) {
    let told = folder.0.join("told");
    let script = folder.0.join("rustup-init");
    let end = if works {
        "exit 0".to_string()
    } else {
        "echo 'info: downloading'; echo 'error: no network' >&2; echo '' >&2; exit 1".to_string()
    };
    fs::write(
        &script,
        format!("#!/bin/sh\necho \"$@\" > '{}'\n{end}\n", told.display()),
    )
    .unwrap();
    let sum = Command::new("sha256sum").arg(&script).output().unwrap();
    let sum = String::from_utf8_lossy(&sum.stdout)
        .split_whitespace()
        .next()
        .unwrap()
        .to_string();
    (script, sum, told)
}

#[test]
fn installing_cargo_runs_the_checked_installer_and_removes_it() {
    let folder = Folder::new("rustup");
    let (script, sum, told) = fake_installer(&folder, true);
    let servers = folder.servers_packed(&script, &sum, catalog::Packing::Plain);
    let progress = Mutex::new(Vec::new());

    servers
        .install_missing(RUST, &|percent| progress.lock().unwrap().push(percent))
        .unwrap();

    assert_eq!(
        fs::read_to_string(&told).unwrap().trim(),
        RUST.installer().unwrap().arguments().join(" ")
    );
    assert_eq!(progress.lock().unwrap().last(), Some(&100));
    assert_eq!(folder.entries(), Vec::<String>::new());
}

#[test]
fn an_installer_that_fails_tells_its_last_words() {
    let folder = Folder::new("rustupfails");
    let (script, sum, _) = fake_installer(&folder, false);
    let servers = folder.servers_packed(&script, &sum, catalog::Packing::Plain);

    let failed = servers.install_missing(RUST, &|_| {});

    assert_eq!(
        failed,
        Err(InstallError::Failed {
            reason: "info: downloading\nerror: no network".to_string()
        })
    );
    assert!(
        !folder
            .entries()
            .iter()
            .any(|name| name.starts_with("rustup-init-"))
    );
}

#[test]
fn a_damaged_installer_is_not_run() {
    let folder = Folder::new("rustupdamaged");
    let (script, _, told) = fake_installer(&folder, true);
    let servers = folder.servers_packed(&script, "another checksum", catalog::Packing::Plain);

    assert_eq!(
        servers.install_missing(RUST, &|_| {}),
        Err(InstallError::Damaged)
    );
    assert!(!told.exists());
    assert_eq!(folder.entries(), Vec::<String>::new());
}

#[test]
fn php_needs_nothing_installed() {
    let folder = Folder::new("phpneeds");
    let (archive, sum) = folder.archive("phpantom_lsp");
    let servers = folder.servers(&archive, &sum);

    assert_eq!(servers.install_missing(PHP, &|_| {}), Ok(()));
    assert_eq!(folder.entries(), Vec::<String>::new());
}

#[test]
fn rust_analyzer_runs_no_code_of_the_project() {
    let settings = RUST.settings();

    assert_eq!(settings["cargo"]["buildScripts"]["enable"], false);
    assert_eq!(settings["procMacro"]["enable"], false);
    assert_eq!(settings["checkOnSave"], false);
}

#[test]
fn a_program_that_is_there_is_not_loaded_again() {
    let folder = Folder::new("there");
    let (archive, sum) = folder.archive("phpantom_lsp");
    let servers = folder.servers(&archive, &sum);
    servers.enable(PHP, &|_| {}).unwrap();
    servers.disable(PHP).unwrap();
    fs::remove_file(&archive).unwrap();

    servers.enable(PHP, &|_| {}).unwrap();

    assert!(servers.is_ready(PHP));
}

#[test]
fn a_damaged_archive_is_not_left_behind_and_php_stays_off() {
    let folder = Folder::new("damaged");
    let (archive, _) = folder.archive("phpantom_lsp");
    let servers = folder.servers(&archive, "another checksum");

    assert_eq!(servers.enable(PHP, &|_| {}), Err(InstallError::Damaged));
    assert_eq!(folder.entries(), Vec::<String>::new());
    assert!(!servers.list()[0].enabled);
}

#[test]
fn an_archive_without_the_program_counts_as_damaged() {
    let folder = Folder::new("without");
    let (archive, sum) = folder.archive("something_else");
    let servers = folder.servers(&archive, &sum);

    assert_eq!(servers.enable(PHP, &|_| {}), Err(InstallError::Damaged));
    assert_eq!(folder.entries(), Vec::<String>::new());
}

#[test]
fn a_program_that_cannot_be_reached_says_why() {
    let folder = Folder::new("unreachable");
    let (archive, sum) = folder.archive("phpantom_lsp");
    let servers = folder.servers(&archive, &sum);
    fs::remove_file(&archive).unwrap();

    let loaded = servers.enable(PHP, &|_| {});

    assert!(matches!(loaded, Err(InstallError::Failed { reason }) if !reason.is_empty()));
    assert!(!servers.list()[0].installed);
}

#[test]
fn a_cancelled_load_leaves_nothing_and_can_be_done_again() {
    let folder = Folder::new("cancelled");
    let (archive, sum) = folder.archive("phpantom_lsp");
    let servers = folder.servers(&archive, &sum);

    assert_eq!(
        servers.enable(PHP, &|_| servers.cancel()),
        Err(InstallError::Cancelled)
    );
    assert_eq!(folder.entries(), Vec::<String>::new());
    assert_eq!(servers.enable(PHP, &|_| {}), Ok(()));
}

#[test]
fn removing_deletes_the_program_and_switches_off() {
    let folder = Folder::new("removes");
    let (archive, sum) = folder.archive("phpantom_lsp");
    let servers = folder.servers(&archive, &sum);
    servers.enable(PHP, &|_| {}).unwrap();

    servers.remove(PHP).unwrap();

    assert_eq!(folder.entries(), Vec::<String>::new());
    assert!(!servers.is_ready(PHP));
    assert!(!servers.list()[0].enabled);
    assert_eq!(servers.remove(PHP), Ok(()));
}

#[test]
fn a_new_version_takes_the_place_of_an_older_one() {
    let folder = Folder::new("older");
    let (archive, sum) = folder.archive("phpantom_lsp");
    let servers = folder.servers(&archive, &sum);
    fs::create_dir_all(folder.programs().join("phpantom-1.0.0")).unwrap();

    servers.enable(PHP, &|_| {}).unwrap();

    assert_eq!(folder.entries(), ["phpantom-1.1.0"]);
}

#[test]
fn reads_the_line_of_a_place_without_its_indent() {
    let folder = Folder::new("line");
    let file = folder.0.join("Reader.php");
    fs::write(
        &file,
        "<?php\n    return self::moveToRootElement($reader);\n",
    )
    .unwrap();
    let path = file.to_string_lossy();

    assert_eq!(
        line_of(&path, 1),
        "return self::moveToRootElement($reader);"
    );
    assert_eq!(line_of(&path, 9), "");
}

#[test]
fn knows_the_language_server_of_a_file_by_its_ending() {
    assert_eq!(
        LanguageServers::for_file(Path::new("src/Invoice.PHP")),
        Some(PHP)
    );
    assert_eq!(
        LanguageServers::for_file(Path::new("src/main.rs")),
        Some(RUST)
    );
    assert_eq!(LanguageServers::for_file(Path::new("Makefile")), None);
}

#[test]
fn the_real_programs_come_over_a_safe_connection_with_a_checksum() {
    for kind in LanguageServerKind::ALL {
        let source = kind.source();

        assert!(source.address.starts_with("https://"));
        assert!(source.address.contains(kind.version()));
        assert_eq!(source.checksum.len(), 64);
    }
}

mod talking {
    use std::io::{BufReader, PipeReader, PipeWriter, Write};
    use std::sync::Arc;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::time::{Duration, Instant};

    use serde_json::{Value, json};

    use super::super::client::{LspClient, Talk, path_of, uri_of};
    use super::super::pool::{IDLE_TIME, MOST_RUNNING, MOST_STARTS, Pool, Running, Starter};
    use super::*;

    /// A language server in a thread that answers like `PHPantom`: the legend, two tokens,
    /// one place for a definition. It ends when `ends_after` requests are answered.
    fn fake_server(definition: Value, ends_after: Option<usize>) -> (PipeReader, PipeWriter) {
        let (to_tower, from_server) = std::io::pipe().unwrap();
        let (to_server, from_tower) = std::io::pipe().unwrap();
        std::thread::spawn(move || {
            let mut reader = BufReader::new(to_server);
            let mut writer = from_server;
            let mut answered = 0;
            while let Some(message) = super::super::client::tests_read(&mut reader) {
                let Some(id) = message.get("id").cloned() else {
                    continue;
                };
                let result = match message["method"].as_str().unwrap_or_default() {
                    "initialize" => json!({ "capabilities": { "semanticTokensProvider": {
                        "legend": {
                            "tokenTypes": ["namespace", "class", "keyword", "method", "variable"],
                            "tokenModifiers": ["declaration", "deprecated"],
                        },
                        "full": true,
                    }}}),
                    "textDocument/semanticTokens/full" => {
                        // `Invoice` at 3:6 (class), `new` at 4:4 (keyword), `old` at 4:18
                        // (method, deprecated), `$x` at 5:2 (variable)
                        json!({ "data": [3, 6, 7, 1, 1, 1, 4, 3, 2, 0, 0, 14, 3, 3, 2, 1, 2, 2, 4, 0] })
                    }
                    "textDocument/definition" => definition.clone(),
                    "textDocument/references" => {
                        assert_eq!(message["params"]["context"]["includeDeclaration"], false);
                        json!([
                            { "uri": "file:///work/shop/src/Reader.php",
                              "range": { "start": { "line": 13, "character": 21 }, "end": { "line": 13, "character": 38 } } },
                            { "uri": "file:///work/shop/src/Reader.php",
                              "range": { "start": { "line": 18, "character": 23 }, "end": { "line": 18, "character": 40 } } },
                        ])
                    }
                    _ => Value::Null,
                };
                let body = json!({ "jsonrpc": "2.0", "id": id, "result": result }).to_string();
                let sent = write!(writer, "Content-Length: {}\r\n\r\n{body}", body.len());
                if sent.is_err() {
                    return;
                }
                answered += 1;
                if ends_after.is_some_and(|most| answered >= most) {
                    return;
                }
            }
        });
        (to_tower, from_tower)
    }

    fn connect(definition: Value) -> LspClient {
        let (reader, writer) = fake_server(definition, None);
        LspClient::connect(reader, writer, Path::new("/work/shop"), &Talk::default()).unwrap()
    }

    #[test]
    fn colours_names_after_their_kind_and_leaves_keywords_alone() {
        let client = connect(Value::Null);

        let tokens = client
            .tokens(Path::new("/work/shop/src/Invoice.php"), "<?php")
            .unwrap();

        assert_eq!(
            tokens,
            [
                CodeToken {
                    line: 3,
                    column: 6,
                    length: 7,
                    kind: CodeTokenKind::Type,
                    deprecated: false
                },
                CodeToken {
                    line: 4,
                    column: 18,
                    length: 3,
                    kind: CodeTokenKind::Function,
                    deprecated: true
                },
                CodeToken {
                    line: 5,
                    column: 2,
                    length: 2,
                    kind: CodeTokenKind::Variable,
                    deprecated: false
                },
            ]
        );
    }

    #[test]
    fn finds_definitions_in_locations_and_links() {
        let link = json!([{
            "targetUri": "file:///work/shop/src/My%20Line.php",
            "targetRange": { "start": { "line": 1, "character": 0 }, "end": { "line": 9, "character": 1 } },
            "targetSelectionRange": { "start": { "line": 3, "character": 6 }, "end": { "line": 3, "character": 10 } },
        }]);
        let client = connect(link);

        let places = client
            .definitions(Path::new("/work/shop/src/Invoice.php"), "<?php", 4, 20)
            .unwrap();

        assert_eq!(
            places,
            [CodePlace {
                path: "/work/shop/src/My Line.php".into(),
                line: 3,
                column: 6,
                line_text: String::new(),
            }]
        );
    }

    #[test]
    fn on_its_own_definition_a_name_leads_to_where_it_is_used() {
        let client = connect(json!({
            "uri": "file:///work/shop/src/Reader.php",
            "range": { "start": { "line": 6, "character": 28 }, "end": { "line": 6, "character": 45 } },
        }));

        let places = client
            .definitions(Path::new("/work/shop/src/Reader.php"), "<?php", 6, 30)
            .unwrap();

        let lines: Vec<u32> = places.iter().map(|place| place.line).collect();
        assert_eq!(lines, [13, 18]);
    }

    #[test]
    fn a_definition_elsewhere_in_the_same_file_is_jumped_to() {
        let client = connect(json!({
            "uri": "file:///work/shop/src/Reader.php",
            "range": { "start": { "line": 6, "character": 28 }, "end": { "line": 6, "character": 45 } },
        }));

        let places = client
            .definitions(Path::new("/work/shop/src/Reader.php"), "<?php", 13, 30)
            .unwrap();

        assert_eq!(places.len(), 1);
        assert_eq!(places[0].line, 6);
    }

    #[test]
    fn a_place_outside_of_files_is_no_definition() {
        let client = connect(json!({
            "uri": "phpantom://stubs/PDO.php",
            "range": { "start": { "line": 0, "character": 0 }, "end": { "line": 0, "character": 0 } },
        }));

        let places = client
            .definitions(Path::new("/work/shop/a.php"), "<?php", 0, 0)
            .unwrap();

        assert_eq!(places, []);
    }

    #[test]
    fn a_server_that_ends_answers_no_more() {
        let (reader, writer) = fake_server(Value::Null, Some(2));
        let client =
            LspClient::connect(reader, writer, Path::new("/work/shop"), &Talk::default()).unwrap();
        let file = Path::new("/work/shop/a.php");
        assert!(client.tokens(file, "<?php").is_ok());

        let asked = client.tokens(file, "<?php echo 1;");

        assert!(asked.is_err());
        let until = Instant::now() + Duration::from_secs(5);
        while client.is_alive() && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(10));
        }
        assert!(!client.is_alive());
    }

    #[test]
    fn paths_go_into_addresses_and_back() {
        let path = Path::new("/home/me/Projekte/Mein Shop/src/Ä.php");

        let uri = uri_of(path);

        assert_eq!(uri, "file:///home/me/Projekte/Mein%20Shop/src/%C3%84.php");
        assert_eq!(path_of(&uri).as_deref(), Some(path));
        assert_eq!(path_of("https://example.com/a.php"), None);
    }

    /// Starts fake servers and counts them.
    struct FakeStarter {
        started: Arc<AtomicUsize>,
        /// How many requests each server answers before it ends.
        ends_after: Option<usize>,
    }

    impl Starter for FakeStarter {
        fn start(&self, _kind: LanguageServerKind, root: &Path) -> Result<Running, String> {
            self.started.fetch_add(1, Ordering::SeqCst);
            let (reader, writer) = fake_server(Value::Null, self.ends_after);
            let client = LspClient::connect(reader, writer, root, &Talk::default())
                .map_err(|error| format!("{error:?}"))?;
            Ok(Running {
                client: Arc::new(client),
                process: None,
            })
        }
    }

    fn pool(ends_after: Option<usize>) -> (Pool, Arc<AtomicUsize>) {
        let started = Arc::new(AtomicUsize::new(0));
        let fake = FakeStarter {
            started: started.clone(),
            ends_after,
        };
        (Pool::new(Box::new(fake)), started)
    }

    #[test]
    fn one_server_runs_per_project_and_language() {
        let (pool, started) = pool(None);

        pool.client(PHP, Path::new("/work/shop")).unwrap();
        pool.client(PHP, Path::new("/work/shop")).unwrap();
        pool.client(PHP, Path::new("/work/blog")).unwrap();

        assert_eq!(started.load(Ordering::SeqCst), 2);
        assert_eq!(pool.running(), 2);
    }

    #[test]
    fn a_server_not_needed_for_a_while_ends() {
        let (pool, _) = pool(None);
        pool.client(PHP, Path::new("/work/shop")).unwrap();

        pool.sweep_at(Instant::now() + IDLE_TIME.checked_sub(Duration::from_secs(5)).unwrap());
        assert_eq!(pool.running(), 1);
        pool.sweep_at(Instant::now() + IDLE_TIME + Duration::from_secs(1));
        assert_eq!(pool.running(), 0);
    }

    #[test]
    fn the_server_needed_longest_ago_makes_room() {
        let (pool, _) = pool(None);
        for project in 0..=MOST_RUNNING {
            pool.client(PHP, &PathBuf::from(format!("/work/{project}")))
                .unwrap();
        }

        assert_eq!(pool.running(), MOST_RUNNING);
    }

    #[test]
    fn a_server_that_keeps_ending_is_started_only_a_few_times() {
        let (pool, started) = pool(Some(1));
        for _ in 0..MOST_STARTS + 2 {
            if let Some(client) = pool.client(PHP, Path::new("/work/shop")) {
                let _ = client.tokens(Path::new("/work/shop/a.php"), "<?php");
            }
        }

        assert_eq!(started.load(Ordering::SeqCst), MOST_STARTS as usize);
        assert!(pool.client(PHP, Path::new("/work/shop")).is_none());
    }

    /// A server like `rust-analyzer`: it asks for Tower's settings, says it is reading the
    /// project and, a while later, that it is done. It colours only if it got the settings.
    fn reading_server(reading: Duration) -> (PipeReader, PipeWriter) {
        let (to_tower, from_server) = std::io::pipe().unwrap();
        let (to_server, from_tower) = std::io::pipe().unwrap();
        std::thread::spawn(move || {
            let mut reader = BufReader::new(to_server);
            let writer = Arc::new(std::sync::Mutex::new(from_server));
            let send = |writer: &std::sync::Mutex<PipeWriter>, message: Value| {
                let body = message.to_string();
                let mut writer = writer.lock().unwrap();
                write!(writer, "Content-Length: {}\r\n\r\n{body}", body.len()).is_ok()
            };
            let mut options = Value::Null;
            let mut asked = Value::Null;
            while let Some(message) = super::super::client::tests_read(&mut reader) {
                let Some(id) = message.get("id").cloned() else {
                    continue;
                };
                if message.get("method").is_none() {
                    asked = message["result"].clone();
                    continue;
                }
                let result = match message["method"].as_str().unwrap_or_default() {
                    "initialize" => {
                        options = message["params"]["initializationOptions"].clone();
                        json!({ "capabilities": { "semanticTokensProvider": {
                            "legend": { "tokenTypes": ["struct", "macro"], "tokenModifiers": [] },
                        }}})
                    }
                    "textDocument/semanticTokens/full" => {
                        // `Invoice` at 0:7 (struct), only if the settings came both ways
                        let got = options["procMacro"]["enable"] == false
                            && asked[0]["procMacro"]["enable"] == false;
                        json!({ "data": if got { vec![0, 7, 7, 0, 0] } else { vec![] } })
                    }
                    _ => Value::Null,
                };
                let initialize = message["method"] == "initialize";
                if !send(
                    &writer,
                    json!({ "jsonrpc": "2.0", "id": id, "result": result }),
                ) {
                    return;
                }
                if initialize {
                    send(
                        &writer,
                        json!({ "jsonrpc": "2.0", "id": "c1",
                        "method": "workspace/configuration",
                        "params": { "items": [{ "section": "rust-analyzer" }] } }),
                    );
                    send(
                        &writer,
                        json!({ "jsonrpc": "2.0",
                        "method": "experimental/serverStatus",
                        "params": { "health": "ok", "quiescent": false } }),
                    );
                    let writer = writer.clone();
                    std::thread::spawn(move || {
                        std::thread::sleep(reading);
                        send(
                            &writer,
                            json!({ "jsonrpc": "2.0",
                            "method": "experimental/serverStatus",
                            "params": { "health": "ok", "quiescent": true } }),
                        );
                    });
                }
            }
        });
        (to_tower, from_tower)
    }

    #[test]
    fn a_server_that_reads_the_project_gets_the_settings_and_is_asked_when_done() {
        let reading = Duration::from_millis(300);
        let (reader, writer) = reading_server(reading);
        let talk = Talk {
            settings: json!({ "procMacro": { "enable": false } }),
            reports_status: true,
        };
        let started = Instant::now();
        let client = LspClient::connect(reader, writer, Path::new("/work/tower"), &talk).unwrap();

        let tokens = client
            .tokens(Path::new("/work/tower/src/lib.rs"), "struct Invoice;")
            .unwrap();

        assert!(started.elapsed() >= reading);
        assert_eq!(tokens.len(), 1);
        assert_eq!(tokens[0].kind, super::super::client::CodeTokenKind::Type);
    }

    #[test]
    fn switching_off_ends_the_servers_of_that_language() {
        let (pool, _) = pool(None);
        pool.client(PHP, Path::new("/work/shop")).unwrap();

        pool.stop(PHP);

        assert_eq!(pool.running(), 0);
    }
}

/// With the real `PHPantom`: `TOWER_PHPANTOM` names the program, `TOWER_PHP_PROJECT` a
/// project with `src/Line.php` from the probe of spec 0035. Run by hand.
#[test]
#[ignore = "needs the real PHPantom"]
fn the_real_phpantom_colours_and_finds_definitions() {
    let program = PathBuf::from(std::env::var("TOWER_PHPANTOM").unwrap());
    let root = PathBuf::from(std::env::var("TOWER_PHP_PROJECT").unwrap());
    let config = std::env::temp_dir().join("tower-phpantom-settings");
    let starter = pool::ProgramStarter {
        program: Box::new(move |_| Some(program.clone())),
        config_home: config,
    };
    let running = starter.start(PHP, &root).map_err(|_| ()).unwrap();
    let client = &running.client;
    let file = root.join("src/Line.php");
    let text = fs::read_to_string(&file).unwrap();

    let tokens = client.tokens(&file, &text).unwrap();
    let places = client.definitions(&file, &text, 11, 15).unwrap();

    println!("{tokens:#?}\n{places:#?}");
    assert!(tokens.len() > 5);
    assert!(places[0].path.ends_with("src/Invoice.php"));
}

/// With the real `rust-analyzer`: `TOWER_RUST_ANALYZER` names the program,
/// `TOWER_RUST_PROJECT` a cargo project whose `src/main.rs` uses `Invoice` of
/// `src/invoice.rs` in its third line. Needs cargo. Run by hand.
#[test]
#[ignore = "needs the real rust-analyzer and cargo"]
fn the_real_rust_analyzer_colours_and_finds_definitions() {
    let program = PathBuf::from(std::env::var("TOWER_RUST_ANALYZER").unwrap());
    let root = PathBuf::from(std::env::var("TOWER_RUST_PROJECT").unwrap());
    let starter = pool::ProgramStarter {
        program: Box::new(move |_| Some(program.clone())),
        config_home: std::env::temp_dir().join("tower-rust-analyzer-settings"),
    };
    let running = starter.start(RUST, &root).map_err(|_| ()).unwrap();
    let client = &running.client;
    let file = root.join("src/main.rs");
    let text = fs::read_to_string(&file).unwrap();
    let column = u32::try_from(text.lines().nth(2).unwrap().find("Invoice").unwrap()).unwrap();

    let tokens = client.tokens(&file, &text).unwrap();
    let places = client.definitions(&file, &text, 2, column).unwrap();

    println!("{tokens:#?}\n{places:#?}\n{}", client.said());
    assert!(tokens.len() > 3);
    assert!(places[0].path.ends_with("src/invoice.rs"));
}

/// With the real `PHPantom`: `TOWER_PHPANTOM` names the program, `TOWER_PHP_USES_PROJECT` a
/// project whose `src/Reader.php` declares `moveToRootElement` in line 7 and uses it three
/// times. Run by hand.
#[test]
#[ignore = "needs the real PHPantom"]
fn the_real_phpantom_leads_from_a_declaration_to_its_uses() {
    let program = PathBuf::from(std::env::var("TOWER_PHPANTOM").unwrap());
    let root = PathBuf::from(std::env::var("TOWER_PHP_USES_PROJECT").unwrap());
    let starter = pool::ProgramStarter {
        program: Box::new(move |_| Some(program.clone())),
        config_home: std::env::temp_dir().join("tower-phpantom-settings"),
    };
    let running = starter.start(PHP, &root).map_err(|_| ()).unwrap();
    let file = root.join("src/Reader.php");
    let text = fs::read_to_string(&file).unwrap();

    let places = running.client.definitions(&file, &text, 6, 30).unwrap();

    let lines: Vec<u32> = places.iter().map(|place| place.line).collect();
    assert_eq!(lines, [13, 18, 18]);
}

/// With the real `PHPantom` (`TOWER_PHPANTOM` names the program) and a project of its own:
/// what the editor of spec 0045 asks for. Run by hand.
#[test]
#[ignore = "needs the real PHPantom"]
fn the_real_phpantom_completes_and_renames() {
    let folder = Folder::new("editor");
    let programs = folder.programs().join("phpantom-1.1.0");
    fs::create_dir_all(&programs).unwrap();
    fs::copy(
        std::env::var("TOWER_PHPANTOM").unwrap(),
        programs.join("phpantom_lsp"),
    )
    .unwrap();
    let settings = folder.0.join("settings.json");
    fs::write(&settings, r#"{ "enabled": ["php"] }"#).unwrap();
    let servers = LanguageServers::new(folder.programs(), settings);

    let root = folder.0.join("shop");
    let src = root.join("src");
    fs::create_dir_all(&src).unwrap();
    fs::write(
        root.join("composer.json"),
        r#"{ "autoload": { "psr-4": { "App\\": "src/" } } }"#,
    )
    .unwrap();
    let invoice = src.join("Invoice.php");
    let text = "<?php\nnamespace App;\nclass Invoice\n{\n    \
                public function sum(): int { return 1; }\n}\n";
    fs::write(&invoice, text).unwrap();
    let service = src.join("Service.php");
    let using = "<?php\nnamespace App;\nclass Service\n{\n    \
                 public function run(Invoice $i): int { return $i->sum(); }\n    \
                 public function now(): mixed { return new DateTimeImmutable(); }\n}\n";
    fs::write(&service, using).unwrap();
    let code = Code {
        root: &root,
        path: &invoice,
        text,
    };
    let in_service = Code {
        root: &root,
        path: &service,
        text: using,
    };

    let column = |line: usize, name: &str| {
        u32::try_from(using.lines().nth(line).unwrap().find(name).unwrap()).unwrap()
    };
    let completions = servers.completions(&in_service, 4, column(4, "sum()"));
    let before = servers.rename(&code, 4, 21, "total").unwrap();
    // As a session of Claude Code would: without telling anyone.
    fs::write(
        src.join("Report.php"),
        "<?php\nnamespace App;\nclass Report\n{\n    \
         public function all(Invoice $i): int { return $i->sum() + $i->sum(); }\n}\n",
    )
    .unwrap();
    let after = servers.rename(&code, 4, 21, "total").unwrap();
    let class = servers.rename(&code, 2, 7, "Bill").unwrap();
    let variable = servers
        .name_at(&in_service, 4, column(4, "$i)") + 1)
        .unwrap()
        .unwrap();
    let renamed = servers
        .rename(&in_service, 4, column(4, "$i)") + 1, "$bill")
        .unwrap();

    assert!(
        completions
            .items
            .iter()
            .any(|one| one.label.starts_with("sum"))
    );
    let count = |change: &WorkspaceChange| -> usize {
        change.edits.iter().map(|(_, edits)| edits.len()).sum()
    };
    // `DateTimeImmutable` without its `\\` belongs to the namespace, where there is none.
    let problems = servers.problems(&in_service).unwrap();
    assert_eq!(problems[0].range.from_line, 5, "{problems:?}");
    assert_eq!((before.edits.len(), count(&before)), (2, 2));
    assert_eq!((after.edits.len(), count(&after)), (3, 4));
    assert_eq!(class.moves, [(invoice.clone(), src.join("Bill.php"))]);
    // Whether the server counts the sign of a variable in: the edits have to fit the name.
    assert_eq!(variable.name, "$i");
    assert_eq!(count(&renamed), 2);
    for edit in &renamed.edits[0].1 {
        let line = using.lines().nth(edit.range.from_line as usize).unwrap();
        let stretch = edit.range.from_column as usize..edit.range.to_column as usize;
        assert_eq!((&line[stretch], edit.text.as_str()), ("$i", "$bill"));
    }
}

#[test]
fn says_whether_a_file_has_a_language_server_and_why_not() {
    let folder = Folder::new("support");
    let settings = folder.0.join("settings.json");
    let support = |enabled: &str, path: &str| {
        fs::write(&settings, enabled).unwrap();
        LanguageServers::new(folder.programs(), settings.clone()).support(None, Path::new(path))
    };
    let on = r#"{ "enabled": ["php"] }"#;
    let off = r#"{ "enabled": [] }"#;

    assert_eq!(support(on, "/shop/notes.md"), CodeSupport::Unknown);
    assert_eq!(support(off, "/shop/a.php"), CodeSupport::Off);
    // Its program was never loaded.
    assert_eq!(support(on, "/shop/a.php"), CodeSupport::Incomplete);

    let programs = folder.programs().join("phpantom-1.1.0");
    fs::create_dir_all(&programs).unwrap();
    fs::write(programs.join("phpantom_lsp"), "").unwrap();
    assert_eq!(support(on, "/shop/a.php"), CodeSupport::Ready);
    assert_eq!(support(off, "/shop/a.php"), CodeSupport::Off);
}

#[test]
fn asking_without_a_running_language_server_is_no_answer_instead_of_no_name() {
    let folder = Folder::new("nobody");
    let settings = folder.0.join("settings.json");
    let servers = LanguageServers::new(folder.programs(), settings);
    let code = Code {
        root: Path::new("/shop"),
        path: Path::new("/shop/a.php"),
        text: "<?php\n",
    };

    assert_eq!(servers.name_at(&code, 0, 0), Err(ClientError::Gone));
    assert_eq!(servers.rename(&code, 0, 0, "b"), Err(ClientError::Gone));
    assert_eq!(
        servers.completions(&code, 0, 0),
        editing::CodeCompletions::default()
    );
}

/// With the real `rust-analyzer` (`TOWER_RUST_ANALYZER` names the program) and a project of
/// its own: what the editor of spec 0045 asks for. Needs cargo. Run by hand.
#[test]
#[ignore = "needs the real rust-analyzer and cargo"]
#[allow(clippy::too_many_lines)]
fn the_real_rust_analyzer_completes_and_renames() {
    let folder = Folder::new("editor-rust");
    let programs = folder.programs().join("rust-analyzer-2026-12-14");
    fs::create_dir_all(&programs).unwrap();
    fs::copy(
        std::env::var("TOWER_RUST_ANALYZER").unwrap(),
        programs.join("rust-analyzer"),
    )
    .unwrap();
    let settings = folder.0.join("settings.json");
    fs::write(&settings, r#"{ "enabled": ["rust"] }"#).unwrap();
    let servers = LanguageServers::new(folder.programs(), settings);

    let root = folder.0.join("shop");
    let src = root.join("src");
    fs::create_dir_all(src.join("shapes")).unwrap();
    let write = |path: &str, text: &str| fs::write(root.join(path), text).unwrap();
    write(
        "Cargo.toml",
        "[package]\nname = \"shop\"\nversion = \"0.1.0\"\nedition = \"2024\"\n",
    );
    write(
        "src/shapes.rs",
        "pub mod round;\npub struct Square {\n    pub size: u32,\n}\n\
         impl Square {\n    pub fn area(&self, factor: u32) -> u32 { self.size * factor }\n}\n",
    );
    write(
        "src/shapes/round.rs",
        "pub fn first() -> crate::shapes::Square { todo!() }\n",
    );
    let text = "mod report;\nmod shapes;\n\nstruct Bill<'a>(&'a str);\n\n\
                fn make(size: u32) -> shapes::Square {\n    shapes::Square { size }\n}\n\n\
                fn main() {\n    let one = make(2);\n    one.area(3);\n    one.ar;\n    \
                let two = Squ;\n}\n";
    write("src/main.rs", text);
    let main = src.join("main.rs");
    let code = Code {
        root: &root,
        path: &main,
        text,
    };

    let method = loop {
        // As long as the project is read there is nothing.
        let found = servers.completions(&code, 12, 10);
        if servers.support(Some(&root), &main) == CodeSupport::Ready {
            break if found.items.is_empty() {
                servers.completions(&code, 12, 10)
            } else {
                found
            };
        }
        thread::sleep(Duration::from_millis(100));
    };
    let import = servers.completions(&code, 13, 17);
    // As a session of Claude Code would: without telling anyone.
    write(
        "src/report.rs",
        "pub fn all(one: crate::shapes::Square) -> u32 { one.area(1) + one.area(2) }\n",
    );
    let after = servers.rename(&code, 11, 9, "surface").unwrap();
    let field = servers.rename(&code, 5, 9, "width").unwrap();
    let module = servers.rename(&code, 1, 5, "forms").unwrap();
    let lifetime = servers.name_at(&code, 3, 13).unwrap().unwrap();
    let lifetimes = servers.rename(&code, 3, 13, "'b").unwrap();
    let foreign = servers.rename(&code, 5, 15, "u64");

    let named = |found: &editing::CodeCompletions, name: &str| {
        let mut items = found.items.iter();
        items.find(|one| one.filter == name).unwrap().clone()
    };
    let area = named(&method, "area");
    assert_eq!(
        (area.insert.as_str(), area.snippet),
        ("area(${1:factor})$0", true)
    );
    let square = named(&import, "Square");
    let info = servers.completion_info(&root, &main, &square.raw);
    assert!(
        info.edits[0].text.contains("use crate::shapes::Square;"),
        "{info:?}"
    );

    let count = |change: &WorkspaceChange| -> usize {
        change.edits.iter().map(|(_, edits)| edits.len()).sum()
    };
    // Names nobody knows are left to `cargo check`, which does not run; wrong types are not.
    let mistyped = text.replace("one.ar;", "let _: u32 = \"a\";");
    let typed = Code {
        text: &mistyped,
        ..code
    };
    let problems = servers.problems(&typed).unwrap();
    assert!(
        problems.iter().any(|one| one.range.from_line == 12),
        "{problems:?}"
    );
    assert_eq!((after.edits.len(), count(&after)), (3, 4));
    // `Square { size }` becomes `Square { size: width }`.
    assert!(field.edits[0].1.iter().any(|edit| edit.text == ": width"));
    assert_eq!(
        module.moves,
        [
            (src.join("shapes.rs"), src.join("forms.rs")),
            (src.join("shapes"), src.join("forms")),
        ]
    );
    assert_eq!(lifetime.name, "'a");
    assert_eq!(count(&lifetimes), 2);
    assert!(matches!(foreign, Err(ClientError::Refused(_))));
}
