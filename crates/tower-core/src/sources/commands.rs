//! Which files a Bash command line downloaded or made out of other files (spec 0029, QE2 to
//! QE5). Read from the text of the command and what it printed, nothing is run: Claude Code
//! names no file a command writes outside the repository.
//!
//! This is not a shell. It follows `cd`, variables set in the same command line (as text or
//! from `mktemp`, whose result the command printed) and `for` loops over words that are
//! written out. Whatever it cannot read for certain is left out.

use std::collections::HashMap;
use std::path::{Component, Path, PathBuf};

use crate::timeline::shell::{self, SimpleCommand};

/// What one program of a command line made.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Step {
    /// The program, like `curl`.
    pub program: String,
    pub made: Vec<Made>,
}

/// One thing a program made, and what it made it from.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Made {
    pub output: Output,
    pub from: From,
}

/// Where what a program made lies.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Output {
    File(PathBuf),
    /// `to` itself, or `to/name` if `to` is a folder: a copy whose target was named so.
    FileOrInFolder {
        to: PathBuf,
        name: String,
    },
    /// Every file the PDF holds, written into the folder under its own name.
    EmbeddedIn {
        folder: PathBuf,
        pdf: PathBuf,
    },
    /// The files whose names start with the name of this path and a `-`, in its folder, like
    /// the pages `pdftoppm` writes.
    Prefixed(PathBuf),
}

/// What something was made from.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum From {
    Address(String),
    File(PathBuf),
}

/// What a command line needs around it to be read.
pub(crate) struct Surroundings<'a> {
    /// The folder the command line starts in.
    pub folder: &'a Path,
    pub home: Option<&'a Path>,
    /// What the command line printed.
    pub output: &'a str,
}

/// The template `mktemp` takes when it is given none.
const MKTEMP_TEMPLATE: &str = "/tmp/tmp.XXXXXXXXXX";

/// Words that begin a part of a compound command and are no program.
const KEYWORDS: [&str; 9] = [
    "do", "then", "else", "elif", "if", "while", "until", "{", "!",
];
/// Programs that run the command after them.
const RUNNERS: [&str; 6] = ["sudo", "time", "nice", "command", "exec", "env"];

/// The steps of a command line, in the order its commands stand.
pub(crate) fn steps(command_line: &str, surroundings: &Surroundings) -> Vec<Step> {
    let mut shell = Shell {
        folder: Some(surroundings.folder.to_path_buf()),
        home: surroundings.home.map(Path::to_path_buf),
        variables: HashMap::new(),
        printed: surroundings.output.lines().map(str::trim).collect(),
        taken: Vec::new(),
        steps: Vec::new(),
    };

    let commands = shell::commands(command_line);
    let mut position = 0;
    while position < commands.len() {
        position = shell.run(&commands, position);
    }

    shell.steps
}

struct Shell<'a> {
    /// The folder commands run in. `None` after a `cd` that could not be read.
    folder: Option<PathBuf>,
    home: Option<PathBuf>,
    /// Variables whose value is known.
    variables: HashMap<String, String>,
    /// The lines the command line printed, for what `mktemp` made.
    printed: Vec<&'a str>,
    /// The printed lines already taken for a `mktemp`.
    taken: Vec<usize>,
    steps: Vec<Step>,
}

