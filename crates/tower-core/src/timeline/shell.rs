//! Splits a shell command line into its simple commands and their words, as far as the
//! timeline and the sources of a session need it. This is not a shell: nothing is expanded,
//! and what a command substitution (`$(...)` or backticks) runs is kept as text and not read
//! as commands.

/// One simple command: its words without quotes, and the files its output is sent to.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct SimpleCommand {
    pub words: Vec<String>,
    /// The targets of `>`, `>>` and `&>`, as written. Not those of `<`, nor a duplicated
    /// descriptor like `2>&1`.
    pub written_to: Vec<String>,
}

/// The simple commands of a command line, each as its words without quotes.
///
/// Commands end at `&&`, `||`, `;`, `|`, `&`, parentheses and line ends. Redirections and
/// the bodies of heredocs are left out, as they are neither commands nor arguments.
pub(crate) fn simple_commands(command_line: &str) -> Vec<Vec<String>> {
    commands(command_line)
        .into_iter()
        .map(|command| command.words)
        .collect()
}

/// The simple commands of a command line like [`simple_commands`], with the files their
/// output is sent to.
pub(crate) fn commands(command_line: &str) -> Vec<SimpleCommand> {
    let mut scanner = Scanner {
        characters: command_line.chars().collect(),
        ..Scanner::default()
    };
    scanner.run();
    scanner.commands
}

/// The arguments of a command that are not options. After `--` every word counts.
/// `options_with_value` names the options whose next word is their value.
pub(crate) fn positionals<'a>(
    arguments: &'a [String],
    options_with_value: &[&str],
) -> Vec<&'a str> {
    let mut found = Vec::new();
    let mut only_positionals = false;
    let mut skip_value = false;

    for argument in arguments {
        if skip_value {
            skip_value = false;
        } else if only_positionals || !is_option(argument) {
            found.push(argument.as_str());
        } else if argument == "--" {
            only_positionals = true;
        } else {
            skip_value = options_with_value.contains(&argument.as_str());
        }
    }

    found
}

/// A lone `-` is not an option: it stands for the previous branch or for standard input.
fn is_option(word: &str) -> bool {
    word.starts_with('-') && word != "-"
}

/// What the next word of a command is.
#[derive(Default, Clone, Copy, PartialEq, Eq)]
enum NextWord {
    #[default]
    Argument,
    /// Where output goes to.
    Written,
    /// Where input comes from, or a descriptor: left out.
    Skipped,
}

#[derive(Default)]
struct Scanner {
    characters: Vec<char>,
    position: usize,
    commands: Vec<SimpleCommand>,
    /// The command being read.
    command: SimpleCommand,
    /// The word being read. An empty text for a word like `""`.
    word: Option<String>,
    /// The next word is the target of a redirection, not an argument.
    next_word: NextWord,
    /// The end markers of the heredocs whose bodies start on the next line.
    heredoc_ends: Vec<String>,
}

impl Scanner {
    fn run(&mut self) {
        while let Some(character) = self.next() {
            match character {
                '\'' => self.single_quoted(),
                '"' => self.double_quoted(),
                '\\' => self.escaped(),
                '`' => self.backticks(),
                '$' if self.peek() == Some('(') => self.substitution(),
                '#' if self.word.is_none() => self.skip_comment(),
                '<' if self.peek() == Some('<') => self.heredoc_or_here_string(),
                '&' if self.peek() == Some('>') => self.redirection(),
                '<' | '>' => self.redirection(),
                '\n' => {
                    self.end_command();
                    self.skip_heredoc_bodies();
                }
                ';' | '|' | '&' | '(' | ')' => self.end_command(),
                other if other.is_whitespace() => self.end_word(),
                other => self.push(other),
            }
        }

        self.end_command();
    }

    fn peek(&self) -> Option<char> {
        self.characters.get(self.position).copied()
    }

