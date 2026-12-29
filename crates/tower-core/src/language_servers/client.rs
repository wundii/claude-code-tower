//! Talks to one language server over the Language Server Protocol (spec 0035, L2): framed
//! JSON-RPC over its stdin and stdout. Tower only asks; it never lets the server change a
//! file. What the server proposes for the editor, Tower writes itself (spec 0045).

use std::collections::{HashMap, VecDeque};
use std::fmt::Write as _;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{Sender, channel};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::{Value, json};
use specta::Type;

use super::disk::{Change, ProjectFiles};

/// How long an answer may take before Tower gives up on it.
const ANSWER_TIME: Duration = Duration::from_secs(10);
/// How long the server may take to start.
const START_TIME: Duration = Duration::from_secs(30);
/// How long Tower waits for a server that reads the project before it asks anyway.
const READ_TIME: Duration = Duration::from_secs(90);
/// How often Tower asks again when the server gave up on a question because a file changed
/// meanwhile, and how long it waits before.
const CHANGED_TRIES: u32 = 20;
const CHANGED_PAUSE: Duration = Duration::from_millis(100);
/// The errors `ContentModified` and `ServerCancelled` of the protocol.
const CHANGED_ERRORS: [i64; 2] = [-32801, -32802];
/// How many lines of what the server wrote to stderr Tower keeps.
const KEPT_LINES: usize = 20;

/// What a name in the code is, as far as the colours go (spec 0035, F1).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum CodeTokenKind {
    /// A class, interface, enum, trait or other type.
    Type,
    /// A method or function.
    Function,
    /// A property, parameter or variable.
    Variable,
    /// A constant or a case of an enum.
    Constant,
}

/// A name in a file with what it is. Lines and columns count from 0, columns in UTF-16
/// units like in the protocol.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CodeToken {
    pub line: u32,
    pub column: u32,
    pub length: u32,
    pub kind: CodeTokenKind,
    /// Marked as deprecated.
    pub deprecated: bool,
}

/// Where a name is defined or used. Lines and columns count from 0, columns in UTF-16 units.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CodePlace {
    pub path: String,
    pub line: u32,
    pub column: u32,
    /// The text of that line, without the spaces around it; empty until it is read.
    pub line_text: String,
}

/// Why the server gave no answer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ClientError {
    /// It is not running any more.
    Gone,
    /// It took too long.
    Late,
    /// It gave up because a file changed while it worked on the answer.
    Changed,
    /// It answered with an error.
    Refused(String),
}

type Waiting = Arc<Mutex<HashMap<u64, Sender<Result<Value, ClientError>>>>>;

/// Whether the server has read the project, with a way to wait for it.
type Quiet = Arc<(Mutex<bool>, Condvar)>;

/// How Tower talks to one kind of server.
#[derive(Debug, Clone, Default)]
pub struct Talk {
    /// Tower's settings: sent with `initialize` and as answer to `workspace/configuration`.
    pub settings: Value,
    /// The server says when it has read the project (`experimental/serverStatus`).
    pub reports_status: bool,
}

/// The names the server gives its token types and modifiers.
#[derive(Debug, Default)]
struct Legend {
    types: Vec<String>,
    modifiers: Vec<String>,
}

