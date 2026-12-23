//! The files in the editor against a file system in memory, with the test in the part of the
//! user, of Claude and of the clock.

use super::*;
use crate::file_system::MemoryFileSystem;

const FILE: &str = "/work/shop/a.php";
const OLD: &str = "one\ntwo\nthree\nfour\nfive\n";

type Task = Box<dyn FnOnce() + Send>;

/// Runs what is due when the test says so.
#[derive(Default)]
struct HandTimer(Mutex<Vec<Task>>);

impl HandTimer {
    fn ring(&self) {
        let tasks = std::mem::take(&mut *self.0.lock().unwrap());
        for task in tasks {
            task();
        }
    }
}

impl Timer for HandTimer {
    fn after(&self, _time: Duration, task: Task) -> Box<dyn Send> {
        self.0.lock().unwrap().push(task);
        Box::new(())
    }
}

#[derive(Default)]
struct Told(Mutex<Vec<EditedFile>>);

impl EditingEvents for Told {
    fn edited_file_changed(&self, file: &EditedFile) {
        self.0.lock().unwrap().push(file.clone());
    }
}

struct Setup {
    files: Arc<MemoryFileSystem>,
    timer: Arc<HandTimer>,
    told: Arc<Told>,
    editing: Editing,
    revision: Mutex<u32>,
}

impl Setup {
    fn on(files: Arc<MemoryFileSystem>) -> Self {
        let timer = Arc::new(HandTimer::default());
        let told = Arc::new(Told::default());
        let editing = Editing::new(
            files.clone(),
            told.clone(),
            timer.clone(),
            PathBuf::from("/tower/drafts"),
        );
        Self {
            files,
            timer,
            told,
            editing,
            revision: Mutex::new(0),
        }
    }

    /// The file is open in the editor.
    fn new(text: &str) -> Self {
        let files = Arc::new(MemoryFileSystem::new());
        files.add_file(FILE, text);
        let setup = Self::on(files);
        setup.open();
        setup
    }

    fn open(&self) -> OpenedFile {
        self.editing.open(Path::new(FILE))
    }

    /// How the file stands, asked without changing anything.
    fn now(&self) -> EditedFile {
        view(
            Path::new(FILE),
            &self.editing.inner.lock().open[Path::new(FILE)].document,
        )
    }

    fn status(&self) -> EditStatus {
        self.now().status
    }

    fn editor(&self) -> String {
        self.editing.inner.lock().open[Path::new(FILE)]
            .document
            .text()
            .to_string()
    }

    fn typed(&self, text: &str) {
        self.typed_on(self.now().generation, text);
    }

    fn typed_on(&self, generation: u32, text: &str) {
        let mut revision = self.revision.lock().unwrap();
        *revision += 1;
        self.editing
            .edit(Path::new(FILE), generation, *revision, text.to_string());
    }

    fn disk(&self) -> Option<String> {
        self.files.read_text(Path::new(FILE)).unwrap()
    }

    fn others_write(&self, text: &str) {
        self.files.add_file(FILE, text);
        self.editing.refresh();
    }

    fn drafts(&self) -> usize {
        self.files
            .list_files(Path::new("/tower/drafts"))
            .unwrap()
            .len()
    }

    fn decide(&self, decision: &EditDecision) -> Result<(), EditDecisionError> {
        let EditStatus::Conflict { number, .. } = self.status() else {
            panic!("no conflict but {:?}", self.status());
        };
        self.editing.decide(Path::new(FILE), number, decision)
    }

    fn in_conflict(&self) -> bool {
        matches!(self.status(), EditStatus::Conflict { .. })
    }

    fn claude_begins(&self) {
        self.editing.before("s1", "t1", Some(Path::new(FILE)));
    }

    fn claude_is_done(&self) {
        self.editing.after("s1", "t1");
    }
}

/// `OLD` with one line put in place of another.
fn with(line: &str, new: &str) -> String {
    OLD.replace(line, new)
}

#[test]
fn what_is_typed_is_saved_a_moment_later() {
    let setup = Setup::new(OLD);

    setup.typed("a\n");
    assert_eq!(setup.status(), EditStatus::Unsaved);
    assert_eq!(setup.disk().as_deref(), Some(OLD));
    setup.typed("ab\n");
    setup.timer.ring();

    assert_eq!(setup.disk().as_deref(), Some("ab\n"));
    assert_eq!(setup.status(), EditStatus::Saved);
    assert_eq!(setup.drafts(), 0);
}