impl Shell<'_> {
    /// Runs the command at `position` and returns the position of the next one.
    fn run(&mut self, commands: &[SimpleCommand], position: usize) -> usize {
        let command = &commands[position];
        if command.words.first().is_some_and(|word| word == "for") {
            return self.run_loop(commands, position);
        }

        self.run_simple(command);
        position + 1
    }

    /// Runs the body of a `for` loop once for each of its words. A loop over words that are
    /// not known, or one with another loop in it, is skipped.
    fn run_loop(&mut self, commands: &[SimpleCommand], position: usize) -> usize {
        let head = &commands[position].words;
        let end = commands[position + 1..]
            .iter()
            .position(|command| command.words.first().is_some_and(|word| word == "done"))
            .map_or(commands.len(), |offset| position + 1 + offset);
        let body = &commands[position + 1..end];

        let (Some(name), Some("in")) = (head.get(1), head.get(2).map(String::as_str)) else {
            return end + 1;
        };
        let values: Option<Vec<String>> = head[3..].iter().map(|word| self.expand(word)).collect();
        let nested = body
            .iter()
            .any(|command| command.words.iter().any(|word| word == "for"));
        let Some(values) = values.filter(|_| !nested) else {
            return end + 1;
        };

        for value in values {
            self.variables.insert(name.clone(), value);
            for command in body {
                self.run_simple(command);
            }
        }
        self.variables.remove(name);

        end + 1
    }

    fn run_simple(&mut self, command: &SimpleCommand) {
        let mut words: &[String] = &command.words;
        while let Some(first) = words.first()
            && KEYWORDS.contains(&first.as_str())
        {
            words = &words[1..];
        }

        let assignments = words.iter().take_while(|word| is_assignment(word)).count();
        if assignments == words.len() {
            for word in words {
                self.assign(word);
            }
            return;
        }
        if matches!(
            words.first().map(String::as_str),
            Some("export" | "local" | "declare")
        ) {
            for word in words[1..].iter().filter(|word| is_assignment(word)) {
                self.assign(word);
            }
            return;
        }

        let words = without_runners(&words[assignments..]);
        let Some(program) = words.first().map(|word| program_name(word)) else {
            return;
        };
        let arguments = &words[1..];
        if program == "cd" {
            self.change_folder(arguments);
            return;
        }

        let made = self.made_by(&program, arguments, &command.written_to);
        if !made.is_empty() {
            self.steps.push(Step { program, made });
        }
    }

    fn made_by(&self, program: &str, arguments: &[String], written_to: &[String]) -> Vec<Made> {
        match program {
            "curl" => self.curl(arguments, written_to),
            "wget" => self.wget(arguments),
            "pdfdetach" => self.pdfdetach(arguments),
            "pdftotext" => self.pdftotext(arguments),
            "pdftoppm" | "pdftocairo" | "pdfimages" => self.pdf_pages(arguments),
            "tesseract" => self.tesseract(arguments),
            "unzip" => self.unzip(arguments),
            "cp" | "mv" => self.copy(arguments),
            _ => Vec::new(),
        }
    }

    fn assign(&mut self, word: &str) {
        let Some((name, value)) = word.split_once('=') else {
            return;
        };

        let known = if value.starts_with("$(") && value.contains("mktemp") {
            self.made_by_mktemp(value)
        } else {
            self.expand(value)
        };
        match known {
            Some(value) => self.variables.insert(name.to_string(), value),
            None => self.variables.remove(name),
        };
    }

    /// What `$(mktemp …)` stood for: the first line the command line printed that fits the
    /// template and was not taken before.
    fn made_by_mktemp(&mut self, substitution: &str) -> Option<String> {
        let inner = substitution.strip_prefix("$(")?.strip_suffix(')')?;
        let words = shell::simple_commands(inner).into_iter().next()?;
        let template = pieces(&words[1..], Style::Clusters, "p", &["--suffix"])
            .into_iter()
            .find_map(|piece| match piece {
                Piece::Positional(word) => Some(word),
                Piece::Option { .. } => None,
            })
            .unwrap_or_else(|| MKTEMP_TEMPLATE.to_string());

        // Where the template is taken from depends on options; its name is enough to know
        // the printed line by.
        let name = template.rsplit('/').next().unwrap_or(&template);
        let (before, after) = name.split_once("XXX")?;
        let after = after.trim_start_matches('X');
        let found = self.printed.iter().enumerate().position(|(index, line)| {
            let printed_name = line.rsplit('/').next().unwrap_or(line);
            !self.taken.contains(&index)
                && line.starts_with('/')
                && printed_name.len() == name.len()
                && printed_name.starts_with(before)
                && printed_name.ends_with(after)
        })?;
        self.taken.push(found);

        Some(self.printed[found].to_string())
    }

    fn change_folder(&mut self, arguments: &[String]) {
        self.folder = match arguments.first() {
            Some(target) => self.path(target),
            None => self.home.clone(),
        };
    }

    /// The word with what `~` and the known variables stand for. `None` if a part of it is
    /// not known: another variable, a command substitution or backticks.
    fn expand(&self, word: &str) -> Option<String> {
        let mut text = match word.strip_prefix('~') {
            Some(rest) if rest.is_empty() || rest.starts_with('/') => {
                format!("{}{rest}", self.home.as_ref()?.display())
            }
            _ => word.to_string(),
        };

        for (name, value) in &self.variables {
            text = text
                .replace(&format!("${{{name}}}"), value)
                .replace(&format!("${name}"), value);
        }
        // A `$` before something else than a letter, like the `$` of a price, is no variable.
        let unknown = text.contains('`')
            || text
                .char_indices()
                .any(|(index, character)| character == '$' && starts_a_name(&text[index + 1..]));

        (!unknown).then_some(text)
    }

    /// The whole path a word stands for. `None` if it is not known, or if it is a pattern.
    fn path(&self, word: &str) -> Option<PathBuf> {
        let text = self.expand(word)?;
        if text.is_empty() || text.contains(['*', '?', '[']) {
            return None;
        }

        let path = Path::new(&text);
        let whole = if path.is_absolute() {
            path.to_path_buf()
        } else {
            self.folder.as_ref()?.join(path)
        };

        Some(normalized(&whole))
    }

    /// A path a program writes to. Standard output and `/dev/null` are none.
    fn output_path(&self, word: &str) -> Option<PathBuf> {
        if word == "-" || word.starts_with("/dev/") {
            return None;
        }

        self.path(word)
    }

    fn curl(&self, arguments: &[String], written_to: &[String]) -> Vec<Made> {
        const SHORT_WITH_VALUE: &str = "oHmwXdubceAEKrTxYyzQtFPUCD";
        const LONG_WITH_VALUE: [&str; 33] = [
            "--output",
            "--output-dir",
            "--write-out",
            "--header",
            "--max-time",
            "--connect-timeout",
            "--request",
            "--data",
            "--data-raw",
            "--data-binary",
            "--data-urlencode",
            "--user",
            "--user-agent",
            "--referer",
            "--cookie",
            "--cookie-jar",
            "--upload-file",
            "--range",
            "--proxy",
            "--form",
            "--retry",
            "--retry-delay",
            "--retry-max-time",
            "--cacert",
            "--cert",
            "--key",
            "--config",
            "--dump-header",
            "--limit-rate",
            "--max-filesize",
            "--resolve",
            "--interface",
            "--url",
        ];

        let mut addresses = Vec::new();
        let mut outputs: Vec<Option<String>> = Vec::new();
        let mut every_remote_name = false;
        let mut output_folder = None;
        for piece in pieces(
            arguments,
            Style::Clusters,
            SHORT_WITH_VALUE,
            &LONG_WITH_VALUE,
        ) {
            match piece {
                Piece::Positional(word) if may_be_address(&word) => addresses.push(word),
                Piece::Option { name, value } => match name.as_str() {
                    "--url" => addresses.extend(value),
                    "-o" | "--output" => outputs.push(value),
                    "-O" | "--remote-name" => outputs.push(None),
                    "--remote-name-all" => every_remote_name = true,
                    "--output-dir" => output_folder = value,
                    _ => {}
                },
                Piece::Positional(_) => {}
            }
        }

        let mut made = Vec::new();
        for (index, address) in addresses.iter().enumerate() {
            let Some(address) = self.expand(address).filter(|address| is_address(address)) else {
                continue;
            };
            let named = match outputs.get(index) {
                Some(Some(name)) => self.output_path(name),
                Some(None) => self.remote_name(&address, output_folder.as_deref()),
                None if every_remote_name => self.remote_name(&address, output_folder.as_deref()),
                None if addresses.len() == 1 => written_to
                    .first()
                    .and_then(|target| self.output_path(target)),
                None => None,
            };
            if let Some(path) = named {
                made.push(Made {
                    output: Output::File(path),
                    from: From::Address(address),
                });
            }
        }

        made
    }

    fn wget(&self, arguments: &[String]) -> Vec<Made> {
        const SHORT_WITH_VALUE: &str = "OoaPtTwUeiQlARDIX";
        const LONG_WITH_VALUE: [&str; 6] = [
            "--output-document",
            "--directory-prefix",
            "--tries",
            "--timeout",
            "--header",
            "--user-agent",
        ];

        let mut addresses = Vec::new();
        let mut document = None;
        let mut folder = None;
        for piece in pieces(
            arguments,
            Style::Clusters,
            SHORT_WITH_VALUE,
            &LONG_WITH_VALUE,
        ) {
            match piece {
                Piece::Positional(word) if may_be_address(&word) => addresses.push(word),
                Piece::Option { name, value } => match name.as_str() {
                    "-O" | "--output-document" => document = value,
                    "-P" | "--directory-prefix" => folder = value,
                    _ => {}
                },
                Piece::Positional(_) => {}
            }
        }

        let addresses: Vec<String> = addresses
            .iter()
            .filter_map(|address| self.expand(address))
            .filter(|address| is_address(address))
            .collect();
        if let Some(document) = document {
            // All of them go into the one file; the first is named as its source.
            return addresses
                .first()
                .zip(self.output_path(&document))
                .map(|(address, path)| Made {
                    output: Output::File(path),
                    from: From::Address(address.clone()),
                })
                .into_iter()
                .collect();
        }

        addresses
            .into_iter()
            .filter_map(|address| {
                let path = self.remote_name(&address, folder.as_deref())?;
                Some(Made {
                    output: Output::File(path),
                    from: From::Address(address),
                })
            })
            .collect()
    }

    /// Where a download lands under the name its address ends with.
    fn remote_name(&self, address: &str, folder: Option<&str>) -> Option<PathBuf> {
        let without_query = address.split(['?', '#']).next().unwrap_or(address);
        let after_host = without_query.split_once("://")?.1;
        let name = after_host
            .split_once('/')
            .map_or("", |(_, path)| path)
            .rsplit('/')
            .next()
            .filter(|name| !name.is_empty())
            .unwrap_or("index.html");

        match folder {
            Some(folder) => self.path(&format!("{folder}/{name}")),
            None => self.path(name),
        }
    }

    fn pdfdetach(&self, arguments: &[String]) -> Vec<Made> {
        const WITH_VALUE: [&str; 6] = ["-save", "-savefile", "-o", "-enc", "-opw", "-upw"];

        let mut every_file = false;
        let mut named = None;
        let mut target = None;
        let mut pdf = None;
        for piece in pieces(arguments, Style::Words, "", &WITH_VALUE) {
            match piece {
                Piece::Option { name, value } => match name.as_str() {
                    "-saveall" => every_file = true,
                    "-savefile" => named = value,
                    "-o" => target = value,
                    _ => {}
                },
                Piece::Positional(word) => pdf = Some(word),
            }
        }
        let Some(pdf) = pdf.and_then(|pdf| self.path(&pdf)) else {
            return Vec::new();
        };

        let output = if every_file {
            let folder = match &target {
                Some(target) => self.path(target),
                None => self.folder.clone(),
            };
            folder.map(|folder| Output::EmbeddedIn {
                folder,
                pdf: pdf.clone(),
            })
        } else {
            target
                .or(named)
                .and_then(|path| self.output_path(&path))
                .map(Output::File)
        };

        output
            .map(|output| Made {
                output,
                from: From::File(pdf),
            })
            .into_iter()
            .collect()
    }

    fn pdftotext(&self, arguments: &[String]) -> Vec<Made> {
        const WITH_VALUE: [&str; 11] = [
            "-f", "-l", "-r", "-x", "-y", "-W", "-H", "-enc", "-eol", "-opw", "-upw",
        ];

        let positionals = positionals(arguments, &WITH_VALUE);
        let Some(pdf) = positionals.first().and_then(|pdf| self.path(pdf)) else {
            return Vec::new();
        };
        let text = match positionals.get(1) {
            Some(target) => self.output_path(target),
            None => Some(pdf.with_extension("txt")),
        };

        text.map(|text| Made {
            output: Output::File(text),
            from: From::File(pdf),
        })
        .into_iter()
        .collect()
    }

    fn pdf_pages(&self, arguments: &[String]) -> Vec<Made> {
        const WITH_VALUE: [&str; 14] = [
            "-f",
            "-l",
            "-r",
            "-rx",
            "-ry",
            "-scale-to",
            "-scale-to-x",
            "-scale-to-y",
            "-x",
            "-y",
            "-W",
            "-H",
            "-opw",
            "-upw",
        ];

        let positionals = positionals(arguments, &WITH_VALUE);
        let (Some(pdf), Some(root)) = (positionals.first(), positionals.get(1)) else {
            return Vec::new();
        };
        let (Some(pdf), Some(root)) = (self.path(pdf), self.output_path(root)) else {
            return Vec::new();
        };

        vec![Made {
            output: Output::Prefixed(root),
            from: From::File(pdf),
        }]
    }

    fn tesseract(&self, arguments: &[String]) -> Vec<Made> {
        const WITH_VALUE: [&str; 8] = [
            "-l",
            "--psm",
            "--oem",
            "--tessdata-dir",
            "--user-words",
            "--user-patterns",
            "-c",
            "--dpi",
        ];
        const KINDS: [(&str, &str); 5] = [
            ("txt", "txt"),
            ("pdf", "pdf"),
            ("hocr", "hocr"),
            ("tsv", "tsv"),
            ("alto", "xml"),
        ];

        let positionals = positionals(arguments, &WITH_VALUE);
        let (Some(image), Some(base)) = (positionals.first(), positionals.get(1)) else {
            return Vec::new();
        };
        if *base == "stdout" {
            return Vec::new();
        }
        let (Some(image), Some(base)) = (self.path(image), self.output_path(base)) else {
            return Vec::new();
        };

        let configs = &positionals[2..];
        let mut extensions: Vec<&str> = KINDS
            .iter()
            .filter(|(config, _)| configs.contains(config))
            .map(|(_, extension)| *extension)
            .collect();
        if extensions.is_empty() {
            extensions.push("txt");
        }

        extensions
            .into_iter()
            .map(|extension| Made {
                output: Output::File(PathBuf::from(format!("{}.{extension}", base.display()))),
                from: From::File(image.clone()),
            })
            .collect()
    }

    /// The files `unzip` names as it writes them.
    fn unzip(&self, arguments: &[String]) -> Vec<Made> {
        let Some(archive) = positionals(arguments, &["-d", "-x", "-P"])
            .first()
            .and_then(|archive| self.path(archive))
        else {
            return Vec::new();
        };

        self.printed
            .iter()
            .filter_map(|line| {
                let (action, path) = line.split_once(':')?;
                matches!(action, "inflating" | "extracting").then(|| path.trim())
            })
            .filter_map(|path| self.path(path))
            .map(|path| Made {
                output: Output::File(path),
                from: From::File(archive.clone()),
            })
            .collect()
    }

    fn copy(&self, arguments: &[String]) -> Vec<Made> {
        let mut folder = None;
        let mut sources = Vec::new();
        for piece in pieces(
            arguments,
            Style::Clusters,
            "tS",
            &["--target-directory", "--suffix"],
        ) {
            match piece {
                Piece::Option { name, value } if name == "-t" || name == "--target-directory" => {
                    folder = value;
                }
                Piece::Positional(word) => sources.push(word),
                Piece::Option { .. } => {}
            }
        }
        let target = match folder {
            Some(folder) => folder,
            None => match sources.pop() {
                Some(target) if !sources.is_empty() => target,
                _ => return Vec::new(),
            },
        };
        let Some(to) = self.path(&target) else {
            return Vec::new();
        };
        let into_folder = sources.len() > 1 || target.ends_with('/');

        sources
            .iter()
            .filter_map(|source| {
                let from = self.path(source)?;
                let name = from.file_name()?.to_string_lossy().into_owned();
                let output = if into_folder {
                    Output::File(to.join(&name))
                } else {
                    Output::FileOrInFolder {
                        to: to.clone(),
                        name,
                    }
                };
                Some(Made {
                    output,
                    from: From::File(from),
                })
            })
            .collect()
    }
}