/// A connection to a language server.
pub struct LspClient {
    writer: Arc<Mutex<Box<dyn Write + Send>>>,
    waiting: Waiting,
    next_id: AtomicU64,
    alive: Arc<AtomicBool>,
    legend: Legend,
    /// The files told to the server, with the version and the text they had.
    opened: Mutex<HashMap<String, (i32, String)>>,
    /// The last lines the server wrote to stderr.
    said: Arc<Mutex<VecDeque<String>>>,
    quiet: Quiet,
    started: Instant,
    /// It reads the files by itself, some time after it is told of a change.
    reads_later: bool,
    /// The files of the project as the server knows them.
    files: Mutex<ProjectFiles>,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

impl LspClient {
    /// Connects over a reader and a writer and starts the server for `root`.
    ///
    /// # Errors
    ///
    /// Fails if the server does not answer `initialize`.
    pub fn connect(
        reader: impl Read + Send + 'static,
        writer: impl Write + Send + 'static,
        root: &Path,
        talk: &Talk,
    ) -> Result<Self, ClientError> {
        let writer: Arc<Mutex<Box<dyn Write + Send>>> = Arc::new(Mutex::new(Box::new(writer)));
        let waiting: Waiting = Arc::default();
        let alive = Arc::new(AtomicBool::new(true));
        let quiet: Quiet = Arc::new((Mutex::new(!talk.reports_status), Condvar::new()));
        {
            let talking = Talking {
                writer: writer.clone(),
                waiting: waiting.clone(),
                alive: alive.clone(),
                quiet: quiet.clone(),
                settings: talk.settings.clone(),
            };
            thread::spawn(move || read_messages(reader, &talking));
        }

        let mut client = Self {
            writer,
            waiting,
            next_id: AtomicU64::new(1),
            alive,
            legend: Legend::default(),
            opened: Mutex::default(),
            said: Arc::default(),
            quiet,
            started: Instant::now(),
            reads_later: talk.reports_status,
            files: Mutex::default(),
        };
        let root_uri = uri_of(root);
        let answer = client.request_within(
            "initialize",
            &json!({
                "processId": std::process::id(),
                "clientInfo": { "name": "Tower" },
                "rootUri": root_uri,
                "workspaceFolders": [{ "uri": root_uri, "name": "project" }],
                "initializationOptions": talk.settings,
                "capabilities": {
                    "experimental": { "serverStatusNotification": talk.reports_status },
                    "textDocument": {
                        "semanticTokens": {
                            "requests": { "full": true },
                            "tokenTypes": TOKEN_TYPES,
                            "tokenModifiers": ["declaration", "static", "readonly", "deprecated",
                                "abstract", "definition", "defaultLibrary"],
                            "formats": ["relative"],
                        },
                        "definition": { "linkSupport": true },
                        "references": {},
                        "completion": { "completionItem": {
                            "snippetSupport": true,
                            "documentationFormat": ["markdown", "plaintext"],
                            "resolveSupport": {
                                "properties": ["documentation", "additionalTextEdits"],
                            },
                        } },
                        "rename": { "prepareSupport": true },
                        // With this a server waits to be asked instead of telling by itself.
                        "diagnostic": {},
                    },
                    "workspace": { "workspaceEdit": {
                        "documentChanges": true,
                        "resourceOperations": ["rename"],
                    } },
                },
            }),
            START_TIME,
        )?;
        let legend = &answer["capabilities"]["semanticTokensProvider"]["legend"];
        client.legend = Legend {
            types: strings(&legend["tokenTypes"]),
            modifiers: strings(&legend["tokenModifiers"]),
        };
        client.notify("initialized", &json!({}))?;
        Ok(client)
    }

    /// Keeps what the server writes to stderr, the last lines of it.
    pub fn listen_to(&self, errors: impl Read + Send + 'static) {
        let said = self.said.clone();
        thread::spawn(move || {
            for line in BufReader::new(errors).lines().map_while(Result::ok) {
                let mut said = lock(&said);
                if said.len() == KEPT_LINES {
                    said.pop_front();
                }
                said.push_back(line);
            }
        });
    }

    pub fn is_alive(&self) -> bool {
        self.alive.load(Ordering::SeqCst)
    }

    /// The last lines the server wrote to stderr.
    pub fn said(&self) -> String {
        lock(&self.said)
            .iter()
            .cloned()
            .collect::<Vec<_>>()
            .join("\n")
    }

    /// The colours of the names in a file whose text is `text`.
    ///
    /// # Errors
    ///
    /// Fails if the server is gone, late or refuses.
    pub fn tokens(&self, path: &Path, text: &str) -> Result<Vec<CodeToken>, ClientError> {
        self.wait_until_read();
        let uri = self.open(path, text)?;
        let answer = self.request(
            "textDocument/semanticTokens/full",
            &json!({ "textDocument": { "uri": uri } }),
        )?;
        Ok(self.decode(&answer["data"]))
    }