#[test]
fn going_on_typing_does_not_put_the_saving_off() {
    let setup = Setup::new(OLD);

    setup.typed("a\n");
    setup.typed("ab\n");

    assert_eq!(setup.timer.0.lock().unwrap().len(), 1);
    setup.timer.ring();
    setup.typed("abc\n");
    assert_eq!(setup.timer.0.lock().unwrap().len(), 1);
}

#[test]
fn closing_saves_at_once() {
    let setup = Setup::new(OLD);

    setup.typed("a\n");
    setup.editing.close(Path::new(FILE));

    assert_eq!(setup.disk().as_deref(), Some("a\n"));
}

#[test]
fn messages_in_the_wrong_order_do_no_harm() {
    let setup = Setup::new(OLD);
    let generation = setup.now().generation;
    let path = Path::new(FILE);

    setup.editing.edit(path, generation, 2, "ab\n".into());
    setup.editing.edit(path, generation, 1, "a\n".into());
    setup.timer.ring();

    assert_eq!(setup.disk().as_deref(), Some("ab\n"));
}

#[test]
fn line_ends_stay_as_they_are() {
    let setup = Setup::new("a\r\nb\r\n");
    assert_eq!(setup.editor(), "a\nb\n");

    setup.typed("a\nc\n");
    setup.timer.ring();

    assert_eq!(setup.disk().as_deref(), Some("a\r\nc\r\n"));
}

#[test]
fn a_file_the_editor_could_not_keep_as_it_is_stays_locked() {
    let files = Arc::new(MemoryFileSystem::new());
    files.add_file(FILE, "a\r\nb\n");
    let setup = Setup::on(files);

    assert_eq!(
        setup.open(),
        OpenedFile::Locked {
            reason: Locked::MixedLineEnds
        }
    );
}

#[test]
fn a_write_that_fails_is_said_and_tried_again_after_the_next_change() {
    let setup = Setup::new(OLD);
    setup.typed("a\n");
    setup.files.refuse_writes();
    setup.timer.ring();
    assert!(matches!(setup.status(), EditStatus::NotSaved { .. }));
    assert_eq!(setup.editor(), "a\n");

    setup.files.allow_writes();
    setup.typed("ab\n");
    setup.timer.ring();

    assert_eq!(setup.disk().as_deref(), Some("ab\n"));
    assert_eq!(setup.status(), EditStatus::Saved);
}

#[test]
fn claude_finds_what_was_typed_and_saving_waits() {
    let setup = Setup::new(OLD);
    setup.typed("typed\n");

    setup.claude_begins();
    assert_eq!(setup.disk().as_deref(), Some("typed\n"));
    assert_eq!(setup.status(), EditStatus::ClaudeWrites);
    setup.typed("typed more\n");
    setup.timer.ring();

    assert_eq!(setup.disk().as_deref(), Some("typed\n"));
    assert_eq!(setup.drafts(), 1);
}

#[test]
fn claudes_text_comes_into_the_editor_if_nothing_was_typed_meanwhile() {
    let setup = Setup::new(OLD);
    setup.claude_begins();
    setup.files.add_file(FILE, "claude\n");

    setup.claude_is_done();

    assert_eq!(setup.editor(), "claude\n");
    assert_eq!(setup.status(), EditStatus::Saved);
    let told = setup.told.0.lock().unwrap().last().cloned().unwrap();
    assert_eq!(told.text.as_deref(), Some("claude\n"));
    setup.typed("claude and me\n");
    setup.timer.ring();
    assert_eq!(setup.disk().as_deref(), Some("claude and me\n"));
}

#[test]
fn a_refused_or_failed_call_lets_saving_go_on() {
    let setup = Setup::new(OLD);
    setup.claude_begins();
    setup.typed("mine\n");

    setup.claude_is_done();

    assert_eq!(setup.disk().as_deref(), Some("mine\n"));
    assert_eq!(setup.status(), EditStatus::Saved);
    assert_eq!(setup.drafts(), 0);
}

#[test]
fn a_session_that_ends_holds_nothing_back() {
    let setup = Setup::new(OLD);
    setup.claude_begins();
    setup.typed("mine\n");

    setup.editing.over("s1");

    assert_eq!(setup.disk().as_deref(), Some("mine\n"));
}