/// How a program writes its options.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Style {
    /// `-sSL` are three options, `--name` a long one.
    Clusters,
    /// Each word is one option, also `-saveall`.
    Words,
}

/// One argument of a program, read as an option with its value or as a positional.
#[derive(Debug, PartialEq, Eq)]
enum Piece {
    Option { name: String, value: Option<String> },
    Positional(String),
}

/// Reads the arguments of a program. `short_with_value` names the letters of short options
/// that take a value, `long_with_value` the other options that do.
fn pieces(
    arguments: &[String],
    style: Style,
    short_with_value: &str,
    long_with_value: &[&str],
) -> Vec<Piece> {
    let mut found = Vec::new();
    let mut words = arguments.iter();

    while let Some(word) = words.next() {
        if word == "--" {
            found.extend(words.by_ref().map(|word| Piece::Positional(word.clone())));
            break;
        }
        if !word.starts_with('-') || word == "-" {
            found.push(Piece::Positional(word.clone()));
            continue;
        }
        if let Some((name, value)) = word.split_once('=')
            && (word.starts_with("--") || style == Style::Words)
        {
            found.push(Piece::Option {
                name: name.to_string(),
                value: Some(value.to_string()),
            });
            continue;
        }
        if word.starts_with("--") || style == Style::Words {
            let value = long_with_value
                .contains(&word.as_str())
                .then(|| words.next().cloned())
                .flatten();
            found.push(Piece::Option {
                name: word.clone(),
                value,
            });
            continue;
        }

        let letters: Vec<char> = word.chars().skip(1).collect();
        for (index, letter) in letters.iter().enumerate() {
            let name = format!("-{letter}");
            if short_with_value.contains(*letter) {
                let rest: String = letters[index + 1..].iter().collect();
                let value = if rest.is_empty() {
                    words.next().cloned()
                } else {
                    Some(rest)
                };
                found.push(Piece::Option { name, value });
                break;
            }
            found.push(Piece::Option { name, value: None });
        }
    }

    found
}