    /// Where the name at a place of a file is defined: only places in files. Is the place
    /// its definition already, where it is used instead (spec 0035, S6).
    ///
    /// # Errors
    ///
    /// Fails if the server is gone, late or refuses.
    pub fn definitions(
        &self,
        path: &Path,
        text: &str,
        line: u32,
        column: u32,
    ) -> Result<Vec<CodePlace>, ClientError> {
        self.wait_until_read();
        let uri = self.open(path, text)?;
        let position = json!({ "line": line, "character": column });
        let answer = self.request(
            "textDocument/definition",
            &json!({ "textDocument": { "uri": uri }, "position": position }),
        )?;
        if !is_itself(&answer, &uri, line, column) {
            return Ok(places(&answer));
        }
        let uses = self.request(
            "textDocument/references",
            &json!({
                "textDocument": { "uri": uri },
                "position": position,
                "context": { "includeDeclaration": false },
            }),
        )?;
        Ok(places(&uses))
    }

    /// Asks something about a file whose text is `text`, which may not be saved yet. The
    /// parameters get the file added.
    ///
    /// # Errors
    ///
    /// Fails if the server is gone, late or refuses.
    pub fn ask(
        &self,
        path: &Path,
        text: &str,
        method: &str,
        mut params: Value,
    ) -> Result<Value, ClientError> {
        self.wait_until_read();
        let uri = self.open(path, text)?;
        params["textDocument"] = json!({ "uri": uri });
        self.request(method, &params)
    }

    /// Asks something that belongs to no file, like more about an item it gave before.
    ///
    /// # Errors
    ///
    /// Fails if the server is gone, late or refuses.
    pub fn ask_plainly(&self, method: &str, params: &Value) -> Result<Value, ClientError> {
        self.request(method, params)
    }

    /// Remembers how the files of the project are on the disk, to find out later what
    /// changed without the server knowing.
    pub fn remember_files(&self, files: ProjectFiles) {
        *lock(&self.files) = files;
    }

    /// Tells the server which files came, changed or went since the last time, and the text
    /// the files it was told before have now. `true` if there was something to tell.
    ///
    /// # Errors
    ///
    /// Fails if the server is gone.
    pub fn catch_up(&self, now: ProjectFiles) -> Result<bool, ClientError> {
        let changes = {
            let mut files = lock(&self.files);
            let changes = files.changes_to(&now);
            *files = now;
            changes
        };
        let known: Vec<String> = lock(&self.opened).keys().cloned().collect();
        for uri in known {
            let Some(path) = path_of(&uri) else { continue };
            if let Ok(text) = std::fs::read_to_string(&path) {
                self.open(&path, &text)?;
            } else {
                self.close(&uri)?;
            }
        }
        if changes.is_empty() {
            return Ok(false);
        }
        if self.reads_later {
            self.show_texts(&changes)?;
        }
        let changes: Vec<Value> = changes
            .into_iter()
            .map(|(path, change)| json!({ "uri": uri_of(&path), "type": change as u8 }))
            .collect();
        self.notify(
            "workspace/didChangeWatchedFiles",
            &json!({ "changes": changes }),
        )?;
        Ok(true)
    }

    /// Opens and closes files that came or changed: the server knows their text at once and
    /// not only when it gets to reading them.
    fn show_texts(&self, changes: &[(PathBuf, Change)]) -> Result<(), ClientError> {
        for (path, change) in changes {
            let uri = uri_of(path);
            if *change == Change::Deleted || lock(&self.opened).contains_key(&uri) {
                continue;
            }
            let Ok(text) = std::fs::read_to_string(path) else {
                continue;
            };
            self.open(path, &text)?;
            self.close(&uri)?;
        }
        Ok(())
    }

    fn close(&self, uri: &str) -> Result<(), ClientError> {
        lock(&self.opened).remove(uri);
        self.notify(
            "textDocument/didClose",
            &json!({ "textDocument": { "uri": uri } }),
        )
    }