#[test]
fn saving_waits_until_the_last_of_two_sessions_is_done() {
    let setup = Setup::new(OLD);
    setup.claude_begins();
    setup.editing.before("s2", "t1", Some(Path::new(FILE)));
    setup.typed("mine\n");

    setup.claude_is_done();
    assert_eq!(setup.disk().as_deref(), Some(OLD));
    setup.editing.after("s2", "t1");

    assert_eq!(setup.disk().as_deref(), Some("mine\n"));
}

#[test]
fn a_file_opened_while_claude_writes_is_held_back_too() {
    let files = Arc::new(MemoryFileSystem::new());
    files.add_file(FILE, OLD);
    let setup = Setup::on(files);
    setup.claude_begins();

    setup.open();

    assert_eq!(setup.status(), EditStatus::ClaudeWrites);
}

#[test]
fn bash_finds_what_was_typed_and_holds_nothing_back() {
    let setup = Setup::new(OLD);
    setup.typed("typed\n");

    setup.editing.before("s1", "b1", None);
    assert_eq!(setup.disk().as_deref(), Some("typed\n"));
    assert_eq!(setup.status(), EditStatus::Saved);
    setup.files.add_file(FILE, "formatted\n");
    setup.editing.after("s1", "b1");

    assert_eq!(setup.editor(), "formatted\n");
}

#[test]
fn typing_while_claude_writes_ends_in_a_conflict_and_nothing_is_written() {
    let setup = Setup::new(OLD);
    setup.claude_begins();
    setup.typed(&with("one", "mine"));
    setup.files.add_file(FILE, &with("five", "claude"));

    setup.claude_is_done();
    setup.timer.ring();

    assert!(setup.in_conflict());
    assert_eq!(setup.disk().unwrap(), with("five", "claude"));
    assert_eq!(setup.editor(), with("one", "mine"));
    assert_eq!(setup.drafts(), 1);
}

/// The user typed in line one, someone else wrote line five.
fn in_conflict() -> Setup {
    let setup = Setup::new(OLD);
    setup.typed(&with("one", "mine"));
    setup.others_write(&with("five", "claude"));
    assert!(setup.in_conflict());
    setup
}

#[test]
fn a_write_nobody_announced_is_noticed_before_saving() {
    let setup = Setup::new(OLD);
    setup.typed(&with("one", "mine"));
    // No word from any watch: only the saving looks.
    setup.files.add_file(FILE, &with("five", "claude"));

    setup.timer.ring();

    assert!(setup.in_conflict());
    assert_eq!(setup.disk().unwrap(), with("five", "claude"));
}

#[test]
fn the_user_can_keep_theirs_and_saving_goes_on() {
    let setup = in_conflict();

    setup.decide(&EditDecision::Mine).unwrap();

    assert_eq!(setup.disk().unwrap(), with("one", "mine"));
    assert_eq!(setup.status(), EditStatus::Saved);
    assert_eq!(setup.drafts(), 0);
    setup.typed("more\n");
    setup.timer.ring();
    assert_eq!(setup.disk().as_deref(), Some("more\n"));
}

#[test]
fn the_user_can_take_claudes_and_saving_goes_on() {
    let setup = in_conflict();

    setup.decide(&EditDecision::Theirs).unwrap();

    assert_eq!(setup.editor(), with("five", "claude"));
    assert_eq!(setup.status(), EditStatus::Saved);
    setup.typed("more\n");
    setup.timer.ring();
    assert_eq!(setup.disk().as_deref(), Some("more\n"));
}

#[test]
fn changes_at_different_places_are_brought_together_without_a_question() {
    let setup = in_conflict();
    let both = with("one", "mine").replace("five", "claude");

    setup
        .decide(&EditDecision::Together { choices: vec![] })
        .unwrap();

    assert_eq!(setup.disk().unwrap(), both);
    assert_eq!(setup.editor(), both);
}

#[test]
fn the_same_line_changed_by_both_needs_a_choice() {
    let setup = Setup::new(OLD);
    setup.typed(&with("three", "mine"));
    setup.others_write(&with("three", "claude"));
    assert!(matches!(
        setup.status(),
        EditStatus::Conflict { overlaps: 1, .. }
    ));

    let without = setup.decide(&EditDecision::Together { choices: vec![] });
    assert_eq!(without, Err(EditDecisionError::ChoicesMissing));
    assert!(setup.in_conflict());
    setup
        .decide(&EditDecision::Together {
            choices: vec![MergeSide::Theirs],
        })
        .unwrap();

    assert_eq!(setup.disk().unwrap(), with("three", "claude"));
}