fn positionals<'a>(arguments: &'a [String], with_value: &[&str]) -> Vec<&'a str> {
    shell::positionals(arguments, with_value)
}

/// The command without what runs it: `sudo`, `time`, `env` and their settings, `timeout 40`.
fn without_runners(words: &[String]) -> &[String] {
    let mut rest = words;
    loop {
        match rest.first().map(String::as_str) {
            Some("timeout") => rest = rest.get(2..).unwrap_or_default(),
            Some(runner) if RUNNERS.contains(&runner) => rest = &rest[1..],
            Some(word) if is_assignment(word) => rest = &rest[1..],
            _ => return rest,
        }
    }
}

/// The name of a program without its folder.
fn program_name(word: &str) -> String {
    word.rsplit('/').next().unwrap_or(word).to_string()
}

fn is_assignment(word: &str) -> bool {
    let Some((name, _)) = word.split_once('=') else {
        return false;
    };

    starts_a_name(name) && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

fn starts_a_name(text: &str) -> bool {
    text.starts_with(|c: char| c.is_ascii_alphabetic() || c == '_' || c == '{' || c == '(')
}

fn is_address(word: &str) -> bool {
    ["http://", "https://", "ftp://"]
        .iter()
        .any(|scheme| word.starts_with(scheme))
}

/// A word that is an address, or may become one once its variables are known.
fn may_be_address(word: &str) -> bool {
    is_address(word) || word.starts_with('$')
}

/// The path with `.` and `..` resolved by their letters, without asking the disk.
pub(crate) fn normalized(path: &Path) -> PathBuf {
    let mut whole = PathBuf::new();
    for component in path.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                whole.pop();
            }
            other => whole.push(other),
        }
    }

    whole
}