    /// Whether the server still reads the project, so that a question would have to wait.
    pub fn is_reading(&self) -> bool {
        !*lock(&self.quiet.0) && self.is_alive() && self.started.elapsed() < READ_TIME
    }

    /// Waits, up to a limit, until the server has read the project. Asked before, it would
    /// colour only part of the names.
    fn wait_until_read(&self) {
        let (quiet, changed) = &*self.quiet;
        let quiet = lock(quiet);
        let _ = changed
            .wait_timeout_while(quiet, READ_TIME, |quiet| !*quiet && self.is_alive())
            .unwrap_or_else(PoisonError::into_inner);
    }

    /// Tells the server the text of a file, once and again when it changed.
    fn open(&self, path: &Path, text: &str) -> Result<String, ClientError> {
        let uri = uri_of(path);
        let mut opened = lock(&self.opened);
        match opened.get_mut(&uri) {
            Some((_, known)) if known == text => {}
            Some((version, known)) => {
                *version += 1;
                *known = text.to_string();
                self.notify(
                    "textDocument/didChange",
                    &json!({
                        "textDocument": { "uri": uri, "version": *version },
                        "contentChanges": [{ "text": text }],
                    }),
                )?;
            }
            None => {
                self.notify(
                    "textDocument/didOpen",
                    &json!({
                        "textDocument": {
                            "uri": uri,
                            "languageId": language_of(path),
                            "version": 1,
                            "text": text,
                        },
                    }),
                )?;
                opened.insert(uri.clone(), (1, text.to_string()));
            }
        }
        Ok(uri)
    }

    /// Asks the server to end, without waiting for it.
    pub fn shut_down(&self) {
        if self.is_alive() {
            let _ = self.notify("exit", &Value::Null);
        }
    }

    fn decode(&self, data: &Value) -> Vec<CodeToken> {
        let numbers: Vec<u32> = data.as_array().map_or_else(Vec::new, |numbers| {
            numbers
                .iter()
                .filter_map(|number| number.as_u64().and_then(|n| u32::try_from(n).ok()))
                .collect()
        });
        let deprecated = self
            .legend
            .modifiers
            .iter()
            .position(|name| name == "deprecated")
            .and_then(|bit| u32::try_from(bit).ok());

        let (mut line, mut column) = (0, 0);
        let mut tokens = Vec::new();
        for [delta_line, delta_column, length, kind, modifiers] in numbers.as_chunks::<5>().0 {
            if *delta_line > 0 {
                line += delta_line;
                column = *delta_column;
            } else {
                column += delta_column;
            }
            let name = usize::try_from(*kind)
                .ok()
                .and_then(|kind| self.legend.types.get(kind));
            let Some(kind) = name.and_then(|name| kind_of(name)) else {
                continue;
            };
            tokens.push(CodeToken {
                line,
                column,
                length: *length,
                kind,
                deprecated: deprecated.is_some_and(|bit| modifiers & (1 << bit) != 0),
            });
        }
        tokens
    }

    fn request(&self, method: &str, params: &Value) -> Result<Value, ClientError> {
        for _ in 0..CHANGED_TRIES {
            match self.request_within(method, params, ANSWER_TIME) {
                Err(ClientError::Changed) => thread::sleep(CHANGED_PAUSE),
                answer => return answer,
            }
        }
        Err(ClientError::Late)
    }

    fn request_within(
        &self,
        method: &str,
        params: &Value,
        time: Duration,
    ) -> Result<Value, ClientError> {
        if !self.is_alive() {
            return Err(ClientError::Gone);
        }
        let id = self.next_id.fetch_add(1, Ordering::SeqCst);
        let (answer, answered) = channel();
        lock(&self.waiting).insert(id, answer);
        let sent = write_message(
            &self.writer,
            &json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params }),
        );
        if sent.is_err() {
            lock(&self.waiting).remove(&id);
            return Err(ClientError::Gone);
        }
        let result = answered
            .recv_timeout(time)
            .unwrap_or(Err(ClientError::Late));
        lock(&self.waiting).remove(&id);
        result
    }

    fn notify(&self, method: &str, params: &Value) -> Result<(), ClientError> {
        write_message(
            &self.writer,
            &json!({ "jsonrpc": "2.0", "method": method, "params": params }),
        )
        .map_err(|()| ClientError::Gone)
    }
}