#[test]
fn a_decision_for_an_older_text_does_not_count() {
    let setup = in_conflict();
    let EditStatus::Conflict { number, .. } = setup.status() else {
        unreachable!()
    };
    // Written after the user saw the bar, and nobody told.
    setup.files.add_file(FILE, "claude again\n");

    let result = setup
        .editing
        .decide(Path::new(FILE), number, &EditDecision::Mine);

    assert_eq!(result, Err(EditDecisionError::Outdated));
    assert_eq!(setup.disk().as_deref(), Some("claude again\n"));
    assert!(setup.in_conflict());
}

#[test]
fn a_decision_can_be_taken_back_until_something_changes() {
    let setup = in_conflict();
    setup.decide(&EditDecision::Theirs).unwrap();
    assert!(setup.now().can_take_back);

    setup.editing.take_back_decision(Path::new(FILE)).unwrap();
    assert!(setup.in_conflict());
    assert_eq!(setup.editor(), with("one", "mine"));
    setup.decide(&EditDecision::Mine).unwrap();
    assert_eq!(setup.disk().unwrap(), with("one", "mine"));

    setup.typed("more\n");
    assert_eq!(
        setup.editing.take_back_decision(Path::new(FILE)),
        Err(EditDecisionError::NothingToTakeBack)
    );
}

#[test]
fn after_taking_back_claudes_text_can_be_chosen_though_the_file_holds_the_users() {
    let setup = in_conflict();
    setup.decide(&EditDecision::Mine).unwrap();
    setup.editing.take_back_decision(Path::new(FILE)).unwrap();

    setup.decide(&EditDecision::Theirs).unwrap();

    assert_eq!(setup.disk().unwrap(), with("five", "claude"));
}

#[test]
fn a_conflict_is_over_when_the_other_change_is_gone() {
    let setup = in_conflict();

    setup.others_write(OLD);

    assert_eq!(setup.status(), EditStatus::Saved);
    assert_eq!(setup.disk().unwrap(), with("one", "mine"));
}

#[test]
fn a_conflict_is_over_when_the_file_holds_the_users_text() {
    let setup = in_conflict();

    setup.others_write(&with("one", "mine"));

    assert_eq!(setup.status(), EditStatus::Saved);
    assert_eq!(setup.drafts(), 0);
}

#[test]
fn a_saved_change_that_someone_puts_back_is_a_conflict_too() {
    let setup = Setup::new(OLD);
    setup.typed(&with("one", "mine"));
    setup.timer.ring();

    setup.others_write(&with("five", "claude"));

    assert!(setup.in_conflict());
    assert_eq!(setup.drafts(), 1);
    setup
        .decide(&EditDecision::Together { choices: vec![] })
        .unwrap();
    assert_eq!(
        setup.disk().unwrap(),
        with("one", "mine").replace("five", "claude")
    );
}

#[test]
fn a_put_back_change_stays_a_question_when_the_file_becomes_the_old_one() {
    let setup = Setup::new(OLD);
    setup.typed(&with("one", "mine"));
    setup.timer.ring();
    setup.others_write(&with("five", "claude"));

    setup.others_write(OLD);

    assert!(setup.in_conflict());
    assert_eq!(setup.disk().as_deref(), Some(OLD));
}

#[test]
fn what_is_typed_while_claudes_text_is_on_its_way_to_the_editor_is_kept() {
    let setup = Setup::new(OLD);
    let before = setup.now().generation;
    setup.others_write(&with("five", "claude"));

    // The editor still showed the old text.
    setup.typed_on(before, &with("one", "min"));
    assert!(setup.in_conflict());
    setup.typed_on(before, &with("one", "mine"));

    assert_eq!(setup.editor(), with("one", "mine"));
    assert_eq!(setup.disk().unwrap(), with("five", "claude"));
    setup
        .decide(&EditDecision::Together { choices: vec![] })
        .unwrap();
    assert_eq!(
        setup.disk().unwrap(),
        with("one", "mine").replace("five", "claude")
    );
}

#[test]
fn a_file_that_is_deleted_is_not_made_again_by_itself() {
    let setup = Setup::new(OLD);
    setup.files.remove(Path::new(FILE)).unwrap();
    setup.editing.refresh();
    assert_eq!(setup.status(), EditStatus::Gone);

    setup.typed("mine\n");
    setup.timer.ring();
    assert!(matches!(
        setup.status(),
        EditStatus::Conflict { deleted: true, .. }
    ));
    assert_eq!(setup.disk(), None);
    setup.decide(&EditDecision::Mine).unwrap();

    assert_eq!(setup.disk().as_deref(), Some("mine\n"));
    assert_eq!(setup.status(), EditStatus::Saved);
}