#[cfg(test)]
mod tests {
    use super::*;

    const FOLDER: &str = "/work/shop";

    fn steps_of(line: &str, output: &str) -> Vec<Step> {
        let surroundings = Surroundings {
            folder: Path::new(FOLDER),
            home: Some(Path::new("/home/me")),
            output,
        };

        steps(line, &surroundings)
    }

    fn file(path: &str, from: From) -> Made {
        Made {
            output: Output::File(PathBuf::from(path)),
            from,
        }
    }

    fn address(address: &str) -> From {
        From::Address(address.to_string())
    }

    fn from_file(path: &str) -> From {
        From::File(PathBuf::from(path))
    }

    fn step(program: &str, made: Vec<Made>) -> Step {
        Step {
            program: program.to_string(),
            made,
        }
    }

    #[test]
    fn a_download_with_curl_lands_where_its_output_option_says() {
        let found = steps_of("curl -sSLo docs/a.pdf -m 40 https://example.org/a.pdf", "");

        assert_eq!(
            found,
            vec![step(
                "curl",
                vec![file(
                    "/work/shop/docs/a.pdf",
                    address("https://example.org/a.pdf")
                )]
            )]
        );
    }

    #[test]
    fn a_download_with_curl_takes_the_name_of_its_address_or_its_redirection() {
        let found = steps_of(
            "curl -O 'https://example.org/files/b.pdf?v=1' && curl -s https://example.org/c > ~/c.html",
            "",
        );

        assert_eq!(
            found,
            vec![
                step(
                    "curl",
                    vec![file(
                        "/work/shop/b.pdf",
                        address("https://example.org/files/b.pdf?v=1")
                    )]
                ),
                step(
                    "curl",
                    vec![file("/home/me/c.html", address("https://example.org/c"))]
                ),
            ]
        );
    }