/// The token types Tower knows how to colour, offered to the server.
const TOKEN_TYPES: [&str; 15] = [
    "namespace",
    "class",
    "interface",
    "enum",
    "type",
    "typeParameter",
    "parameter",
    "variable",
    "property",
    "function",
    "method",
    "enumMember",
    "struct",
    "trait",
    "constant",
];

/// What a token type of the protocol is for the colours (spec 0035, F1). Keywords, strings,
/// comments and numbers stay with highlight.js.
fn kind_of(name: &str) -> Option<CodeTokenKind> {
    match name {
        "class" | "interface" | "enum" | "type" | "typeParameter" | "struct" | "trait"
        | "union" | "typeAlias" | "builtinType" | "selfTypeKeyword" => Some(CodeTokenKind::Type),
        "function" | "method" | "macro" => Some(CodeTokenKind::Function),
        "parameter" | "variable" | "property" => Some(CodeTokenKind::Variable),
        "enumMember" | "constant" | "const" | "static" | "constParameter" => {
            Some(CodeTokenKind::Constant)
        }
        _ => None,
    }
}

fn language_of(path: &Path) -> &'static str {
    match path.extension().and_then(|ending| ending.to_str()) {
        Some("php") => "php",
        Some("rs") => "rust",
        _ => "plaintext",
    }
}

fn strings(value: &Value) -> Vec<String> {
    value.as_array().map_or_else(Vec::new, |items| {
        items
            .iter()
            .filter_map(|item| item.as_str().map(str::to_string))
            .collect()
    })
}

/// The items of an answer to `textDocument/definition` or `textDocument/references`: one
/// location, a list of them, or a list of links; each with its address and range.
fn items(answer: &Value) -> Vec<(&Value, &Value)> {
    let items: Vec<&Value> = match answer {
        Value::Array(items) => items.iter().collect(),
        Value::Null => Vec::new(),
        one => vec![one],
    };
    items
        .into_iter()
        .map(|item| match item.get("targetUri") {
            Some(uri) => (uri, &item["targetSelectionRange"]),
            None => (&item["uri"], &item["range"]),
        })
        .collect()
}

/// Whether the answer names only the place that was asked about: the name is its own
/// definition, as on `function moveToRootElement(…)`.
fn is_itself(answer: &Value, uri: &str, line: u32, column: u32) -> bool {
    let point = |at: &Value| {
        Some((
            u32::try_from(at["line"].as_u64()?).ok()?,
            u32::try_from(at["character"].as_u64()?).ok()?,
        ))
    };
    let found = items(answer);
    !found.is_empty()
        && found.iter().all(|(address, range)| {
            address.as_str() == Some(uri)
                && point(&range["start"]).is_some_and(|start| start <= (line, column))
                && point(&range["end"]).is_some_and(|end| (line, column) <= end)
        })
}

/// The places of an answer: only places in files.
fn places(answer: &Value) -> Vec<CodePlace> {
    items(answer)
        .into_iter()
        .filter_map(|(uri, range)| {
            let path = path_of(uri.as_str()?)?;
            let start = &range["start"];
            Some(CodePlace {
                path: path.to_string_lossy().into_owned(),
                line: u32::try_from(start["line"].as_u64()?).ok()?,
                column: u32::try_from(start["character"].as_u64()?).ok()?,
                line_text: String::new(),
            })
        })
        .collect()
}

/// A `file://` address for a path, with everything but the safe characters escaped.
pub fn uri_of(path: &Path) -> String {
    let mut uri = String::from("file://");
    for byte in path.to_string_lossy().bytes() {
        if byte.is_ascii_alphanumeric() || b"/-._~".contains(&byte) {
            uri.push(char::from(byte));
        } else {
            let _ = write!(uri, "%{byte:02X}");
        }
    }
    uri
}