#[test]
fn a_file_that_was_only_away_for_a_moment_goes_on_as_before() {
    let setup = Setup::new(OLD);
    setup.typed("mine\n");
    setup.files.remove(Path::new(FILE)).unwrap();
    setup.editing.refresh();
    assert!(setup.in_conflict());

    setup.others_write(OLD);

    assert_eq!(setup.disk().as_deref(), Some("mine\n"));
    assert_eq!(setup.status(), EditStatus::Saved);
}

#[test]
fn a_file_that_became_no_text_for_the_editor_is_not_written() {
    let setup = Setup::new(OLD);
    setup.typed("mine\n");

    setup.others_write("a\r\nb\n");
    setup.timer.ring();

    assert!(matches!(setup.status(), EditStatus::NotSaved { .. }));
    assert_eq!(setup.disk().as_deref(), Some("a\r\nb\n"));
    assert_eq!(setup.drafts(), 1);
}

#[test]
fn after_a_crash_the_text_is_there_again_and_is_saved() {
    let setup = Setup::new(OLD);
    setup.claude_begins();
    setup.typed("mine\n");
    setup.timer.ring();

    // Tower starts anew with the same disk.
    let after = Setup::on(setup.files.clone());
    after.open();

    assert_eq!(after.editor(), "mine\n");
    assert_eq!(after.disk().as_deref(), Some("mine\n"));
    assert_eq!(after.drafts(), 0);
}

#[test]
fn after_a_crash_in_a_conflict_the_question_is_there_again() {
    let setup = in_conflict();

    let after = Setup::on(setup.files.clone());
    after.open();

    assert!(after.in_conflict());
    assert_eq!(after.editor(), with("one", "mine"));
    assert_eq!(after.disk().unwrap(), with("five", "claude"));
}

/// Tries many orders of what the user, Claude and other programs do. Whatever happens: a
/// text someone else wrote is only replaced after the editor knew it, and in the end the
/// user's last text is in the file, in the editor or in Tower's copy.
#[test]
fn nothing_is_lost_in_any_order_of_events() {
    let mut seed = 42_u32;
    let mut next = |below: u32| {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (seed >> 16) % below
    };

    for _ in 0..3_000 {
        let setup = Setup::new(OLD);
        let mut unseen: Option<String> = None;
        for step in 0..12 {
            let before = setup.disk();
            let foreign = with("five", &format!("claude {step}"));
            match next(7) {
                0 => setup.typed(&with("one", &format!("mine {step}"))),
                1 => setup.timer.ring(),
                2 => setup.claude_begins(),
                3 => setup.claude_is_done(),
                4 => {
                    setup.files.add_file(FILE, &foreign);
                    unseen = Some(foreign);
                    continue;
                }
                5 => setup.editing.refresh(),
                _ => {
                    if setup.in_conflict() {
                        let _ = setup.decide(&EditDecision::Together { choices: vec![] });
                    }
                }
            }
            // A text nobody had seen yet is still there, or the user decided about it.
            if let Some(foreign) = unseen.take()
                && before.as_ref() == Some(&foreign)
                && setup.disk() != before
            {
                let line = foreign.lines().last().unwrap();
                assert!(setup.disk().unwrap().contains(line), "lost {foreign:?}");
            }
        }

        let mine = setup.editor();
        setup.editing.close(Path::new(FILE));
        let kept = setup
            .editing
            .inner
            .drafts
            .of(Path::new(FILE))
            .map(|draft| draft.text);
        assert!(
            setup.disk().as_deref() == Some(mine.as_str())
                || kept.as_deref() == Some(mine.as_str())
                // Nothing the user typed is in the editor.
                || !mine.contains("mine"),
            "lost {mine:?}"
        );
    }
}

const OTHER: &str = "/work/shop/b.php";
const MOVED: &str = "/work/shop/c.php";

/// `two` becomes `new` in the open file and in another one.
fn renaming(new_path: Option<&str>) -> Plan {
    let file = |path: &str, new_path: Option<&str>| rename::PlannedFile {
        path: path.into(),
        new_path: new_path.map(PathBuf::from),
        old: OLD.into(),
        new: with("two", "new"),
    };
    Plan {
        files: vec![file(OTHER, None), file(FILE, new_path)],
        folders: Vec::new(),
    }
}