    fn next(&mut self) -> Option<char> {
        let character = self.peek()?;
        self.position += 1;
        Some(character)
    }

    fn push(&mut self, character: char) {
        self.word.get_or_insert_default().push(character);
    }

    fn push_text(&mut self, text: &str) {
        self.word.get_or_insert_default().push_str(text);
    }

    fn end_word(&mut self) {
        let Some(word) = self.word.take() else {
            return;
        };

        match std::mem::take(&mut self.next_word) {
            NextWord::Argument => self.command.words.push(word),
            NextWord::Written => self.command.written_to.push(word),
            NextWord::Skipped => {}
        }
    }

    fn end_command(&mut self) {
        self.end_word();
        self.next_word = NextWord::Argument;

        let command = std::mem::take(&mut self.command);
        if !command.words.is_empty() {
            self.commands.push(command);
        }
    }

    fn single_quoted(&mut self) {
        // Even `''` is a word.
        self.push_text("");

        while let Some(character) = self.next() {
            if character == '\'' {
                return;
            }
            self.push(character);
        }
    }

    fn double_quoted(&mut self) {
        self.push_text("");

        while let Some(character) = self.next() {
            match character {
                '"' => return,
                '\\' => self.escaped_in_double_quotes(),
                '$' if self.peek() == Some('(') => self.substitution(),
                other => self.push(other),
            }
        }
    }

    /// In double quotes a backslash only escapes a few characters and is kept before others.
    fn escaped_in_double_quotes(&mut self) {
        match self.peek() {
            Some(escaped @ ('"' | '\\' | '$' | '`')) => {
                self.position += 1;
                self.push(escaped);
            }
            Some('\n') => self.position += 1,
            _ => self.push('\\'),
        }
    }

    fn escaped(&mut self) {
        match self.next() {
            // A backslash at the end of a line continues the line.
            Some('\n') | None => {}
            Some(character) => self.push(character),
        }
    }

    fn backticks(&mut self) {
        self.push('`');

        while let Some(character) = self.next() {
            self.push(character);
            if character == '`' {
                return;
            }
        }
    }

    fn skip_comment(&mut self) {
        while self.peek().is_some_and(|character| character != '\n') {
            self.position += 1;
        }
    }

    /// Takes a redirection such as `> file`, `2>/dev/null`, `2>&1` or `&> file` out of the
    /// words. The target of one that writes standard output is kept.
    fn redirection(&mut self) {
        let operator = self.characters.get(self.position - 1).copied();
        let descriptor = self
            .word
            .as_ref()
            .filter(|word| word.chars().all(|character| character.is_ascii_digit()))
            .cloned();
        if descriptor.is_some() {
            self.word = None;
        }
        self.end_word();

        let mut duplicates = false;
        while let Some(character @ ('>' | '&' | '|')) = self.peek() {
            duplicates |= character == '&';
            self.position += 1;
        }
        let writes_output = operator != Some('<')
            && !duplicates
            && descriptor
                .as_deref()
                .is_none_or(|descriptor| descriptor == "1");
        self.next_word = if writes_output {
            NextWord::Written
        } else {
            NextWord::Skipped
        };
    }

    /// Reads `<<END`, whose body follows on the next lines, or drops `<<< text`.
    fn heredoc_or_here_string(&mut self) {
        self.position += 1;
        self.end_word();

        if self.peek() == Some('<') {
            self.position += 1;
            self.next_word = NextWord::Skipped;
            return;
        }

        let (_, end) = self.heredoc_end();
        if !end.is_empty() {
            self.heredoc_ends.push(end);
        }
    }

    /// Reads the end marker after `<<`. Returns it as written, and without its quotes.
    fn heredoc_end(&mut self) -> (String, String) {
        let mut written = String::new();

        while let Some(character) = self.peek() {
            let is_before_the_marker = written.trim_start_matches(['-', ' ', '\t']).is_empty();
            let belongs_to_the_marker = match character {
                '-' | ' ' | '\t' => is_before_the_marker || character == '-',
                other => !other.is_whitespace() && !";&|()<>".contains(other),
            };
            if !belongs_to_the_marker {
                break;
            }

            written.push(character);
            self.position += 1;
        }

        let end = written
            .trim_start_matches(['-', ' ', '\t'])
            .replace(['\'', '"', '\\'], "");
        (written, end)
    }