/// The path of a `file://` address; `None` for any other.
pub fn path_of(uri: &str) -> Option<PathBuf> {
    let escaped = uri.strip_prefix("file://")?;
    let bytes = escaped.as_bytes();
    let mut path = Vec::with_capacity(bytes.len());
    let mut at = 0;
    while at < bytes.len() {
        if bytes[at] == b'%' && at + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[at + 1..at + 3]).ok()?;
            path.push(u8::from_str_radix(hex, 16).ok()?);
            at += 3;
        } else {
            path.push(bytes[at]);
            at += 1;
        }
    }
    Some(PathBuf::from(String::from_utf8(path).ok()?))
}

fn write_message(writer: &Mutex<Box<dyn Write + Send>>, message: &Value) -> Result<(), ()> {
    let body = message.to_string();
    let mut writer = lock(writer);
    write!(writer, "Content-Length: {}\r\n\r\n{body}", body.len()).map_err(|_| ())?;
    writer.flush().map_err(|_| ())
}

/// What the reading thread shares with the client.
struct Talking {
    writer: Arc<Mutex<Box<dyn Write + Send>>>,
    waiting: Waiting,
    alive: Arc<AtomicBool>,
    quiet: Quiet,
    settings: Value,
}

/// Reads what the server sends until it is gone: answers go to who waits for them,
/// requests of the server get a plain answer, of the notifications only the status counts.
fn read_messages(reader: impl Read, talking: &Talking) {
    let Talking {
        writer,
        waiting,
        alive,
        quiet,
        settings,
    } = talking;
    let mut reader = BufReader::new(reader);
    while let Some(message) = read_message(&mut reader) {
        let id = message.get("id").cloned();
        let method = message.get("method").and_then(Value::as_str);
        match (id, method) {
            (Some(id), Some(method)) => {
                let result = if method == "workspace/configuration" {
                    let asked = message["params"]["items"].as_array().map_or(0, Vec::len);
                    Value::Array(vec![settings.clone(); asked])
                } else {
                    Value::Null
                };
                let _ = write_message(
                    writer,
                    &json!({ "jsonrpc": "2.0", "id": id, "result": result }),
                );
            }
            (Some(id), None) => {
                let Some(id) = id.as_u64() else { continue };
                let Some(answer) = lock(waiting).remove(&id) else {
                    continue;
                };
                let result = match message.get("error") {
                    Some(error)
                        if error["code"]
                            .as_i64()
                            .is_some_and(|code| CHANGED_ERRORS.contains(&code)) =>
                    {
                        Err(ClientError::Changed)
                    }
                    Some(error) => Err(ClientError::Refused(
                        error["message"].as_str().unwrap_or_default().to_string(),
                    )),
                    None => Ok(message.get("result").cloned().unwrap_or(Value::Null)),
                };
                let _ = answer.send(result);
            }
            (None, Some("experimental/serverStatus")) => {
                let (read, changed) = &**quiet;
                *lock(read) = message["params"]["quiescent"].as_bool().unwrap_or(true);
                changed.notify_all();
            }
            _ => {}
        }
    }
    alive.store(false, Ordering::SeqCst);
    quiet.1.notify_all();
    for (_, answer) in lock(waiting).drain() {
        let _ = answer.send(Err(ClientError::Gone));
    }
}

/// One framed message, or `None` once the stream ends or makes no sense.
fn read_message(reader: &mut impl BufRead) -> Option<Value> {
    let mut length = None;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line).ok()? == 0 {
            return None;
        }
        let line = line.trim_end();
        if line.is_empty() {
            break;
        }
        if let Some((name, value)) = line.split_once(':')
            && name.trim().eq_ignore_ascii_case("content-length")
        {
            length = value.trim().parse::<usize>().ok();
        }
    }
    let mut body = vec![0; length?];
    reader.read_exact(&mut body).ok()?;
    serde_json::from_slice(&body).ok()
}

/// Reads one framed message, for the fake servers of the tests.
#[cfg(test)]
pub fn tests_read(reader: &mut impl BufRead) -> Option<Value> {
    read_message(reader)
}