    #[test]
    fn curl_to_standard_output_downloads_nothing() {
        let found = steps_of(
            "curl -s https://example.org/a.json | jq . ; curl -o /dev/null https://example.org",
            "",
        );

        assert_eq!(found, Vec::new());
    }

    #[test]
    fn a_download_with_wget_lands_in_its_folder_under_the_name_of_its_address() {
        let found = steps_of(
            "wget -q -P /tmp/x https://example.org/d/e.zip; wget -O f.pdf https://example.org/f",
            "",
        );

        assert_eq!(
            found,
            vec![
                step(
                    "wget",
                    vec![file("/tmp/x/e.zip", address("https://example.org/d/e.zip"))]
                ),
                step(
                    "wget",
                    vec![file("/work/shop/f.pdf", address("https://example.org/f"))]
                ),
            ]
        );
    }

    #[test]
    fn a_folder_from_mktemp_is_the_one_the_command_printed() {
        let line = "D=$(mktemp -d); echo $D; U='https://example.org/law.pdf'; curl -sL -o $D/law.pdf \"$U\" && pdftotext -layout $D/law.pdf $D/law.txt";

        let found = steps_of(line, "/tmp/tmp.Ab12Cd34Ef\n200 application/pdf\n");

        assert_eq!(
            found,
            vec![
                step(
                    "curl",
                    vec![file(
                        "/tmp/tmp.Ab12Cd34Ef/law.pdf",
                        address("https://example.org/law.pdf")
                    )]
                ),
                step(
                    "pdftotext",
                    vec![file(
                        "/tmp/tmp.Ab12Cd34Ef/law.txt",
                        from_file("/tmp/tmp.Ab12Cd34Ef/law.pdf")
                    )]
                ),
            ]
        );
    }