    /// Reads the lines up to and including the one that ends a heredoc, as written.
    fn heredoc_body(&mut self, end: &str) -> String {
        let mut body = String::new();
        let mut line = String::new();

        while let Some(character) = self.next() {
            body.push(character);

            if character != '\n' {
                line.push(character);
                continue;
            }
            if line.trim() == end {
                return body;
            }
            line.clear();
        }

        body
    }

    fn skip_heredoc_bodies(&mut self) {
        for end in std::mem::take(&mut self.heredoc_ends) {
            self.heredoc_body(&end);
        }
    }

    /// Copies a command substitution `$(...)` into the word as it is written.
    ///
    /// Quotes and heredocs inside are followed only to find its end: a heredoc body may hold
    /// quotes and parentheses that mean nothing. That is how Claude Code writes commit
    /// messages: `git commit -m "$(cat <<'EOF' ... EOF )"`.
    fn substitution(&mut self) {
        let mut depth = 0;
        let mut heredoc_ends = Vec::new();
        self.push('$');

        while let Some(character) = self.next() {
            self.push(character);

            match character {
                '(' => depth += 1,
                ')' => {
                    depth -= 1;
                    if depth == 0 {
                        return;
                    }
                }
                '\'' => self.copy_until_quote('\''),
                '"' => self.copy_until_quote('"'),
                '\\' => {
                    if let Some(escaped) = self.next() {
                        self.push(escaped);
                    }
                }
                '<' if self.peek() == Some('<') => {
                    self.position += 1;
                    let (written, end) = self.heredoc_end();
                    self.push('<');
                    self.push_text(&written);
                    if !end.is_empty() {
                        heredoc_ends.push(end);
                    }
                }
                '\n' => {
                    for end in std::mem::take(&mut heredoc_ends) {
                        let body = self.heredoc_body(&end);
                        self.push_text(&body);
                    }
                }
                _ => {}
            }
        }
    }