fn with_other() -> Setup {
    let setup = Setup::new(OLD);
    setup.files.add_file(OTHER, OLD);
    setup
}

#[test]
fn says_which_lines_someone_else_changed_and_only_then() {
    let setup = Setup::new(OLD);

    setup
        .files
        .add_file(FILE, &with("four\n", "4\nand a half\n"));
    setup.editing.refresh();
    let theirs = setup.told.0.lock().unwrap().last().cloned().unwrap();
    setup
        .editing
        .carry_out(&Plan {
            files: vec![rename::PlannedFile {
                path: FILE.into(),
                new_path: None,
                old: with("four\n", "4\nand a half\n"),
                new: OLD.into(),
            }],
            folders: Vec::new(),
        })
        .unwrap();
    let mine = setup.told.0.lock().unwrap().last().cloned().unwrap();

    assert!(theirs.by_others);
    assert_eq!(
        theirs.changes,
        [ChangedLines {
            old_from: 3,
            old_to: 4,
            new_from: 3,
            new_to: 5
        }]
    );
    assert_eq!(mine.text.as_deref(), Some(OLD));
    assert!(!mine.by_others);
}

#[test]
fn a_rename_saves_what_is_typed_before_and_shows_the_new_text() {
    let setup = with_other();
    setup.typed(&with("five", "typed"));
    let mut plan = renaming(None);
    plan.files[1].old = with("five", "typed");
    plan.files[1].new = with("five", "typed").replace("two", "new");

    setup.editing.carry_out(&plan).unwrap();

    assert_eq!(setup.editor(), plan.files[1].new);
    assert_eq!(setup.disk().as_deref(), Some(plan.files[1].new.as_str()));
    assert_eq!(setup.status(), EditStatus::Saved);
}

#[test]
fn a_file_in_a_renamed_folder_is_saved_before_and_closed() {
    let setup = Setup::new(OLD);
    setup.files.add_folder("/work/shop");
    let plan = Plan {
        files: Vec::new(),
        folders: vec![("/work/shop".into(), "/work/laden".into())],
    };
    setup.typed(&with("five", "typed"));

    setup.editing.carry_out(&plan).unwrap();

    let moved = Path::new("/work/laden").join(Path::new(FILE).file_name().unwrap());
    let there = setup.files.read_text(&moved).unwrap();
    assert_eq!(there, Some(with("five", "typed")));
    // Whatever is still typed for the old path makes no new file there.
    setup.editing.refresh();
    assert_eq!(setup.disk(), None);
}

#[test]
fn what_is_typed_after_a_preview_stops_the_rename() {
    let setup = with_other();
    let plan = renaming(None);
    setup.typed(&with("five", "typed"));

    let result = setup.editing.carry_out(&plan);

    assert_eq!(result, Err(RenameError::Outdated { path: FILE.into() }));
    assert_eq!(setup.disk(), Some(with("five", "typed")));
    assert_eq!(
        setup.files.read_text(Path::new(OTHER)).unwrap().as_deref(),
        Some(OLD)
    );
}

#[test]
fn nothing_is_renamed_while_claude_writes_or_a_conflict_is_open() {
    let setup = with_other();
    setup.claude_begins();
    let while_writing = setup.editing.carry_out(&renaming(None));
    setup.claude_is_done();
    setup.typed(&with("two", "mine"));
    setup.files.add_file(FILE, &with("two", "theirs"));
    let in_conflict = setup.editing.carry_out(&renaming(None));

    assert_eq!(
        while_writing,
        Err(RenameError::ClaudeWrites { path: FILE.into() })
    );
    assert_eq!(in_conflict, Err(RenameError::Unsaved { path: FILE.into() }));
    assert_eq!(setup.disk(), Some(with("two", "theirs")));
}

#[test]
fn a_file_that_gets_another_path_is_closed_and_comes_back_when_undone() {
    let setup = with_other();
    let plan = renaming(Some(MOVED));

    setup.editing.carry_out(&plan).unwrap();
    let moved = setup.editing.open(Path::new(MOVED));
    assert_eq!(setup.disk(), None);
    assert!(
        matches!(moved, OpenedFile::Text { file, .. } if file.text == Some(with("two", "new")))
    );
    setup.editing.carry_out(&plan.reversed()).unwrap();

    assert_eq!(setup.disk().as_deref(), Some(OLD));
    assert_eq!(setup.editing.folders(), Vec::<PathBuf>::new());
}