    #[test]
    fn a_folder_from_mktemp_that_was_not_printed_leaves_its_files_out() {
        let found = steps_of(
            "D=$(mktemp -d); curl -o $D/a.pdf https://example.org/a.pdf",
            "",
        );

        assert_eq!(found, Vec::new());
    }

    #[test]
    fn a_loop_over_written_words_runs_its_body_for_each() {
        let line = "T=/tmp/pics; for i in 01 02; do curl -s -o $T/$i.jpg \"https://example.org/p/$i.jpg\"; done";

        let found = steps_of(line, "");

        assert_eq!(
            found,
            vec![
                step(
                    "curl",
                    vec![file(
                        "/tmp/pics/01.jpg",
                        address("https://example.org/p/01.jpg")
                    )]
                ),
                step(
                    "curl",
                    vec![file(
                        "/tmp/pics/02.jpg",
                        address("https://example.org/p/02.jpg")
                    )]
                ),
            ]
        );
    }

    #[test]
    fn a_loop_over_words_that_are_not_known_is_left_out() {
        let found = steps_of("for f in $(ls *.pdf); do pdftotext $f; done", "");

        assert_eq!(found, Vec::new());
    }

    #[test]
    fn pdfdetach_writes_every_file_of_the_pdf_into_its_folder() {
        let found = steps_of(
            "cd /tmp/x && pdfdetach -saveall -o orig ~/Downloads/bill.pdf",
            "",
        );

        assert_eq!(
            found,
            vec![step(
                "pdfdetach",
                vec![Made {
                    output: Output::EmbeddedIn {
                        folder: PathBuf::from("/tmp/x/orig"),
                        pdf: PathBuf::from("/home/me/Downloads/bill.pdf"),
                    },
                    from: from_file("/home/me/Downloads/bill.pdf"),
                }]
            )]
        );
    }