    fn copy_until_quote(&mut self, quote: char) {
        while let Some(character) = self.next() {
            self.push(character);

            if character == quote {
                return;
            }
            if character == '\\'
                && quote == '"'
                && let Some(escaped) = self.next()
            {
                self.push(escaped);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn words(command: &[&str]) -> Vec<String> {
        command.iter().map(ToString::to_string).collect()
    }

    #[test]
    fn splits_a_command_into_its_words() {
        let commands = simple_commands("git  commit\t--amend");

        assert_eq!(commands, vec![words(&["git", "commit", "--amend"])]);
    }

    #[test]
    fn splits_a_line_at_the_operators_between_commands() {
        let commands = simple_commands("a 1 && b || c; d | e & f");

        let expected: Vec<Vec<String>> = [&["a", "1"][..], &["b"], &["c"], &["d"], &["e"], &["f"]]
            .iter()
            .map(|command| words(command))
            .collect();
        assert_eq!(commands, expected);
    }

    #[test]
    fn splits_a_command_line_at_line_ends() {
        let commands = simple_commands("a\nb\n");

        assert_eq!(commands, vec![words(&["a"]), words(&["b"])]);
    }

    #[test]
    fn splits_at_the_parentheses_of_a_subshell() {
        let commands = simple_commands("(cd dir && rm a)");

        assert_eq!(commands, vec![words(&["cd", "dir"]), words(&["rm", "a"])]);
    }

    #[test]
    fn keeps_a_quoted_text_as_one_word() {
        let commands = simple_commands(r#"rm "my file.txt" 'a && b'"#);

        assert_eq!(commands, vec![words(&["rm", "my file.txt", "a && b"])]);
    }

    #[test]
    fn joins_quoted_and_unquoted_parts_of_a_word() {
        let commands = simple_commands(r#"rm dir/"my file".txt"#);

        assert_eq!(commands, vec![words(&["rm", "dir/my file.txt"])]);
    }

    #[test]
    fn keeps_an_empty_quoted_word() {
        let commands = simple_commands("git commit -m ''");

        assert_eq!(commands, vec![words(&["git", "commit", "-m", ""])]);
    }

    #[test]
    fn reads_escaped_characters_as_they_are_meant() {
        let commands = simple_commands(r#"rm my\ file "say \"hi\"" 'it\s'"#);

        assert_eq!(
            commands,
            vec![words(&["rm", "my file", r#"say "hi""#, r"it\s"])]
        );
    }

    #[test]
    fn continues_a_line_that_ends_with_a_backslash() {
        let commands = simple_commands("rm a \\\n  b");

        assert_eq!(commands, vec![words(&["rm", "a", "b"])]);
    }

    #[test]
    fn leaves_out_redirections() {
        let commands = simple_commands("rm a 2>/dev/null > out.txt 2>&1 b &> all < in >> log");

        assert_eq!(commands, vec![words(&["rm", "a", "b"])]);
    }

    #[test]
    fn keeps_the_files_output_is_written_to() {
        let found = commands("curl -s url > out.pdf 2>/dev/null; a >> log 2>&1 < in; b &> all");

        let written: Vec<Vec<String>> = found.into_iter().map(|c| c.written_to).collect();
        assert_eq!(
            written,
            vec![words(&["out.pdf"]), words(&["log"]), words(&["all"])]
        );
    }

    #[test]
    fn leaves_out_comments() {
        let commands = simple_commands("rm a # not b\nrm c#d");

        assert_eq!(commands, vec![words(&["rm", "a"]), words(&["rm", "c#d"])]);
    }

    #[test]
    fn leaves_out_the_body_of_a_heredoc() {
        let commands = simple_commands("cat <<'EOF' > notes.txt\nrm a\nit's\nEOF\nrm b");

        assert_eq!(commands, vec![words(&["cat"]), words(&["rm", "b"])]);
    }

    #[test]
    fn leaves_out_the_text_of_a_here_string() {
        let commands = simple_commands("grep x <<< \"rm a\" && rm b");

        assert_eq!(commands, vec![words(&["grep", "x"]), words(&["rm", "b"])]);
    }

    #[test]
    fn keeps_a_command_substitution_as_text_of_its_word() {
        let commands = simple_commands("echo \"at $(date; echo \")\")\" `rm a; ls`");

        assert_eq!(
            commands,
            vec![words(&["echo", "at $(date; echo \")\")", "`rm a; ls`"])]
        );
    }

    #[test]
    fn keeps_a_heredoc_in_a_command_substitution_as_it_is_written() {
        let line = "git commit -m \"$(cat <<'EOF'\nIt's \"done\" (mostly\nEOF\n)\" && git push";

        let commands = simple_commands(line);

        assert_eq!(
            commands,
            vec![
                words(&[
                    "git",
                    "commit",
                    "-m",
                    "$(cat <<'EOF'\nIt's \"done\" (mostly\nEOF\n)"
                ]),
                words(&["git", "push"])
            ]
        );
    }

    #[test]
    fn survives_quotes_and_substitutions_that_never_end() {
        let commands = simple_commands("rm 'a b && echo \"$(c");

        assert_eq!(commands, vec![words(&["rm", "a b && echo \"$(c"])]);
    }

    #[test]
    fn finds_the_arguments_that_are_not_options() {
        let arguments = words(&["-f", "a", "-o", "value", "-", "--", "-b"]);

        let found = positionals(&arguments, &["-o"]);

        assert_eq!(found, vec!["a", "-", "-b"]);
    }
}