    #[test]
    fn pdftotext_without_a_target_writes_beside_the_pdf() {
        let found = steps_of("pdftotext -f 2 -l 3 docs/a.pdf", "");

        assert_eq!(
            found,
            vec![step(
                "pdftotext",
                vec![file(
                    "/work/shop/docs/a.txt",
                    from_file("/work/shop/docs/a.pdf")
                )]
            )]
        );
    }

    #[test]
    fn tesseract_writes_a_text_beside_its_base() {
        let found = steps_of(
            "tesseract /tmp/p/02.jpg /tmp/p/02 2>&1 | tail -1; tesseract a.png stdout",
            "",
        );

        assert_eq!(
            found,
            vec![step(
                "tesseract",
                vec![file("/tmp/p/02.txt", from_file("/tmp/p/02.jpg"))]
            )]
        );
    }

    #[test]
    fn pdftoppm_writes_pages_that_start_with_its_root() {
        let found = steps_of("pdftoppm -r 100 -png a.pdf /tmp/pages/a", "");

        assert_eq!(
            found,
            vec![step(
                "pdftoppm",
                vec![Made {
                    output: Output::Prefixed(PathBuf::from("/tmp/pages/a")),
                    from: from_file("/work/shop/a.pdf"),
                }]
            )]
        );
    }

    #[test]
    fn unzip_names_the_files_it_writes() {
        let output = "Archive:  pack.zip\n  inflating: /tmp/u/a.xml\n extracting: /tmp/u/b.png\n   creating: /tmp/u/c/\n";

        let found = steps_of("unzip -o pack.zip -d /tmp/u", output);

        assert_eq!(
            found,
            vec![step(
                "unzip",
                vec![
                    file("/tmp/u/a.xml", from_file("/work/shop/pack.zip")),
                    file("/tmp/u/b.png", from_file("/work/shop/pack.zip")),
                ]
            )]
        );
    }

    #[test]
    fn a_copy_lands_in_its_target_or_in_the_folder_the_target_is() {
        let found = steps_of(
            "cp --update=none /tmp/x/a.xml ~/Downloads/b.xml; cp -v /tmp/x/c.xml /tmp/x/d.xml docs/",
            "",
        );

        assert_eq!(
            found,
            vec![
                step(
                    "cp",
                    vec![Made {
                        output: Output::FileOrInFolder {
                            to: PathBuf::from("/home/me/Downloads/b.xml"),
                            name: "a.xml".to_string(),
                        },
                        from: from_file("/tmp/x/a.xml"),
                    }]
                ),
                step(
                    "cp",
                    vec![
                        file("/work/shop/docs/c.xml", from_file("/tmp/x/c.xml")),
                        file("/work/shop/docs/d.xml", from_file("/tmp/x/d.xml")),
                    ]
                ),
            ]
        );
    }

    #[test]
    fn a_path_with_a_pattern_or_an_unknown_variable_is_left_out() {
        let found = steps_of("cp /tmp/x/*.xml docs/ && pdftotext $FILE out.txt", "");

        assert_eq!(found, Vec::new());
    }

    #[test]
    fn a_folder_that_cd_cannot_name_leaves_relative_paths_out() {
        let found = steps_of(
            "cd \"$(git rev-parse --show-toplevel)\" && pdftotext a.pdf",
            "",
        );

        assert_eq!(found, Vec::new());
    }

    #[test]
    fn what_runs_a_program_is_not_the_program() {
        let found = steps_of(
            "LC_ALL=C timeout 60 curl -o a.pdf https://example.org/a.pdf",
            "",
        );

        assert_eq!(found.len(), 1);
        assert_eq!(found[0].program, "curl");
    }

    #[test]
    fn a_path_with_dots_is_resolved_by_its_letters() {
        assert_eq!(
            normalized(Path::new("/work/shop/./docs/../a.pdf")),
            PathBuf::from("/work/shop/a.pdf")
        );
    }
}
