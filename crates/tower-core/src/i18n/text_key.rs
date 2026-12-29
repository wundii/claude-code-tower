//! The names of all texts the user can see.

use serde::Serialize;
use specta::Type;

/// One text of the user interface. The catalogs in `locales/` hold its wording per language.
///
/// A new text needs three things: a variant here (with its id in both `rename` and `id()`), an
/// entry in [`TextKey::ALL`] and its wording in every catalog. Tests fail if one is missing.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Type)]
pub enum TextKey {
    #[serde(rename = "app.name")]
    AppName,
    /// Stands before the name in a Tower that was built for working on Tower itself.
    #[serde(rename = "app.development")]
    AppDevelopment,
    /// Takes `{version}`.
    #[serde(rename = "app.version")]
    AppVersion,
    #[serde(rename = "projects.title")]
    ProjectsTitle,
    #[serde(rename = "projects.add")]
    ProjectsAdd,
    /// Takes `{name}`.
    #[serde(rename = "projects.remove")]
    ProjectsRemove,
    #[serde(rename = "projects.folder_missing")]
    ProjectsFolderMissing,
    #[serde(rename = "projects.empty.title")]
    ProjectsEmptyTitle,
    #[serde(rename = "projects.empty.hint")]
    ProjectsEmptyHint,
    /// Takes `{path}`.
    #[serde(rename = "projects.error.not_a_folder")]
    ProjectsErrorNotAFolder,
    #[serde(rename = "projects.error.storage")]
    ProjectsErrorStorage,
    #[serde(rename = "toast.dismiss")]
    ToastDismiss,
    #[serde(rename = "sessions.new.open")]
    SessionsNewOpen,
    /// Takes `{name}`.
    #[serde(rename = "sessions.new.title")]
    SessionsNewTitle,
    #[serde(rename = "sessions.new.loading")]
    SessionsNewLoading,
    #[serde(rename = "sessions.new.running_outside")]
    SessionsNewRunningOutside,
    #[serde(rename = "sessions.new.fresh.title")]
    SessionsNewFreshTitle,
    #[serde(rename = "sessions.new.fresh.hint")]
    SessionsNewFreshHint,
    #[serde(rename = "sessions.new.resume.title")]
    SessionsNewResumeTitle,
    #[serde(rename = "sessions.new.resume.empty")]
    SessionsNewResumeEmpty,
    #[serde(rename = "projects.error.has_sessions")]
    ProjectsErrorHasSessions,
    #[serde(rename = "sessions.untitled")]
    SessionsUntitled,
    #[serde(rename = "sessions.state.resting")]
    SessionsStateResting,
    #[serde(rename = "sessions.state.working")]
    SessionsStateWorking,
    #[serde(rename = "sessions.state.your_turn")]
    SessionsStateYourTurn,
    #[serde(rename = "console.composer.placeholder")]
    ConsoleComposerPlaceholder,
    #[serde(rename = "console.composer.send")]
    ConsoleComposerSend,
    #[serde(rename = "console.queued")]
    ConsoleQueued,
    #[serde(rename = "console.withdraw_queued")]
    ConsoleWithdrawQueued,
    #[serde(rename = "console.to_end")]
    ConsoleToEnd,
    #[serde(rename = "console.move_queued")]
    ConsoleMoveQueued,
    #[serde(rename = "console.edit_queued")]
    ConsoleEditQueued,
    #[serde(rename = "console.edit_queued_field")]
    ConsoleEditQueuedField,
    #[serde(rename = "console.edit_queued_hint")]
    ConsoleEditQueuedHint,
    #[serde(rename = "console.save_queued")]
    ConsoleSaveQueued,
    #[serde(rename = "console.changes.show")]
    ConsoleChangesShow,
    #[serde(rename = "console.changes.created")]
    ConsoleChangesCreated,
    #[serde(rename = "console.changes.edited")]
    ConsoleChangesEdited,
    #[serde(rename = "console.changes.deleted")]
    ConsoleChangesDeleted,
    #[serde(rename = "console.changes.no_diff")]
    ConsoleChangesNoDiff,
    /// Takes `{count}`.
    #[serde(rename = "console.changes.all_lines")]
    ConsoleChangesAllLines,
    #[serde(rename = "console.changes.fewer_lines")]
    ConsoleChangesFewerLines,
    /// Takes `{count}`.
    #[serde(rename = "console.changes.more_files")]
    ConsoleChangesMoreFiles,
    /// Takes `{count}`.
    #[serde(rename = "console.changes.not_named")]
    ConsoleChangesNotNamed,
    #[serde(rename = "console.worktree.title")]
    ConsoleWorktreeTitle,
    /// Takes `{start}`.
    #[serde(rename = "console.worktree.from")]
    ConsoleWorktreeFrom,
    /// Takes `{time}`.
    #[serde(rename = "console.worktree.read")]
    ConsoleWorktreeRead,
    #[serde(rename = "console.worktree.gone")]
    ConsoleWorktreeGone,
    /// Takes `{time}`.
    #[serde(rename = "console.worktree.gone_read")]
    ConsoleWorktreeGoneRead,
    #[serde(rename = "console.worktree.no_changes")]
    ConsoleWorktreeNoChanges,
    #[serde(rename = "console.picture.open")]
    ConsolePictureOpen,
    #[serde(rename = "console.picture.before")]
    ConsolePictureBefore,
    #[serde(rename = "console.picture.after")]
    ConsolePictureAfter,
    #[serde(rename = "console.picture.missing")]
    ConsolePictureMissing,
    #[serde(rename = "console.picture.not_shown")]
    ConsolePictureNotShown,
    #[serde(rename = "console.picture.info")]
    ConsolePictureInfo,
    #[serde(rename = "console.tool.running")]
    ConsoleToolRunning,
    #[serde(rename = "console.tool.failed")]
    ConsoleToolFailed,
    #[serde(rename = "console.tool.browse")]
    ConsoleToolBrowse,
    #[serde(rename = "console.tool.called")]
    ConsoleToolCalled,
    #[serde(rename = "console.tool.result")]
    ConsoleToolResult,
    #[serde(rename = "console.tool.succeeded")]
    ConsoleToolSucceeded,
    #[serde(rename = "console.tool.outcome_failed")]
    ConsoleToolOutcomeFailed,
    #[serde(rename = "console.tool.outcome_running")]
    ConsoleToolOutcomeRunning,
    /// Takes `{count}`.
    #[serde(rename = "console.tool.output_lines")]
    ConsoleToolOutputLines,
    /// Takes `{code}`.
    #[serde(rename = "console.tool.exit_code")]
    ConsoleToolExitCode,
    /// Takes `{duration}`.
    #[serde(rename = "console.tool.took")]
    ConsoleToolTook,
    /// Takes `{reason}`.
    #[serde(rename = "console.notice.turn_failed")]
    ConsoleNoticeTurnFailed,
    #[serde(rename = "console.notice.login_needed")]
    ConsoleNoticeLoginNeeded,
    /// Takes `{reason}`.
    #[serde(rename = "console.notice.login_reason")]
    ConsoleNoticeLoginReason,
    #[serde(rename = "console.notice.process_ended")]
    ConsoleNoticeProcessEnded,
    /// Takes `{reason}`.
    #[serde(rename = "console.notice.start_failed")]
    ConsoleNoticeStartFailed,
    #[serde(rename = "sessions.state.needs_you")]
    SessionsStateNeedsYou,
    /// Takes `{tool}`.
    #[serde(rename = "console.permission.title")]
    ConsolePermissionTitle,
    #[serde(rename = "console.permission.allow")]
    ConsolePermissionAllow,
    #[serde(rename = "console.permission.deny")]
    ConsolePermissionDeny,
    #[serde(rename = "console.permission.allowed")]
    ConsolePermissionAllowed,
    #[serde(rename = "console.permission.denied")]
    ConsolePermissionDenied,
    #[serde(rename = "console.question.submit")]
    ConsoleQuestionSubmit,
    #[serde(rename = "console.question.other")]
    ConsoleQuestionOther,
    #[serde(rename = "console.question.recommended")]
    ConsoleQuestionRecommended,
    #[serde(rename = "console.question.next")]
    ConsoleQuestionNext,
    #[serde(rename = "console.question.read")]
    ConsoleQuestionRead,
    #[serde(rename = "console.question.waiting")]
    ConsoleQuestionWaiting,
    #[serde(rename = "console.question.back")]
    ConsoleQuestionBack,
    #[serde(rename = "console.question.hint_one")]
    ConsoleQuestionHintOne,
    #[serde(rename = "console.question.hint_several")]
    ConsoleQuestionHintSeveral,
    #[serde(rename = "console.question.own")]
    ConsoleQuestionOwn,
    #[serde(rename = "console.question.answer")]
    ConsoleQuestionAnswer,
    #[serde(rename = "console.question.answers")]
    ConsoleQuestionAnswers,
    #[serde(rename = "console.request.dropped")]
    ConsoleRequestDropped,
    #[serde(rename = "console.request.error")]
    ConsoleRequestError,
    /// Takes `{title}`.
    #[serde(rename = "sessions.close.label")]
    SessionsCloseLabel,
    #[serde(rename = "sessions.close.confirm")]
    SessionsCloseConfirm,
    #[serde(rename = "sessions.close.yes")]
    SessionsCloseYes,
    /// Takes `{count}`.
    #[serde(rename = "app.quit.confirm")]
    AppQuitConfirm,
    #[serde(rename = "app.quit.yes")]
    AppQuitYes,
    #[serde(rename = "dialog.cancel")]
    DialogCancel,
    #[serde(rename = "dialog.sure")]
    DialogSure,
    #[serde(rename = "console.empty.title")]
    ConsoleEmptyTitle,
    /// Takes `{name}`.
    #[serde(rename = "projects.menu")]
    ProjectsMenu,
    #[serde(rename = "console.code.copy")]
    ConsoleCodeCopy,
    /// The button in the margin of an answer that copies it as Markdown.
    #[serde(rename = "console.answer.copy")]
    ConsoleAnswerCopy,
    #[serde(rename = "console.user.copy")]
    ConsoleUserCopy,
    #[serde(rename = "console.code.copied")]
    ConsoleCodeCopied,
    #[serde(rename = "console.loading")]
    ConsoleLoading,
    #[serde(rename = "console.fresh.title")]
    ConsoleFreshTitle,
    #[serde(rename = "console.fresh.flight")]
    ConsoleFreshFlight,
    #[serde(rename = "console.fresh.number")]
    ConsoleFreshNumber,
    #[serde(rename = "console.fresh.destination")]
    ConsoleFreshDestination,
    #[serde(rename = "console.fresh.status")]
    ConsoleFreshStatus,
    #[serde(rename = "console.fresh.boarding")]
    ConsoleFreshBoarding,
    #[serde(rename = "console.fresh.departed")]
    ConsoleFreshDeparted,
    /// Destinations for the boarding pass, at most ten letters each, divided by `|`.
    #[serde(rename = "console.fresh.goals")]
    ConsoleFreshGoals,
    /// Things worth knowing, one of them under the board or the pass, divided by `|`.
    #[serde(rename = "console.fresh.facts")]
    ConsoleFreshFacts,
    /// The board of the start: what is being read, in capitals like the board of an airport.
    #[serde(rename = "start.projects")]
    StartProjects,
    #[serde(rename = "start.sessions")]
    StartSessions,
    #[serde(rename = "start.limits")]
    StartLimits,
    #[serde(rename = "start.conflicts")]
    StartConflicts,
    #[serde(rename = "start.favorites")]
    StartFavorites,
    #[serde(rename = "start.loading")]
    StartLoading,
    #[serde(rename = "start.ready")]
    StartReady,
    /// Stands at the head of the board once everything is read.
    #[serde(rename = "start.cleared")]
    StartCleared,
    #[serde(rename = "start_page.last")]
    StartPageLast,
    #[serde(rename = "start_page.project")]
    StartPageProject,
    #[serde(rename = "start_page.news")]
    StartPageNews,
    #[serde(rename = "start_page.no_sessions")]
    StartPageNoSessions,
    /// Takes `{text}`, the last message the user wrote.
    #[serde(rename = "start_page.you")]
    StartPageYou,
    /// What a flight on the board of the start page says, at most twelve letters each.
    #[serde(rename = "start_page.status.needs_you")]
    StartPageStatusNeedsYou,
    #[serde(rename = "start_page.status.your_turn")]
    StartPageStatusYourTurn,
    #[serde(rename = "start_page.status.working")]
    StartPageStatusWorking,
    #[serde(rename = "start_page.status.background")]
    StartPageStatusBackground,
    #[serde(rename = "start_page.status.in_terminal")]
    StartPageStatusInTerminal,
    #[serde(rename = "start_page.status.suggestion")]
    StartPageStatusSuggestion,
    /// Takes `{percent}`.
    #[serde(rename = "start_page.status.context")]
    StartPageStatusContext,
    #[serde(rename = "start_page.status.resting")]
    StartPageStatusResting,
    #[serde(rename = "console.fresh.pass")]
    ConsoleFreshPass,
    #[serde(rename = "console.fresh.from")]
    ConsoleFreshFrom,
    #[serde(rename = "console.fresh.to")]
    ConsoleFreshTo,
    #[serde(rename = "start_page.show")]
    StartPageShow,
    /// Takes `{version}`.
    #[serde(rename = "start_page.claude.available")]
    StartPageClaudeAvailable,
    #[serde(rename = "start_page.claude.update")]
    StartPageClaudeUpdate,
    #[serde(rename = "start_page.claude.running")]
    StartPageClaudeRunning,
    /// Takes `{version}`.
    #[serde(rename = "start_page.claude.done")]
    StartPageClaudeDone,
    #[serde(rename = "start_page.claude.restart")]
    StartPageClaudeRestart,
    #[serde(rename = "start_page.claude.failed")]
    StartPageClaudeFailed,
    #[serde(rename = "start_page.claude.no_reason")]
    StartPageClaudeNoReason,
    #[serde(rename = "start_page.claude.retry")]
    StartPageClaudeRetry,
    /// Takes `{count}`.
    #[serde(rename = "console.code.more_lines")]
    ConsoleCodeMoreLines,
    #[serde(rename = "console.code.show_all")]
    ConsoleCodeShowAll,
    #[serde(rename = "console.code.fewer_lines")]
    ConsoleCodeFewerLines,
    /// Takes `{name}`.
    #[serde(rename = "console.tool.open")]
    ConsoleToolOpen,
    #[serde(rename = "console.tool.back")]
    ConsoleToolBack,
    #[serde(rename = "console.tool.previous")]
    ConsoleToolPrevious,
    #[serde(rename = "console.tool.next")]
    ConsoleToolNext,
    /// Takes `{position}` and `{count}`.
    #[serde(rename = "console.tool.position")]
    ConsoleToolPosition,
    #[serde(rename = "console.tool.output")]
    ConsoleToolOutput,
    #[serde(rename = "console.tool.no_output")]
    ConsoleToolNoOutput,
    #[serde(rename = "console.tool.output_shortened")]
    ConsoleToolOutputShortened,
    #[serde(rename = "console.tool.unknown")]
    ConsoleToolUnknown,
    #[serde(rename = "usage.title")]
    UsageTitle,
    #[serde(rename = "usage.five_hour")]
    UsageFiveHour,
    #[serde(rename = "usage.seven_day")]
    UsageSevenDay,
    /// Takes `{when}`.
    #[serde(rename = "usage.resets")]
    UsageResets,
    /// Takes `{limit}`, `{percent}` and `{when}`.
    #[serde(rename = "usage.spoken")]
    UsageSpoken,
    #[serde(rename = "usage.empty")]
    UsageEmpty,
    /// Takes `{account}`.
    #[serde(rename = "usage.refresh")]
    UsageRefresh,
    /// Takes `{account}`.
    #[serde(rename = "usage.error.unknown_account")]
    UsageErrorUnknownAccount,
    /// Takes `{account}` and `{reason}`.
    #[serde(rename = "usage.error.not_asked")]
    UsageErrorNotAsked,
    /// Takes `{account}`.
    #[serde(rename = "usage.error.not_understood")]
    UsageErrorNotUnderstood,
    /// Takes `{count}`.
    #[serde(rename = "stashes.open")]
    StashesOpen,
    /// Takes `{name}`.
    #[serde(rename = "stashes.title")]
    StashesTitle,
    #[serde(rename = "stashes.empty")]
    StashesEmpty,
    /// Takes `{branch}`.
    #[serde(rename = "stashes.branch")]
    StashesBranch,
    #[serde(rename = "stashes.shortened")]
    StashesShortened,
    #[serde(rename = "stashes.unknown")]
    StashesUnknown,
    #[serde(rename = "dialog.close")]
    DialogClose,
    #[serde(rename = "dialog.whole")]
    DialogWhole,
    #[serde(rename = "dialog.resize")]
    DialogResize,
    #[serde(rename = "dialog.split")]
    DialogSplit,
    #[serde(rename = "console.history.open")]
    ConsoleHistoryOpen,
    #[serde(rename = "console.history.title")]
    ConsoleHistoryTitle,
    #[serde(rename = "console.history.search")]
    ConsoleHistorySearch,
    #[serde(rename = "console.history.empty")]
    ConsoleHistoryEmpty,
    #[serde(rename = "timeline.open")]
    TimelineOpen,
    /// Takes `{title}`.
    #[serde(rename = "timeline.title.session")]
    TimelineTitleSession,
    /// Takes `{name}`.
    #[serde(rename = "timeline.title.project")]
    TimelineTitleProject,
    #[serde(rename = "timeline.empty")]
    TimelineEmpty,
    #[serde(rename = "timeline.kind.file_created")]
    TimelineKindFileCreated,
    #[serde(rename = "timeline.kind.file_changed")]
    TimelineKindFileChanged,
    #[serde(rename = "timeline.kind.file_deleted")]
    TimelineKindFileDeleted,
    #[serde(rename = "timeline.kind.branch_created")]
    TimelineKindBranchCreated,
    #[serde(rename = "timeline.kind.branch_updated")]
    TimelineKindBranchUpdated,
    #[serde(rename = "timeline.kind.branch_deleted")]
    TimelineKindBranchDeleted,
    #[serde(rename = "timeline.kind.commit")]
    TimelineKindCommit,
    #[serde(rename = "timeline.kind.push")]
    TimelineKindPush,
    #[serde(rename = "timeline.kind.stash_created")]
    TimelineKindStashCreated,
    #[serde(rename = "timeline.kind.stash_updated")]
    TimelineKindStashUpdated,
    #[serde(rename = "timeline.kind.stash_deleted")]
    TimelineKindStashDeleted,
    #[serde(rename = "timeline.kind.question")]
    TimelineKindQuestion,
    /// Takes `{name}`.
    #[serde(rename = "editor.text")]
    EditorText,
    /// Takes `{line}` and `{column}`.
    #[serde(rename = "editor.place")]
    EditorPlace,
    /// Takes `{count}`.
    #[serde(rename = "editor.selected")]
    EditorSelected,
    #[serde(rename = "editor.search")]
    EditorSearch,
    #[serde(rename = "editor.take_back")]
    EditorTakeBack,
    #[serde(rename = "editor.decided")]
    EditorDecided,
    #[serde(rename = "editor.error")]
    EditorError,
    #[serde(rename = "editor.status.saved")]
    EditorStatusSaved,
    #[serde(rename = "editor.status.unsaved")]
    EditorStatusUnsaved,
    #[serde(rename = "editor.status.claude")]
    EditorStatusClaude,
    #[serde(rename = "editor.status.conflict")]
    EditorStatusConflict,
    /// Takes `{reason}`.
    #[serde(rename = "editor.status.failed")]
    EditorStatusFailed,
    #[serde(rename = "editor.status.locked")]
    EditorStatusLocked,
    #[serde(rename = "editor.status.gone")]
    EditorStatusGone,
    #[serde(rename = "editor.locked.outside")]
    EditorLockedOutside,
    #[serde(rename = "editor.locked.too_large")]
    EditorLockedTooLarge,
    #[serde(rename = "editor.locked.line_ends")]
    EditorLockedLineEnds,
    /// Takes `{current}` and `{total}`.
    #[serde(rename = "editor.change.count")]
    EditorChangeCount,
    #[serde(rename = "editor.change.previous")]
    EditorChangePrevious,
    #[serde(rename = "editor.change.next")]
    EditorChangeNext,
    #[serde(rename = "editor.conflict.title")]
    EditorConflictTitle,
    #[serde(rename = "editor.conflict.deleted")]
    EditorConflictDeleted,
    #[serde(rename = "editor.conflict.hint")]
    EditorConflictHint,
    #[serde(rename = "editor.conflict.mine")]
    EditorConflictMine,
    #[serde(rename = "editor.conflict.theirs")]
    EditorConflictTheirs,
    #[serde(rename = "editor.conflict.together")]
    EditorConflictTogether,
    #[serde(rename = "editor.conflict.delete")]
    EditorConflictDelete,
    #[serde(rename = "editor.conflict.choose")]
    EditorConflictChoose,
    /// Takes `{number}` and `{total}`.
    #[serde(rename = "editor.conflict.spot")]
    EditorConflictSpot,
    #[serde(rename = "editor.conflict.my_lines")]
    EditorConflictMyLines,
    #[serde(rename = "editor.conflict.their_lines")]
    EditorConflictTheirLines,
    #[serde(rename = "editor.conflict.no_lines")]
    EditorConflictNoLines,
    #[serde(rename = "editor.conflict.apply")]
    EditorConflictApply,
    #[serde(rename = "editor.conflict.back")]
    EditorConflictBack,
    #[serde(rename = "editor.server.off")]
    EditorServerOff,
    #[serde(rename = "editor.server.incomplete")]
    EditorServerIncomplete,
    #[serde(rename = "editor.server.reading")]
    EditorServerReading,
    #[serde(rename = "editor.server.unknown")]
    EditorServerUnknown,
    #[serde(rename = "editor.server.settings")]
    EditorServerSettings,
    /// Takes `{count}`.
    #[serde(rename = "editor.problems.errors")]
    EditorProblemsErrors,
    /// Takes `{count}`.
    #[serde(rename = "editor.problems.warnings")]
    EditorProblemsWarnings,
    #[serde(rename = "editor.problems.next")]
    EditorProblemsNext,
    #[serde(rename = "editor.to_claude.action")]
    EditorToClaudeAction,
    /// Takes `{name}`, `{number}` and `{lines}`.
    #[serde(rename = "editor.to_claude.label")]
    EditorToClaudeLabel,
    #[serde(rename = "editor.to_claude.done")]
    EditorToClaudeDone,
    /// Takes `{name}`.
    #[serde(rename = "editor.rename.title")]
    EditorRenameTitle,
    #[serde(rename = "editor.rename.field")]
    EditorRenameField,
    #[serde(rename = "editor.rename.run")]
    EditorRenameRun,
    #[serde(rename = "editor.rename.searching")]
    EditorRenameSearching,
    /// Takes `{places}` and `{files}`.
    #[serde(rename = "editor.rename.count")]
    EditorRenameCount,
    /// Takes `{name}`.
    #[serde(rename = "editor.rename.file")]
    EditorRenameFile,
    /// Takes `{name}`.
    #[serde(rename = "editor.rename.folder")]
    EditorRenameFolder,
    #[serde(rename = "editor.rename.none")]
    EditorRenameNone,
    #[serde(rename = "editor.rename.no_answer")]
    EditorRenameNoAnswer,
    #[serde(rename = "editor.rename.failed")]
    EditorRenameFailed,
    /// Takes `{path}`.
    #[serde(rename = "editor.rename.foreign")]
    EditorRenameForeign,
    /// Takes `{name}`.
    #[serde(rename = "editor.rename.outdated")]
    EditorRenameOutdated,
    /// Takes `{name}`.
    #[serde(rename = "editor.rename.unsaved")]
    EditorRenameUnsaved,
    /// Takes `{name}`.
    #[serde(rename = "editor.rename.claude")]
    EditorRenameClaude,
    /// Takes `{reason}`.
    #[serde(rename = "editor.rename.not_written")]
    EditorRenameNotWritten,
    /// Takes `{files}`.
    #[serde(rename = "editor.rename.left")]
    EditorRenameLeft,
    /// Takes `{old}` and `{new}`.
    #[serde(rename = "editor.rename.done")]
    EditorRenameDone,
    #[serde(rename = "editor.rename.undo")]
    EditorRenameUndo,
    #[serde(rename = "editor.rename.undone")]
    EditorRenameUndone,
    /// Takes `{path}`.
    #[serde(rename = "file.open")]
    FileOpen,
    #[serde(rename = "file.missing")]
    FileMissing,
    #[serde(rename = "file.not_text")]
    FileNotText,
    /// Takes `{width}`, `{height}`, `{size}` and `{format}`.
    #[serde(rename = "file.image.info")]
    FileImageInfo,
    #[serde(rename = "file.image.fit")]
    FileImageFit,
    #[serde(rename = "file.image.actual")]
    FileImageActual,
    #[serde(rename = "file.image.strip")]
    FileImageStrip,
    /// Takes `{name}`.
    #[serde(rename = "file.image.show")]
    FileImageShow,
    #[serde(rename = "file.shortened")]
    FileShortened,
    #[serde(rename = "window.minimize")]
    WindowMinimize,
    #[serde(rename = "window.maximize")]
    WindowMaximize,
    #[serde(rename = "window.close")]
    WindowClose,
    /// Takes `{title}`.
    #[serde(rename = "sessions.rename.label")]
    SessionsRenameLabel,
    #[serde(rename = "sessions.rename.field")]
    SessionsRenameField,
    #[serde(rename = "links.intro")]
    LinksIntro,
    #[serde(rename = "links.browser")]
    LinksBrowser,
    #[serde(rename = "links.system")]
    LinksSystem,
    #[serde(rename = "links.profile")]
    LinksProfile,
    #[serde(rename = "links.last_profile")]
    LinksLastProfile,
    #[serde(rename = "links.profile_gone")]
    LinksProfileGone,
    #[serde(rename = "links.domains")]
    LinksDomains,
    #[serde(rename = "links.domains_hint")]
    LinksDomainsHint,
    #[serde(rename = "links.domain")]
    LinksDomain,
    /// Takes `{domain}`.
    #[serde(rename = "links.domain_profile")]
    LinksDomainProfile,
    #[serde(rename = "links.new_profile")]
    LinksNewProfile,
    #[serde(rename = "links.add")]
    LinksAdd,
    /// Takes `{domain}`.
    #[serde(rename = "links.remove")]
    LinksRemove,
    #[serde(rename = "links.error.no_domain")]
    LinksErrorNoDomain,
    #[serde(rename = "links.error.not_stored")]
    LinksErrorNotStored,
    #[serde(rename = "links.error.load")]
    LinksErrorLoad,
    /// Takes `{title}`.
    #[serde(rename = "sessions.menu")]
    SessionsMenu,
    #[serde(rename = "sessions.rename.open")]
    SessionsRenameOpen,
    #[serde(rename = "sessions.pin.on")]
    SessionsPinOn,
    #[serde(rename = "sessions.pin.off")]
    SessionsPinOff,
    #[serde(rename = "sessions.pin.mark")]
    SessionsPinMark,
    #[serde(rename = "sessions.mute.on")]
    SessionsMuteOn,
    #[serde(rename = "sessions.mute.off")]
    SessionsMuteOff,
    #[serde(rename = "sessions.mute.mark")]
    SessionsMuteMark,
    #[serde(rename = "console.details.label")]
    ConsoleDetailsLabel,
    /// Takes `{percent}`.
    #[serde(rename = "console.details.context")]
    ConsoleDetailsContext,
    /// Takes `{tokens}`.
    #[serde(rename = "console.details.tokens")]
    ConsoleDetailsTokens,
    /// Takes `{amount}`.
    #[serde(rename = "console.details.cost")]
    ConsoleDetailsCost,
    #[serde(rename = "console.commands.label")]
    ConsoleCommandsLabel,
    #[serde(rename = "console.commands.skill")]
    ConsoleCommandsSkill,
    #[serde(rename = "console.commands.tower")]
    ConsoleCommandsTower,
    #[serde(rename = "console.commands.claude_account")]
    ConsoleCommandsClaudeAccount,
    #[serde(rename = "console.commands.game")]
    ConsoleCommandsGame,
    #[serde(rename = "game.title")]
    GameTitle,
    #[serde(rename = "game.loading")]
    GameLoading,
    #[serde(rename = "game.not_loaded")]
    GameNotLoaded,
    #[serde(rename = "game.not_kept")]
    GameNotKept,
    #[serde(rename = "game.key_sail")]
    GameKeySail,
    #[serde(rename = "game.key_salvage")]
    GameKeySalvage,
    #[serde(rename = "game.key_space")]
    GameKeySpace,
    #[serde(rename = "game.key_hut")]
    GameKeyHut,
    #[serde(rename = "game.key_hold")]
    GameKeyHold,
    #[serde(rename = "console.notice.compacted")]
    ConsoleNoticeCompacted,
    #[serde(rename = "console.notice.compacted_summary")]
    ConsoleNoticeCompactedSummary,
    #[serde(rename = "sessions.state.in_terminal")]
    SessionsStateInTerminal,
    #[serde(rename = "sessions.state.background")]
    SessionsStateBackground,
    #[serde(rename = "terminal.open")]
    TerminalOpen,
    #[serde(rename = "terminal.open_label")]
    TerminalOpenLabel,
    #[serde(rename = "terminal.title")]
    TerminalTitle,
    #[serde(rename = "terminal.hint")]
    TerminalHint,
    #[serde(rename = "terminal.back")]
    TerminalBack,
    #[serde(rename = "terminal.error.at_work")]
    TerminalErrorAtWork,
    /// Takes `{reason}`.
    #[serde(rename = "terminal.error.not_started")]
    TerminalErrorNotStarted,
    #[serde(rename = "console.details.model_menu")]
    ConsoleDetailsModelMenu,
    #[serde(rename = "console.details.effort")]
    ConsoleDetailsEffort,
    #[serde(rename = "console.details.effort_menu")]
    ConsoleDetailsEffortMenu,
    #[serde(rename = "console.details.compact")]
    ConsoleDetailsCompact,
    #[serde(rename = "console.details.compact_label")]
    ConsoleDetailsCompactLabel,
    #[serde(rename = "console.details.model_unknown")]
    ConsoleDetailsModelUnknown,
    /// Takes `{mode}` and `{reason}`.
    #[serde(rename = "console.notice.mode_refused")]
    ConsoleNoticeModeRefused,
    #[serde(rename = "console.details.mode_menu")]
    ConsoleDetailsModeMenu,
    #[serde(rename = "console.details.mode_unknown")]
    ConsoleDetailsModeUnknown,
    #[serde(rename = "console.mode.default")]
    ConsoleModeDefault,
    #[serde(rename = "console.mode.accept_edits")]
    ConsoleModeAcceptEdits,
    #[serde(rename = "console.mode.plan")]
    ConsoleModePlan,
    #[serde(rename = "console.mode.auto")]
    ConsoleModeAuto,
    #[serde(rename = "console.mode.dont_ask")]
    ConsoleModeDontAsk,
    #[serde(rename = "console.mode.bypass_permissions")]
    ConsoleModeBypassPermissions,
    #[serde(rename = "console.tool.steps")]
    ConsoleToolSteps,
    /// Takes `{count}`.
    #[serde(rename = "console.tool.step_count")]
    ConsoleToolStepCount,
    #[serde(rename = "sidebar.collapse")]
    SidebarCollapse,
    #[serde(rename = "sidebar.expand")]
    SidebarExpand,
    /// Takes `{limit}` and `{percent}`.
    #[serde(rename = "usage.ring")]
    UsageRing,
    #[serde(rename = "console.notice.turn_stopped")]
    ConsoleNoticeTurnStopped,
    /// Label of the button that records as long as it is held.
    #[serde(rename = "dictation.start")]
    DictationStart,
    /// The microphone is opened but gives no sound yet.
    #[serde(rename = "dictation.opening")]
    DictationOpening,
    /// The microphone gives sound.
    #[serde(rename = "dictation.listening")]
    DictationListening,
    /// The speech is being turned into text.
    #[serde(rename = "dictation.recognizing")]
    DictationRecognizing,
    /// The key or button was only pressed, not held.
    #[serde(rename = "dictation.hold")]
    DictationHold,
    /// Nobody spoke.
    #[serde(rename = "dictation.nothing")]
    DictationNothing,
    /// What helps when nothing was understood.
    #[serde(rename = "dictation.nothing_hint")]
    DictationNothingHint,
    /// How to dictate, after a press too short. Takes `{key}`.
    #[serde(rename = "dictation.hold_hint")]
    DictationHoldHint,
    /// Follows the Enter key while a dictated message is about to go out.
    #[serde(rename = "dictation.sends_now")]
    DictationSendsNow,
    /// Follows the Escape key while a dictated message is about to go out.
    #[serde(rename = "dictation.stops_sending")]
    DictationStopsSending,
    /// Letting go puts the text into the message.
    #[serde(rename = "dictation.let_go")]
    DictationLetGo,
    /// Letting go sends the text at once.
    #[serde(rename = "dictation.let_go_send")]
    DictationLetGoSend,
    /// Follows the Escape key: it throws the recording away.
    #[serde(rename = "dictation.discards")]
    DictationDiscards,
    /// Follows the Escape key: it stops the recognition.
    #[serde(rename = "dictation.stops")]
    DictationStops,
    /// Said as the last word, it sends the message.
    #[serde(rename = "dictation.setup.language_title")]
    DictationSetupLanguageTitle,
    #[serde(rename = "dictation.setup.language_hint")]
    DictationSetupLanguageHint,
    #[serde(rename = "dictation.setup.language.de")]
    DictationSetupLanguageDe,
    #[serde(rename = "dictation.setup.language.en")]
    DictationSetupLanguageEn,
    #[serde(rename = "dictation.send_word")]
    DictationSendWord,
    /// The message goes out in a moment, unless the user stops it.
    #[serde(rename = "dictation.sending")]
    DictationSending,
    /// No program to record with.
    #[serde(rename = "dictation.error.no_recorder")]
    DictationErrorNoRecorder,
    /// The recorder did not start.
    #[serde(rename = "dictation.error.recorder")]
    DictationErrorRecorder,
    /// Only silence came from the system, not even noise.
    #[serde(rename = "dictation.error.no_signal")]
    DictationErrorNoSignal,
    /// No speech engine is installed.
    #[serde(rename = "dictation.error.not_installed")]
    DictationErrorNotInstalled,
    /// The engine has no model.
    #[serde(rename = "dictation.error.model_missing")]
    DictationErrorModelMissing,
    /// The engine did not start or answer.
    #[serde(rename = "dictation.error.failed")]
    DictationErrorFailed,
    #[serde(rename = "dictation.key.control")]
    DictationKeyControl,
    #[serde(rename = "dictation.key.alt")]
    DictationKeyAlt,
    #[serde(rename = "dictation.key.shift")]
    DictationKeyShift,
    #[serde(rename = "dictation.key.meta")]
    DictationKeyMeta,
    #[serde(rename = "dictation.key.space")]
    DictationKeySpace,
    #[serde(rename = "favorites.title")]
    FavoritesTitle,
    /// Keeps an answer.
    #[serde(rename = "favorites.keep")]
    FavoritesKeep,
    /// Lets go of an answer that is kept.
    #[serde(rename = "favorites.kept")]
    FavoritesKept,
    #[serde(rename = "favorites.search")]
    FavoritesSearch,
    #[serde(rename = "favorites.count")]
    FavoritesCount,
    #[serde(rename = "favorites.this_session")]
    FavoritesThisSession,
    #[serde(rename = "favorites.empty")]
    FavoritesEmpty,
    #[serde(rename = "favorites.empty_session")]
    FavoritesEmptySession,
    #[serde(rename = "favorites.no_match")]
    FavoritesNoMatch,
    #[serde(rename = "favorites.show")]
    FavoritesShow,
    #[serde(rename = "favorites.remove")]
    FavoritesRemove,
    #[serde(rename = "favorites.confirm")]
    FavoritesConfirm,
    #[serde(rename = "favorites.error.storage")]
    FavoritesErrorStorage,
    #[serde(rename = "favorites.error.project_gone")]
    FavoritesErrorProjectGone,
    #[serde(rename = "favorites.error.conversation_gone")]
    FavoritesErrorConversationGone,
    #[serde(rename = "favorites.error.running_outside")]
    FavoritesErrorRunningOutside,
    #[serde(rename = "dictation.setup.send_title")]
    DictationSetupSendTitle,
    #[serde(rename = "dictation.setup.send_hint")]
    DictationSetupSendHint,
    #[serde(rename = "dictation.setup.key_title")]
    DictationSetupKeyTitle,
    #[serde(rename = "dictation.setup.key_hint")]
    DictationSetupKeyHint,
    #[serde(rename = "dictation.setup.key_waiting")]
    DictationSetupKeyWaiting,
    #[serde(rename = "dictation.setup.key_press")]
    DictationSetupKeyPress,
    #[serde(rename = "dictation.setup.key_change")]
    DictationSetupKeyChange,
    #[serde(rename = "dictation.setup.key_reset")]
    DictationSetupKeyReset,
    #[serde(rename = "dictation.setup.key_refused.plain")]
    DictationSetupKeyRefusedPlain,
    #[serde(rename = "dictation.setup.key_refused.taken")]
    DictationSetupKeyRefusedTaken,
    #[serde(rename = "dictation.setup.title")]
    DictationSetupTitle,
    #[serde(rename = "dictation.setup.intro")]
    DictationSetupIntro,
    #[serde(rename = "dictation.setup.install")]
    DictationSetupInstall,
    #[serde(rename = "dictation.setup.not_offered")]
    DictationSetupNotOffered,
    #[serde(rename = "dictation.setup.model")]
    DictationSetupModel,
    #[serde(rename = "dictation.setup.model_load_label")]
    DictationSetupModelLoadLabel,
    #[serde(rename = "dictation.setup.model_hint.turbo_q5")]
    DictationSetupModelHintTurboQ5,
    #[serde(rename = "dictation.setup.model_hint.turbo_q8")]
    DictationSetupModelHintTurboQ8,
    #[serde(rename = "dictation.setup.model_installed")]
    DictationSetupModelInstalled,
    #[serde(rename = "dictation.setup.model_remove_label")]
    DictationSetupModelRemoveLabel,
    #[serde(rename = "dictation.setup.model_load")]
    DictationSetupModelLoad,
    #[serde(rename = "dictation.setup.model_loading")]
    DictationSetupModelLoading,
    #[serde(rename = "dictation.setup.model_checking")]
    DictationSetupModelChecking,
    #[serde(rename = "dictation.setup.model_remove")]
    DictationSetupModelRemove,
    #[serde(rename = "dictation.setup.model_ready")]
    DictationSetupModelReady,
    #[serde(rename = "dictation.setup.device_title")]
    DictationSetupDeviceTitle,
    #[serde(rename = "dictation.setup.device.npu")]
    DictationSetupDeviceNpu,
    #[serde(rename = "dictation.setup.device.graphics")]
    DictationSetupDeviceGraphics,
    #[serde(rename = "dictation.setup.device.cpu")]
    DictationSetupDeviceCpu,
    #[serde(rename = "dictation.setup.device.unknown")]
    DictationSetupDeviceUnknown,
    #[serde(rename = "dictation.setup.npu_unused")]
    DictationSetupNpuUnused,
    #[serde(rename = "dictation.setup.release_title")]
    DictationSetupReleaseTitle,
    #[serde(rename = "dictation.setup.release_hint")]
    DictationSetupReleaseHint,
    #[serde(rename = "dictation.setup.release.never")]
    DictationSetupReleaseNever,
    #[serde(rename = "dictation.setup.release.one_minute")]
    DictationSetupReleaseOneMinute,
    #[serde(rename = "dictation.setup.release.ten_minutes")]
    DictationSetupReleaseTenMinutes,
    #[serde(rename = "dictation.setup.release.one_hour")]
    DictationSetupReleaseOneHour,
    #[serde(rename = "dictation.setup.error.no_loader")]
    DictationSetupErrorNoLoader,
    #[serde(rename = "dictation.setup.error.damaged")]
    DictationSetupErrorDamaged,
    #[serde(rename = "dictation.setup.error.model")]
    DictationSetupErrorModel,
    #[serde(rename = "dictation.setup.error.release")]
    DictationSetupErrorRelease,
    #[serde(rename = "dictation.setup.error.setup")]
    DictationSetupErrorSetup,
    #[serde(rename = "console.composer.stop")]
    ConsoleComposerStop,
    #[serde(rename = "console.composer.stop_label")]
    ConsoleComposerStopLabel,
    #[serde(rename = "background.title")]
    BackgroundTitle,
    /// Takes `{description}`.
    #[serde(rename = "background.stop")]
    BackgroundStop,
    /// Takes `{count}`. The counts stand on the button, one text for one and one for more (spec 0033, HZ2).
    #[serde(rename = "background.shells.one")]
    BackgroundShellsOne,
    /// Takes `{count}`.
    #[serde(rename = "background.shells.many")]
    BackgroundShellsMany,
    /// Takes `{count}`.
    #[serde(rename = "background.agents.one")]
    BackgroundAgentsOne,
    /// Takes `{count}`.
    #[serde(rename = "background.agents.many")]
    BackgroundAgentsMany,
    /// Takes `{count}`.
    #[serde(rename = "background.workflows.one")]
    BackgroundWorkflowsOne,
    /// Takes `{count}`.
    #[serde(rename = "background.workflows.many")]
    BackgroundWorkflowsMany,
    /// Takes `{count}`.
    #[serde(rename = "background.others.one")]
    BackgroundOthersOne,
    /// Takes `{count}`.
    #[serde(rename = "background.others.many")]
    BackgroundOthersMany,
    /// The heading of a kind in the list (spec 0033, HL2).
    #[serde(rename = "background.group.shells")]
    BackgroundGroupShells,
    #[serde(rename = "background.group.agents")]
    BackgroundGroupAgents,
    #[serde(rename = "background.group.workflows")]
    BackgroundGroupWorkflows,
    #[serde(rename = "background.group.others")]
    BackgroundGroupOthers,
    /// Takes `{done}` and `{all}`.
    #[serde(rename = "background.workflow_done")]
    BackgroundWorkflowDone,
    #[serde(rename = "console.tool.stop_task")]
    ConsoleToolStopTask,
    #[serde(rename = "timeline.title.all")]
    TimelineTitleAll,
    /// Takes `{title}`.
    #[serde(rename = "stashes.origin")]
    StashesOrigin,
    #[serde(rename = "timeline.search")]
    TimelineSearch,
    #[serde(rename = "timeline.no_match")]
    TimelineNoMatch,
    /// Takes `{shown}` and `{total}`.
    #[serde(rename = "timeline.count")]
    TimelineCount,
    #[serde(rename = "timeline.filter_label")]
    TimelineFilterLabel,
    #[serde(rename = "timeline.filter.all")]
    TimelineFilterAll,
    #[serde(rename = "timeline.filter.files")]
    TimelineFilterFiles,
    #[serde(rename = "timeline.filter.branches")]
    TimelineFilterBranches,
    #[serde(rename = "timeline.filter.commits")]
    TimelineFilterCommits,
    #[serde(rename = "timeline.filter.stashes")]
    TimelineFilterStashes,
    #[serde(rename = "timeline.filter.questions")]
    TimelineFilterQuestions,
    #[serde(rename = "timeline.filter.failed")]
    TimelineFilterFailed,
    #[serde(rename = "file.preview")]
    FilePreview,
    #[serde(rename = "file.source")]
    FileSource,
    #[serde(rename = "file.view_label")]
    FileViewLabel,
    #[serde(rename = "file.front_matter")]
    FileFrontMatter,
    #[serde(rename = "console.activity.working")]
    ConsoleActivityWorking,
    /// The turn is over, but work Claude started goes on beside it (spec 0033, HZ6).
    #[serde(rename = "console.activity.background")]
    ConsoleActivityBackground,
    /// Takes `{time}`, e.g. `1:05`.
    #[serde(rename = "console.activity.elapsed")]
    ConsoleActivityElapsed,
    /// Takes `{time}`.
    #[serde(rename = "console.activity.spoken")]
    ConsoleActivitySpoken,
    /// Takes `{count}`, e.g. `2,3k`.
    #[serde(rename = "console.activity.tokens")]
    ConsoleActivityTokens,
    #[serde(rename = "views.label")]
    ViewsLabel,
    #[serde(rename = "views.conversation")]
    ViewsConversation,
    #[serde(rename = "views.commands")]
    ViewsCommands,
    #[serde(rename = "views.commands_empty")]
    ViewsCommandsEmpty,
    #[serde(rename = "views.commands_loading")]
    ViewsCommandsLoading,
    #[serde(rename = "pdf.one_page")]
    PdfOnePage,
    #[serde(rename = "pdf.page_count")]
    PdfPageCount,
    #[serde(rename = "pdf.open_with")]
    PdfOpenWith,
    /// What a click on a PDF named in an answer does.
    #[serde(rename = "pdf.view")]
    PdfView,
    #[serde(rename = "pdf.save")]
    PdfSave,
    #[serde(rename = "pdf.zoom")]
    PdfZoom,
    #[serde(rename = "pdf.fit_width")]
    PdfFitWidth,
    #[serde(rename = "pdf.fit_page")]
    PdfFitPage,
    #[serde(rename = "pdf.smaller")]
    PdfSmaller,
    #[serde(rename = "pdf.larger")]
    PdfLarger,
    #[serde(rename = "pdf.pages")]
    PdfPages,
    #[serde(rename = "pdf.go_to_page")]
    PdfGoToPage,
    #[serde(rename = "pdf.previous")]
    PdfPrevious,
    #[serde(rename = "pdf.next")]
    PdfNext,
    #[serde(rename = "pdf.place")]
    PdfPlace,
    #[serde(rename = "pdf.files")]
    PdfFiles,
    #[serde(rename = "pdf.file_view")]
    PdfFileView,
    #[serde(rename = "pdf.file_save")]
    PdfFileSave,
    #[serde(rename = "pdf.file_open")]
    PdfFileOpen,
    #[serde(rename = "pdf.file_program")]
    PdfFileProgram,
    #[serde(rename = "pdf.more_files")]
    PdfMoreFiles,
    #[serde(rename = "pdf.save_all")]
    PdfSaveAll,
    #[serde(rename = "pdf.taken")]
    PdfTaken,
    #[serde(rename = "pdf.overwrite")]
    PdfOverwrite,
    #[serde(rename = "pdf.skip")]
    PdfSkip,
    #[serde(rename = "pdf.cancel")]
    PdfCancel,
    #[serde(rename = "pdf.saved")]
    PdfSaved,
    #[serde(rename = "pdf.from")]
    PdfFrom,
    #[serde(rename = "pdf.loading")]
    PdfLoading,
    #[serde(rename = "pdf.missing")]
    PdfMissing,
    #[serde(rename = "pdf.not_shown")]
    PdfNotShown,
    #[serde(rename = "pdf.reason.damaged")]
    PdfReasonDamaged,
    #[serde(rename = "pdf.reason.locked")]
    PdfReasonLocked,
    #[serde(rename = "pdf.reason.too_large")]
    PdfReasonTooLarge,
    #[serde(rename = "pdf.error.not_there")]
    PdfErrorNotThere,
    #[serde(rename = "pdf.error.not_written")]
    PdfErrorNotWritten,
    #[serde(rename = "pdf.error.not_opened")]
    PdfErrorNotOpened,
    #[serde(rename = "views.news")]
    ViewsNews,
    #[serde(rename = "views.uncommitted")]
    ViewsUncommitted,
    #[serde(rename = "views.show_in_files")]
    ViewsShowInFiles,
    #[serde(rename = "views.show_command")]
    ViewsShowCommand,
    #[serde(rename = "views.resize")]
    ViewsResize,
    /// Takes `{name}`.
    #[serde(rename = "files.menu")]
    FilesMenu,
    #[serde(rename = "files.copy_path")]
    FilesCopyPath,
    #[serde(rename = "files.diff.committed")]
    FilesDiffCommitted,
    #[serde(rename = "files.edits.title")]
    FilesEditsTitle,
    #[serde(rename = "files.filter.label")]
    FilesFilterLabel,
    #[serde(rename = "files.filter.branch")]
    FilesFilterBranch,
    #[serde(rename = "files.filter.uncommitted")]
    FilesFilterUncommitted,
    #[serde(rename = "files.filter.changed")]
    FilesFilterChanged,
    #[serde(rename = "files.filter.read")]
    FilesFilterRead,
    #[serde(rename = "files.filter.project")]
    FilesFilterProject,
    #[serde(rename = "files.search")]
    FilesSearch,
    #[serde(rename = "files.search_key")]
    FilesSearchKey,
    #[serde(rename = "files.reload")]
    FilesReload,
    #[serde(rename = "files.show_content")]
    FilesShowContent,
    #[serde(rename = "files.show_diff")]
    FilesShowDiff,
    #[serde(rename = "files.content_or_diff")]
    FilesContentOrDiff,
    #[serde(rename = "files.pick")]
    FilesPick,
    #[serde(rename = "files.linked_folder")]
    FilesLinkedFolder,
    #[serde(rename = "search.project.title")]
    SearchProjectTitle,
    #[serde(rename = "search.project.by")]
    SearchProjectBy,
    #[serde(rename = "search.project.by_name")]
    SearchProjectByName,
    #[serde(rename = "search.project.by_text")]
    SearchProjectByText,
    #[serde(rename = "search.project.name_field")]
    SearchProjectNameField,
    #[serde(rename = "search.project.text_field")]
    SearchProjectTextField,
    #[serde(rename = "search.project.hint")]
    SearchProjectHint,
    #[serde(rename = "search.project.touched")]
    SearchProjectTouched,
    /// Takes `{count}`.
    #[serde(rename = "search.project.files")]
    SearchProjectFiles,
    #[serde(rename = "search.project.one_file")]
    SearchProjectOneFile,
    /// Takes `{hits}` and `{files}`.
    #[serde(rename = "search.project.hits")]
    SearchProjectHits,
    /// Takes `{hits}`.
    #[serde(rename = "search.project.hits_in_one_file")]
    SearchProjectHitsInOneFile,
    #[serde(rename = "search.project.one_hit")]
    SearchProjectOneHit,
    #[serde(rename = "search.project.more_files")]
    SearchProjectMoreFiles,
    #[serde(rename = "search.project.more_hits")]
    SearchProjectMoreHits,
    #[serde(rename = "search.project.without_ignored")]
    SearchProjectWithoutIgnored,
    #[serde(rename = "search.project.preview")]
    SearchProjectPreview,
    #[serde(rename = "search.project.beside")]
    SearchProjectBeside,
    #[serde(rename = "search.project.key_choose")]
    SearchProjectKeyChoose,
    #[serde(rename = "search.project.key_open")]
    SearchProjectKeyOpen,
    #[serde(rename = "search.project.key_tabs")]
    SearchProjectKeyTabs,
    #[serde(rename = "search.project.key_close")]
    SearchProjectKeyClose,
    #[serde(rename = "files.picture")]
    FilesPicture,
    /// Takes `{line}`.
    #[serde(rename = "diff.line")]
    DiffLine,
    /// Takes `{from}` and `{to}`.
    #[serde(rename = "diff.lines")]
    DiffLines,
    /// Takes `{count}`.
    #[serde(rename = "diff.new_file")]
    DiffNewFile,
    /// Takes `{count}`.
    #[serde(rename = "diff.gone_file")]
    DiffGoneFile,
    #[serde(rename = "app.menu")]
    AppMenu,
    #[serde(rename = "app.text_size.default")]
    AppTextSizeDefault,
    #[serde(rename = "app.text_size.large")]
    AppTextSizeLarge,
    #[serde(rename = "app.text_size.larger")]
    AppTextSizeLarger,
    #[serde(rename = "sidebar.resize")]
    SidebarResize,
    /// Takes `{count}`.
    #[serde(rename = "footer.needs_you")]
    FooterNeedsYou,
    /// Takes `{count}`.
    #[serde(rename = "footer.your_turn")]
    FooterYourTurn,
    /// Takes `{count}`.
    #[serde(rename = "footer.working")]
    FooterWorking,
    /// Takes `{megabytes}`.
    #[serde(rename = "footer.memory")]
    FooterMemory,
    #[serde(rename = "footer.update_current")]
    FooterUpdateCurrent,
    #[serde(rename = "footer.update_ask")]
    FooterUpdateAsk,
    #[serde(rename = "footer.update_checking")]
    FooterUpdateChecking,
    #[serde(rename = "footer.update_unknown")]
    FooterUpdateUnknown,
    /// Takes `{version}`.
    #[serde(rename = "footer.update_available")]
    FooterUpdateAvailable,
    /// Takes `{version}`.
    #[serde(rename = "footer.update_title")]
    FooterUpdateTitle,
    /// Takes `{version}`.
    #[serde(rename = "footer.update_own")]
    FooterUpdateOwn,
    #[serde(rename = "footer.update_news")]
    FooterUpdateNews,
    #[serde(rename = "footer.update_more")]
    FooterUpdateMore,
    #[serde(rename = "footer.update_install_title")]
    FooterUpdateInstallTitle,
    #[serde(rename = "footer.update_download")]
    FooterUpdateDownload,
    #[serde(rename = "footer.update_open")]
    FooterUpdateOpen,
    #[serde(rename = "footer.update_install.deb")]
    FooterUpdateInstallDeb,
    #[serde(rename = "footer.update_note.feat")]
    FooterUpdateNoteFeat,
    #[serde(rename = "footer.update_note.fix")]
    FooterUpdateNoteFix,
    #[serde(rename = "footer.update_note.chore")]
    FooterUpdateNoteChore,
    #[serde(rename = "footer.update_note.other")]
    FooterUpdateNoteOther,
    #[serde(rename = "plugins.title")]
    PluginsTitle,
    #[serde(rename = "plugins.checking")]
    PluginsChecking,
    /// Takes `{version}`.
    #[serde(rename = "plugins.available")]
    PluginsAvailable,
    #[serde(rename = "plugins.available_unnamed")]
    PluginsAvailableUnnamed,
    #[serde(rename = "plugins.unknown")]
    PluginsUnknown,
    /// Takes `{count}`.
    #[serde(rename = "plugins.summary_current")]
    PluginsSummaryCurrent,
    /// Takes `{count}`.
    #[serde(rename = "plugins.summary_updates")]
    PluginsSummaryUpdates,
    /// Takes `{marketplaces}`.
    #[serde(rename = "plugins.stale")]
    PluginsStale,
    #[serde(rename = "plugins.update_hint")]
    PluginsUpdateHint,
    #[serde(rename = "plugins.summary_update")]
    PluginsSummaryUpdate,
    #[serde(rename = "plugins.installed")]
    PluginsInstalled,
    #[serde(rename = "plugins.copy_command")]
    PluginsCopyCommand,
    #[serde(rename = "plugins.copy_all")]
    PluginsCopyAll,
    #[serde(rename = "accounts.title")]
    AccountsTitle,
    #[serde(rename = "accounts.hint")]
    AccountsHint,
    /// Takes `{name}`.
    #[serde(rename = "accounts.remove")]
    AccountsRemove,
    #[serde(rename = "accounts.name")]
    AccountsName,
    #[serde(rename = "accounts.add")]
    AccountsAdd,
    #[serde(rename = "accounts.pick")]
    AccountsPick,
    #[serde(rename = "accounts.error.blank_name")]
    AccountsErrorBlankName,
    #[serde(rename = "accounts.error.name_taken")]
    AccountsErrorNameTaken,
    /// Takes `{path}`.
    #[serde(rename = "accounts.error.not_a_folder")]
    AccountsErrorNotAFolder,
    #[serde(rename = "accounts.error.folder_taken")]
    AccountsErrorFolderTaken,
    #[serde(rename = "accounts.error.in_use")]
    AccountsErrorInUse,
    #[serde(rename = "accounts.error.storage")]
    AccountsErrorStorage,
    #[serde(rename = "forges.hint")]
    ForgesHint,
    #[serde(rename = "forges.searching")]
    ForgesSearching,
    #[serde(rename = "forges.none")]
    ForgesNone,
    /// Takes `{user}`.
    #[serde(rename = "forges.signed_in")]
    ForgesSignedIn,
    #[serde(rename = "forges.signed_out")]
    ForgesSignedOut,
    #[serde(rename = "forges.not_kept")]
    ForgesNotKept,
    #[serde(rename = "forges.sign_in")]
    ForgesSignIn,
    #[serde(rename = "forges.sign_in_again")]
    ForgesSignInAgain,
    #[serde(rename = "forges.sign_out")]
    ForgesSignOut,
    #[serde(rename = "forges.needs_token")]
    ForgesNeedsToken,
    #[serde(rename = "forges.open_page")]
    ForgesOpenPage,
    #[serde(rename = "forges.token")]
    ForgesToken,
    #[serde(rename = "forges.details")]
    ForgesDetails,
    #[serde(rename = "forges.kind.gitlab")]
    ForgesKindGitlab,
    #[serde(rename = "forges.kind.github")]
    ForgesKindGithub,
    #[serde(rename = "forges.way.ssh")]
    ForgesWaySsh,
    #[serde(rename = "forges.way.gh")]
    ForgesWayGh,
    #[serde(rename = "forges.way.manual")]
    ForgesWayManual,
    /// Takes `{host}`.
    #[serde(rename = "forges.error.offline")]
    ForgesErrorOffline,
    /// Takes `{host}`.
    #[serde(rename = "forges.error.rejected")]
    ForgesErrorRejected,
    /// Takes `{host}` and `{status}`.
    #[serde(rename = "forges.error.server")]
    ForgesErrorServer,
    /// Takes `{host}`.
    #[serde(rename = "forges.error.unknown")]
    ForgesErrorUnknown,
    #[serde(rename = "forges.error.storage")]
    ForgesErrorStorage,
    #[serde(rename = "search.session.open")]
    SearchSessionOpen,
    #[serde(rename = "search.session.field")]
    SearchSessionField,
    /// Takes `{current}` and `{total}`.
    #[serde(rename = "search.session.count")]
    SearchSessionCount,
    #[serde(rename = "search.session.none")]
    SearchSessionNone,
    #[serde(rename = "search.session.previous")]
    SearchSessionPrevious,
    #[serde(rename = "search.session.next")]
    SearchSessionNext,
    #[serde(rename = "search.session.lens_label")]
    SearchSessionLensLabel,
    #[serde(rename = "search.session.lens.all")]
    SearchSessionLensAll,
    #[serde(rename = "search.session.lens.prompts")]
    SearchSessionLensPrompts,
    #[serde(rename = "search.session.lens.questions")]
    SearchSessionLensQuestions,
    #[serde(rename = "search.all.title")]
    SearchAllTitle,
    #[serde(rename = "search.all.field")]
    SearchAllField,
    #[serde(rename = "search.all.hint")]
    SearchAllHint,
    #[serde(rename = "search.all.searching")]
    SearchAllSearching,
    #[serde(rename = "search.all.no_match")]
    SearchAllNoMatch,
    #[serde(rename = "search.all.error")]
    SearchAllError,
    /// Takes `{hits}` and `{sessions}`.
    #[serde(rename = "search.all.count")]
    SearchAllCount,
    /// Takes `{count}`.
    #[serde(rename = "search.all.more")]
    SearchAllMore,
    /// Takes `{count}`.
    #[serde(rename = "search.all.hidden")]
    SearchAllHidden,
    #[serde(rename = "search.all.tools")]
    SearchAllTools,
    #[serde(rename = "search.all.who.you")]
    SearchAllWhoYou,
    #[serde(rename = "search.all.who.claude")]
    SearchAllWhoClaude,
    #[serde(rename = "search.all.who.tool")]
    SearchAllWhoTool,
    #[serde(rename = "search.all.who.title")]
    SearchAllWhoTitle,
    #[serde(rename = "files.open")]
    FilesOpen,
    /// Takes `{title}`.
    #[serde(rename = "files.title")]
    FilesTitle,
    #[serde(rename = "files.empty")]
    FilesEmpty,
    /// Takes `{sessions}`.
    #[serde(rename = "files.conflict")]
    FilesConflict,
    #[serde(rename = "files.view")]
    FilesView,
    #[serde(rename = "files.edit")]
    FilesEdit,
    #[serde(rename = "files.action.read")]
    FilesActionRead,
    #[serde(rename = "files.action.created")]
    FilesActionCreated,
    #[serde(rename = "files.action.changed")]
    FilesActionChanged,
    #[serde(rename = "files.action.deleted")]
    FilesActionDeleted,
    #[serde(rename = "files.action.other")]
    FilesActionOther,
    #[serde(rename = "files.other_hint")]
    FilesOtherHint,
    #[serde(rename = "files.filter.none")]
    FilesFilterNone,
    #[serde(rename = "sources.open")]
    SourcesOpen,
    #[serde(rename = "sources.empty")]
    SourcesEmpty,
    #[serde(rename = "sources.keeps")]
    SourcesKeeps,
    /// Takes `{count}`.
    #[serde(rename = "sources.count")]
    SourcesCount,
    #[serde(rename = "sources.search")]
    SourcesSearch,
    #[serde(rename = "sources.filter.label")]
    SourcesFilterLabel,
    #[serde(rename = "sources.filter.all")]
    SourcesFilterAll,
    #[serde(rename = "sources.filter.web")]
    SourcesFilterWeb,
    #[serde(rename = "sources.filter.files")]
    SourcesFilterFiles,
    #[serde(rename = "sources.filter.temporary")]
    SourcesFilterTemporary,
    #[serde(rename = "sources.filter.none")]
    SourcesFilterNone,
    #[serde(rename = "sources.group.searches")]
    SourcesGroupSearches,
    #[serde(rename = "sources.group.pages")]
    SourcesGroupPages,
    #[serde(rename = "sources.group.downloads")]
    SourcesGroupDownloads,
    #[serde(rename = "sources.group.derived")]
    SourcesGroupDerived,
    /// Takes `{count}`.
    #[serde(rename = "sources.hits")]
    SourcesHits,
    #[serde(rename = "sources.no_hits")]
    SourcesNoHits,
    #[serde(rename = "sources.mark.subagent")]
    SourcesMarkSubagent,
    #[serde(rename = "sources.mark.failed")]
    SourcesMarkFailed,
    #[serde(rename = "sources.mark.temporary")]
    SourcesMarkTemporary,
    #[serde(rename = "sources.mark.project")]
    SourcesMarkProject,
    #[serde(rename = "sources.mark.gone")]
    SourcesMarkGone,
    #[serde(rename = "sources.mark.fetched")]
    SourcesMarkFetched,
    #[serde(rename = "sources.by_session")]
    SourcesBySession,
    /// Takes `{description}`.
    #[serde(rename = "sources.by_subagent")]
    SourcesBySubagent,
    #[serde(rename = "sources.browser")]
    SourcesBrowser,
    #[serde(rename = "sources.received")]
    SourcesReceived,
    /// Takes `{count}`.
    #[serde(rename = "sources.characters")]
    SourcesCharacters,
    #[serde(rename = "sources.folder")]
    SourcesFolder,
    #[serde(rename = "sources.folder_error")]
    SourcesFolderError,
    #[serde(rename = "sources.save")]
    SourcesSave,
    #[serde(rename = "sources.saved")]
    SourcesSaved,
    #[serde(rename = "sources.save_error")]
    SourcesSaveError,
    #[serde(rename = "sources.detail.address")]
    SourcesDetailAddress,
    #[serde(rename = "sources.detail.time")]
    SourcesDetailTime,
    #[serde(rename = "sources.detail.by")]
    SourcesDetailBy,
    #[serde(rename = "sources.detail.answer")]
    SourcesDetailAnswer,
    #[serde(rename = "sources.detail.put_aside")]
    SourcesDetailPutAside,
    #[serde(rename = "sources.detail.path")]
    SourcesDetailPath,
    #[serde(rename = "sources.detail.size")]
    SourcesDetailSize,
    #[serde(rename = "sources.detail.made_with")]
    SourcesDetailMadeWith,
    #[serde(rename = "sources.detail.state")]
    SourcesDetailState,
    #[serde(rename = "sources.detail.files")]
    SourcesDetailFiles,
    #[serde(rename = "sources.state.temporary")]
    SourcesStateTemporary,
    #[serde(rename = "sources.state.project")]
    SourcesStateProject,
    #[serde(rename = "sources.state.elsewhere")]
    SourcesStateElsewhere,
    #[serde(rename = "sources.state.gone")]
    SourcesStateGone,
    #[serde(rename = "sources.origin")]
    SourcesOrigin,
    #[serde(rename = "sources.made_from_it")]
    SourcesMadeFromIt,
    #[serde(rename = "sources.preview")]
    SourcesPreview,
    #[serde(rename = "files.git.unchanged")]
    FilesGitUnchanged,
    #[serde(rename = "files.git.modified")]
    FilesGitModified,
    #[serde(rename = "files.git.added")]
    FilesGitAdded,
    #[serde(rename = "files.git.untracked")]
    FilesGitUntracked,
    #[serde(rename = "files.git.deleted")]
    FilesGitDeleted,
    #[serde(rename = "files.git.ignored")]
    FilesGitIgnored,
    #[serde(rename = "files.filter.ignored")]
    FilesFilterIgnored,
    #[serde(rename = "files.git.no_repository")]
    FilesGitNoRepository,
    #[serde(rename = "files.git.outside")]
    FilesGitOutside,
    #[serde(rename = "files.discard.open")]
    FilesDiscardOpen,
    /// Takes `{path}`.
    #[serde(rename = "files.discard.confirm")]
    FilesDiscardConfirm,
    #[serde(rename = "files.discard.yes")]
    FilesDiscardYes,
    #[serde(rename = "files.discard.at_work")]
    FilesDiscardAtWork,
    #[serde(rename = "files.discard.new_file")]
    FilesDiscardNewFile,
    #[serde(rename = "files.discard.error")]
    FilesDiscardError,
    #[serde(rename = "files.diff.none")]
    FilesDiffNone,
    #[serde(rename = "files.diff.unknown")]
    FilesDiffUnknown,
    #[serde(rename = "files.diff.shortened")]
    FilesDiffShortened,
    /// Takes `{sessions}`.
    #[serde(rename = "sessions.conflict")]
    SessionsConflict,
    #[serde(rename = "sessions.conflict_mark")]
    SessionsConflictMark,
    #[serde(rename = "console.drop.title")]
    ConsoleDropTitle,
    #[serde(rename = "console.drop.hint")]
    ConsoleDropHint,
    #[serde(rename = "console.attachment.list")]
    ConsoleAttachmentList,
    /// Takes `{number}`.
    #[serde(rename = "console.attachment.image")]
    ConsoleAttachmentImage,
    /// Takes `{number}`.
    #[serde(rename = "console.attachment.remove")]
    ConsoleAttachmentRemove,
    #[serde(rename = "console.attachment.not_an_image")]
    ConsoleAttachmentNotAnImage,
    /// Takes `{megabytes}`.
    #[serde(rename = "console.attachment.too_large")]
    ConsoleAttachmentTooLarge,
    /// Takes `{most}`.
    #[serde(rename = "console.attachment.too_many")]
    ConsoleAttachmentTooMany,
    #[serde(rename = "console.attachment.broken")]
    ConsoleAttachmentBroken,
    #[serde(rename = "console.attachment.not_sent")]
    ConsoleAttachmentNotSent,
    #[serde(rename = "console.attachment.dismiss")]
    ConsoleAttachmentDismiss,
    #[serde(rename = "console.templates.open")]
    ConsoleTemplatesOpen,
    #[serde(rename = "console.templates.empty")]
    ConsoleTemplatesEmpty,
    /// Takes `{name}`.
    #[serde(rename = "console.templates.use")]
    ConsoleTemplatesUse,
    /// Takes `{name}`.
    #[serde(rename = "console.templates.rename")]
    ConsoleTemplatesRename,
    /// Takes `{name}`.
    #[serde(rename = "console.templates.remove")]
    ConsoleTemplatesRemove,
    #[serde(rename = "console.templates.name")]
    ConsoleTemplatesName,
    /// Takes `{name}`.
    #[serde(rename = "console.templates.new_name")]
    ConsoleTemplatesNewName,
    #[serde(rename = "console.templates.save")]
    ConsoleTemplatesSave,
    #[serde(rename = "console.templates.save_hint")]
    ConsoleTemplatesSaveHint,
    #[serde(rename = "console.templates.rename_done")]
    ConsoleTemplatesRenameDone,
    #[serde(rename = "console.templates.error.blank_name")]
    ConsoleTemplatesErrorBlankName,
    /// Takes `{most}`.
    #[serde(rename = "console.templates.error.name_too_long")]
    ConsoleTemplatesErrorNameTooLong,
    #[serde(rename = "console.templates.error.blank_text")]
    ConsoleTemplatesErrorBlankText,
    #[serde(rename = "console.templates.error.name_taken")]
    ConsoleTemplatesErrorNameTaken,
    #[serde(rename = "console.templates.error.storage")]
    ConsoleTemplatesErrorStorage,
    /// Takes `{number}` and `{lines}` and `{characters}`.
    #[serde(rename = "console.paste.placeholder")]
    ConsolePastePlaceholder,
    /// Takes `{number}`.
    #[serde(rename = "console.paste.chip")]
    ConsolePasteChip,
    /// Takes `{number}`.
    #[serde(rename = "console.paste.show")]
    ConsolePasteShow,
    /// Takes `{number}`.
    #[serde(rename = "console.paste.remove")]
    ConsolePasteRemove,
    /// Takes `{name}`.
    #[serde(rename = "projects.collapse")]
    ProjectsCollapse,
    /// Takes `{name}`.
    #[serde(rename = "projects.expand")]
    ProjectsExpand,
    #[serde(rename = "projects.collapse_all")]
    ProjectsCollapseAll,
    #[serde(rename = "projects.expand_all")]
    ProjectsExpandAll,
    #[serde(rename = "projects.open_folder")]
    ProjectsOpenFolder,
    #[serde(rename = "projects.open_terminal")]
    ProjectsOpenTerminal,
    /// Takes `{name}`.
    #[serde(rename = "projects.new_session")]
    ProjectsNewSession,
    /// Takes `{name}`.
    #[serde(rename = "projects.overview.label")]
    ProjectsOverviewLabel,
    #[serde(rename = "projects.overview.sessions")]
    ProjectsOverviewSessions,
    #[serde(rename = "projects.overview.no_sessions")]
    ProjectsOverviewNoSessions,
    #[serde(rename = "projects.overview.folder_missing")]
    ProjectsOverviewFolderMissing,
    #[serde(rename = "projects.overview.changes")]
    ProjectsOverviewChanges,
    #[serde(rename = "projects.overview.no_changes")]
    ProjectsOverviewNoChanges,
    #[serde(rename = "projects.overview.loading")]
    ProjectsOverviewLoading,
    /// Takes `{text}`.
    #[serde(rename = "projects.overview.suggestion")]
    ProjectsOverviewSuggestion,
    /// Takes `{when}`.
    #[serde(rename = "projects.overview.last_active")]
    ProjectsOverviewLastActive,
    /// Takes `{count}`.
    #[serde(rename = "projects.overview.changed_files")]
    ProjectsOverviewChangedFiles,
    #[serde(rename = "projects.overview.answer_wanted")]
    ProjectsOverviewAnswerWanted,
    #[serde(rename = "projects.overview.send_suggestion")]
    ProjectsOverviewSendSuggestion,
    #[serde(rename = "projects.overview.review")]
    ProjectsOverviewReview,
    /// Takes `{count}`.
    #[serde(rename = "projects.overview.queued")]
    ProjectsOverviewQueued,
    /// Takes `{count}`.
    #[serde(rename = "projects.overview.in_background")]
    ProjectsOverviewInBackground,
    /// Takes `{count}`.
    #[serde(rename = "projects.overview.to_pull")]
    ProjectsOverviewToPull,
    /// Takes `{count}`.
    #[serde(rename = "projects.overview.to_push")]
    ProjectsOverviewToPush,
    #[serde(rename = "projects.overview.in_sync")]
    ProjectsOverviewInSync,
    #[serde(rename = "projects.overview.stashes")]
    ProjectsOverviewStashes,
    #[serde(rename = "projects.overview.none")]
    ProjectsOverviewNone,
    /// Takes `{count}`.
    #[serde(rename = "projects.overview.more_resting")]
    ProjectsOverviewMoreResting,
    #[serde(rename = "git_log.title")]
    GitLogTitle,
    /// Takes `{name}`.
    #[serde(rename = "git_log.open")]
    GitLogOpen,
    #[serde(rename = "git_log.to_pull")]
    GitLogToPull,
    #[serde(rename = "git_log.to_push")]
    GitLogToPush,
    #[serde(rename = "git_log.failed")]
    GitLogFailed,
    #[serde(rename = "git_log.empty")]
    GitLogEmpty,
    #[serde(rename = "git_log.none")]
    GitLogNone,
    #[serde(rename = "git_log.history")]
    GitLogHistory,
    #[serde(rename = "git_log.not_pushed")]
    GitLogNotPushed,
    #[serde(rename = "git_log.resize_tree")]
    GitLogResizeTree,
    #[serde(rename = "git_log.resize_detail")]
    GitLogResizeDetail,
    #[serde(rename = "git_log.copy_id")]
    GitLogCopyId,
    #[serde(rename = "git_log.copy_name")]
    GitLogCopyName,
    #[serde(rename = "git_log.tree.label")]
    GitLogTreeLabel,
    #[serde(rename = "git_log.tree.search")]
    GitLogTreeSearch,
    #[serde(rename = "git_log.tree.local")]
    GitLogTreeLocal,
    #[serde(rename = "git_log.tree.remote")]
    GitLogTreeRemote,
    #[serde(rename = "git_log.tree.tags")]
    GitLogTreeTags,
    #[serde(rename = "git_log.tree.nothing")]
    GitLogTreeNothing,
    #[serde(rename = "git_log.tree.current")]
    GitLogTreeCurrent,
    #[serde(rename = "git_log.tree.no_upstream")]
    GitLogTreeNoUpstream,
    /// Takes `{count}`.
    #[serde(rename = "git_log.tree.ahead")]
    GitLogTreeAhead,
    /// Takes `{count}`.
    #[serde(rename = "git_log.tree.behind")]
    GitLogTreeBehind,
    /// Takes `{name}`.
    #[serde(rename = "git_log.tree.menu")]
    GitLogTreeMenu,
    #[serde(rename = "git_log.filter.label")]
    GitLogFilterLabel,
    #[serde(rename = "git_log.filter.search")]
    GitLogFilterSearch,
    #[serde(rename = "git_log.filter.branch")]
    GitLogFilterBranch,
    #[serde(rename = "git_log.filter.author")]
    GitLogFilterAuthor,
    #[serde(rename = "git_log.filter.date")]
    GitLogFilterDate,
    #[serde(rename = "git_log.filter.path")]
    GitLogFilterPath,
    #[serde(rename = "git_log.filter.find")]
    GitLogFilterFind,
    #[serde(rename = "git_log.filter.me")]
    GitLogFilterMe,
    #[serde(rename = "git_log.filter.path_hint")]
    GitLogFilterPathHint,
    /// Takes `{name}`.
    #[serde(rename = "git_log.filter.remove")]
    GitLogFilterRemove,
    #[serde(rename = "git_log.filter.reset")]
    GitLogFilterReset,
    #[serde(rename = "git_log.date.day")]
    GitLogDateDay,
    #[serde(rename = "git_log.date.week")]
    GitLogDateWeek,
    #[serde(rename = "git_log.date.month")]
    GitLogDateMonth,
    #[serde(rename = "git_log.date.from")]
    GitLogDateFrom,
    #[serde(rename = "git_log.date.to")]
    GitLogDateTo,
    /// Takes `{from}`.
    #[serde(rename = "git_log.date.since")]
    GitLogDateSince,
    /// Takes `{to}`.
    #[serde(rename = "git_log.date.until")]
    GitLogDateUntil,
    /// Takes `{from}` and `{to}`.
    #[serde(rename = "git_log.date.range")]
    GitLogDateRange,
    #[serde(rename = "git_log.detail.label")]
    GitLogDetailLabel,
    #[serde(rename = "git_log.detail.nothing")]
    GitLogDetailNothing,
    #[serde(rename = "git_log.detail.gone")]
    GitLogDetailGone,
    /// Takes `{count}`.
    #[serde(rename = "git_log.detail.several")]
    GitLogDetailSeveral,
    /// Takes `{name}` and `{when}`.
    #[serde(rename = "git_log.detail.committer")]
    GitLogDetailCommitter,
    #[serde(rename = "git_log.detail.parents")]
    GitLogDetailParents,
    /// Takes `{names}`.
    #[serde(rename = "git_log.detail.in")]
    GitLogDetailIn,
    /// Takes `{names}` and `{count}`.
    #[serde(rename = "git_log.detail.in_more")]
    GitLogDetailInMore,
    /// Takes `{count}`.
    #[serde(rename = "git_log.detail.files")]
    GitLogDetailFiles,
    #[serde(rename = "git_log.detail.no_files")]
    GitLogDetailNoFiles,
    /// Takes `{path}`.
    #[serde(rename = "git_log.detail.renamed")]
    GitLogDetailRenamed,
    #[serde(rename = "git_log.resize_files")]
    GitLogResizeFiles,
    #[serde(rename = "git_log.diff.label")]
    GitLogDiffLabel,
    #[serde(rename = "git_log.diff.lines")]
    GitLogDiffLines,
    #[serde(rename = "git_log.diff.split")]
    GitLogDiffSplit,
    #[serde(rename = "git_log.remote.fetch")]
    GitLogRemoteFetch,
    #[serde(rename = "git_log.remote.fetching")]
    GitLogRemoteFetching,
    /// Takes `{branch}`.
    #[serde(rename = "git_log.remote.pulling")]
    GitLogRemotePulling,
    /// Takes `{branch}`.
    #[serde(rename = "git_log.remote.pushing")]
    GitLogRemotePushing,
    /// Takes `{when}`.
    #[serde(rename = "git_log.remote.fetched_at")]
    GitLogRemoteFetchedAt,
    /// Takes `{remotes}` and `{count}`.
    #[serde(rename = "git_log.remote.fetched")]
    GitLogRemoteFetched,
    #[serde(rename = "git_log.remote.up_to_date")]
    GitLogRemoteUpToDate,
    /// Takes `{branch}`.
    #[serde(rename = "git_log.remote.pull_branch")]
    GitLogRemotePullBranch,
    /// Takes `{branch}`.
    #[serde(rename = "git_log.remote.push_branch")]
    GitLogRemotePushBranch,
    /// Takes `{branch}` and `{count}`.
    #[serde(rename = "git_log.remote.pulled")]
    GitLogRemotePulled,
    /// Takes `{branch}`.
    #[serde(rename = "git_log.remote.pull_current")]
    GitLogRemotePullCurrent,
    #[serde(rename = "git_log.remote.pull_at_work")]
    GitLogRemotePullAtWork,
    #[serde(rename = "git_log.remote.pull_yes")]
    GitLogRemotePullYes,
    #[serde(rename = "git_log.remote.checkout")]
    GitLogRemoteCheckout,
    /// Takes `{branch}`.
    #[serde(rename = "git_log.remote.checkout_branch")]
    GitLogRemoteCheckoutBranch,
    /// Takes `{branch}`.
    #[serde(rename = "git_log.remote.checking_out")]
    GitLogRemoteCheckingOut,
    /// Takes `{branch}`.
    #[serde(rename = "git_log.remote.checked_out")]
    GitLogRemoteCheckedOut,
    /// Takes `{branch}` and `{target}`.
    #[serde(rename = "git_log.remote.checked_out_new")]
    GitLogRemoteCheckedOutNew,
    #[serde(rename = "git_log.remote.checkout_at_work")]
    GitLogRemoteCheckoutAtWork,
    #[serde(rename = "git_log.remote.push_yes")]
    GitLogRemotePushYes,
    #[serde(rename = "git_log.remote.push_to")]
    GitLogRemotePushTo,
    /// Takes `{branch}` and `{target}`.
    #[serde(rename = "git_log.remote.push_follows")]
    GitLogRemotePushFollows,
    /// Takes `{count}`.
    #[serde(rename = "git_log.remote.push_commits")]
    GitLogRemotePushCommits,
    #[serde(rename = "git_log.remote.push_none")]
    GitLogRemotePushNone,
    /// Takes `{count}`.
    #[serde(rename = "git_log.remote.push_more")]
    GitLogRemotePushMore,
    /// Takes `{target}` and `{count}`.
    #[serde(rename = "git_log.remote.pushed")]
    GitLogRemotePushed,
    #[serde(rename = "git_log.remote.open_link")]
    GitLogRemoteOpenLink,
    #[serde(rename = "git_log.remote.details")]
    GitLogRemoteDetails,
    #[serde(rename = "git_log.remote.output")]
    GitLogRemoteOutput,
    #[serde(rename = "git_log.problem.fetch")]
    GitLogProblemFetch,
    /// Takes `{branch}`.
    #[serde(rename = "git_log.problem.pull")]
    GitLogProblemPull,
    /// Takes `{branch}`.
    #[serde(rename = "git_log.problem.push")]
    GitLogProblemPush,
    /// Takes `{branch}`.
    #[serde(rename = "git_log.problem.checkout")]
    GitLogProblemCheckout,
    #[serde(rename = "git_log.problem.busy")]
    GitLogProblemBusy,
    /// Takes `{branch}`.
    #[serde(rename = "git_log.problem.branch_gone")]
    GitLogProblemBranchGone,
    /// Takes `{branch}`.
    #[serde(rename = "git_log.problem.no_upstream")]
    GitLogProblemNoUpstream,
    #[serde(rename = "git_log.problem.no_remote")]
    GitLogProblemNoRemote,
    /// Takes `{branch}` and `{upstream}`.
    #[serde(rename = "git_log.problem.diverged")]
    GitLogProblemDiverged,
    /// Takes `{files}`.
    #[serde(rename = "git_log.problem.in_the_way")]
    GitLogProblemInTheWay,
    /// Takes `{files}`.
    #[serde(rename = "git_log.problem.in_the_way_checkout")]
    GitLogProblemInTheWayCheckout,
    /// Takes `{branch}` and `{path}`.
    #[serde(rename = "git_log.problem.other_worktree")]
    GitLogProblemOtherWorktree,
    /// Takes `{branch}`.
    #[serde(rename = "git_log.problem.changed")]
    GitLogProblemChanged,
    /// Takes `{target}`.
    #[serde(rename = "git_log.problem.behind")]
    GitLogProblemBehind,
    /// Takes `{branch}`.
    #[serde(rename = "git_log.problem.refused")]
    GitLogProblemRefused,
    #[serde(rename = "git_log.problem.authentication")]
    GitLogProblemAuthentication,
    #[serde(rename = "git_log.problem.unreachable")]
    GitLogProblemUnreachable,
    #[serde(rename = "git_log.problem.timed_out")]
    GitLogProblemTimedOut,
    #[serde(rename = "git_log.problem.cancelled")]
    GitLogProblemCancelled,
    #[serde(rename = "git_log.remote.pull")]
    GitLogRemotePull,
    #[serde(rename = "git_log.remote.push")]
    GitLogRemotePush,
    #[serde(rename = "git_log.reading")]
    GitLogReading,
    #[serde(rename = "sidebar.filter.label")]
    SidebarFilterLabel,
    #[serde(rename = "sidebar.filter.clear")]
    SidebarFilterClear,
    #[serde(rename = "sidebar.filter.none")]
    SidebarFilterNone,
    #[serde(rename = "settings.title")]
    SettingsTitle,
    #[serde(rename = "settings.search")]
    SettingsSearch,
    #[serde(rename = "settings.none")]
    SettingsNone,
    #[serde(rename = "settings.rubrics")]
    SettingsRubrics,
    #[serde(rename = "settings.text_size")]
    SettingsTextSize,
    #[serde(rename = "settings.text_size_hint")]
    SettingsTextSizeHint,
    #[serde(rename = "settings.bash_changes_hint")]
    SettingsBashChangesHint,
    #[serde(rename = "settings.git_diff")]
    SettingsGitDiff,
    #[serde(rename = "settings.git_diff_hint")]
    SettingsGitDiffHint,
    #[serde(rename = "settings.links_need_browser")]
    SettingsLinksNeedBrowser,
    #[serde(rename = "settings.rubric.display")]
    SettingsRubricDisplay,
    #[serde(rename = "settings.rubric.links")]
    SettingsRubricLinks,
    #[serde(rename = "settings.rubric.merge_requests")]
    SettingsRubricMergeRequests,
    #[serde(rename = "git_log.tree.favorite")]
    GitLogTreeFavorite,
    #[serde(rename = "git_log.tree.no_favorite")]
    GitLogTreeNoFavorite,
    /// Takes `{path}`.
    #[serde(rename = "links.error.file")]
    LinksErrorFile,
    #[serde(rename = "workflow.starting")]
    WorkflowStarting,
    /// Takes `{done}`, `{count}`.
    #[serde(rename = "workflow.finished")]
    WorkflowFinished,
    /// Takes `{number}`, `{title}`.
    #[serde(rename = "workflow.phase")]
    WorkflowPhase,
    /// Takes `{count}`.
    #[serde(rename = "workflow.calls")]
    WorkflowCalls,
    /// Takes `{count}`, already written short (`12,4k`).
    #[serde(rename = "workflow.tokens")]
    WorkflowTokens,
    #[serde(rename = "context.title")]
    ContextTitle,
    #[serde(rename = "context.open")]
    ContextOpen,
    /// Takes `{used}`, `{limit}` and `{percent}`.
    #[serde(rename = "context.tokens")]
    ContextTokens,
    #[serde(rename = "context.reload")]
    ContextReload,
    #[serde(rename = "context.loading")]
    ContextLoading,
    /// Takes `{name}`.
    #[serde(rename = "context.show_section")]
    ContextShowSection,
    /// Takes `{path}`.
    #[serde(rename = "context.open_file")]
    ContextOpenFile,
    #[serde(rename = "context.on_demand")]
    ContextOnDemand,
    #[serde(rename = "context.tools_deferred")]
    ContextToolsDeferred,
    #[serde(rename = "context.system_prompt")]
    ContextSystemPrompt,
    #[serde(rename = "context.column.tool")]
    ContextColumnTool,
    #[serde(rename = "context.column.server")]
    ContextColumnServer,
    #[serde(rename = "context.column.type")]
    ContextColumnType,
    #[serde(rename = "context.column.path")]
    ContextColumnPath,
    #[serde(rename = "context.column.skill")]
    ContextColumnSkill,
    #[serde(rename = "context.column.source")]
    ContextColumnSource,
    #[serde(rename = "context.column.tokens")]
    ContextColumnTokens,
    #[serde(rename = "context.no_conversation")]
    ContextNoConversation,
    #[serde(rename = "context.failed")]
    ContextFailed,
    #[serde(rename = "context.unknown_session")]
    ContextUnknownSession,
    #[serde(rename = "context.category.system_prompt")]
    ContextCategorySystemPrompt,
    #[serde(rename = "context.category.system_tools")]
    ContextCategorySystemTools,
    #[serde(rename = "context.category.system_tools_deferred")]
    ContextCategorySystemToolsDeferred,
    #[serde(rename = "context.category.mcp_tools")]
    ContextCategoryMcpTools,
    #[serde(rename = "context.category.mcp_tools_deferred")]
    ContextCategoryMcpToolsDeferred,
    #[serde(rename = "context.category.mcp_instructions")]
    ContextCategoryMcpInstructions,
    #[serde(rename = "context.category.custom_agents")]
    ContextCategoryCustomAgents,
    #[serde(rename = "context.category.memory_files")]
    ContextCategoryMemoryFiles,
    #[serde(rename = "context.category.skills")]
    ContextCategorySkills,
    #[serde(rename = "context.category.messages")]
    ContextCategoryMessages,
    #[serde(rename = "context.category.free_space")]
    ContextCategoryFreeSpace,
    #[serde(rename = "context.category.autocompact_buffer")]
    ContextCategoryAutocompactBuffer,
    /// Takes `{count}`.
    #[serde(rename = "workflow.more")]
    WorkflowMore,
    #[serde(rename = "workflow.expand")]
    WorkflowExpand,
    #[serde(rename = "workflow.collapse")]
    WorkflowCollapse,
    #[serde(rename = "workflow.stop")]
    WorkflowStop,
    #[serde(rename = "workflow.agents")]
    WorkflowAgents,
    #[serde(rename = "workflow.status.running")]
    WorkflowStatusRunning,
    #[serde(rename = "workflow.status.completed")]
    WorkflowStatusCompleted,
    #[serde(rename = "workflow.status.failed")]
    WorkflowStatusFailed,
    #[serde(rename = "workflow.status.stopped")]
    WorkflowStatusStopped,
    #[serde(rename = "workflow.agent.waiting")]
    WorkflowAgentWaiting,
    #[serde(rename = "workflow.agent.done")]
    WorkflowAgentDone,
    #[serde(rename = "workflow.agent.failed")]
    WorkflowAgentFailed,
    #[serde(rename = "workflow.agent.stopped")]
    WorkflowAgentStopped,
    /// Takes `{label}`.
    #[serde(rename = "workflow.agent.open")]
    WorkflowAgentOpen,
    /// Takes `{label}`.
    #[serde(rename = "workflow.agent.close")]
    WorkflowAgentClose,
    #[serde(rename = "workflow.stats.agents")]
    WorkflowStatsAgents,
    #[serde(rename = "workflow.stats.phase")]
    WorkflowStatsPhase,
    #[serde(rename = "workflow.stats.calls")]
    WorkflowStatsCalls,
    #[serde(rename = "workflow.stats.tokens")]
    WorkflowStatsTokens,
    #[serde(rename = "workflow.steps.none")]
    WorkflowStepsNone,
    #[serde(rename = "workflow.steps.unknown")]
    WorkflowStepsUnknown,
    #[serde(rename = "mr.button")]
    MrButton,
    /// Takes `name`.
    #[serde(rename = "mr.open")]
    MrOpen,
    /// Takes `count`.
    #[serde(rename = "mr.waiting")]
    MrWaiting,
    #[serde(rename = "mr.title")]
    MrTitle,
    #[serde(rename = "mr.search")]
    MrSearch,
    #[serde(rename = "mr.fetching")]
    MrFetching,
    /// Takes `time`.
    #[serde(rename = "mr.fetched")]
    MrFetched,
    #[serde(rename = "mr.reload")]
    MrReload,
    /// Takes `time`.
    #[serde(rename = "mr.offline")]
    MrOffline,
    #[serde(rename = "mr.none")]
    MrNone,
    #[serde(rename = "mr.none_found")]
    MrNoneFound,
    /// Takes `host`.
    #[serde(rename = "mr.signed_out")]
    MrSignedOut,
    #[serde(rename = "mr.sign_in")]
    MrSignIn,
    #[serde(rename = "mr.draft")]
    MrDraft,
    /// Takes `count`.
    #[serde(rename = "mr.files")]
    MrFiles,
    /// Takes `count`.
    #[serde(rename = "mr.discussions")]
    MrDiscussions,
    #[serde(rename = "mr.group.waiting")]
    MrGroupWaiting,
    #[serde(rename = "mr.group.others")]
    MrGroupOthers,
    #[serde(rename = "mr.scope.label")]
    MrScopeLabel,
    #[serde(rename = "mr.scope.reviewer")]
    MrScopeReviewer,
    #[serde(rename = "mr.scope.mine")]
    MrScopeMine,
    #[serde(rename = "mr.scope.all")]
    MrScopeAll,
    #[serde(rename = "mr.filter.label")]
    MrFilterLabel,
    #[serde(rename = "mr.filter.failed")]
    MrFilterFailed,
    #[serde(rename = "mr.filter.hide_drafts")]
    MrFilterHideDrafts,
    #[serde(rename = "mr.filter.author")]
    MrFilterAuthor,
    #[serde(rename = "mr.filter.tag")]
    MrFilterTag,
    #[serde(rename = "mr.filter.nothing")]
    MrFilterNothing,
    #[serde(rename = "mr.review.to_review")]
    MrReviewToReview,
    #[serde(rename = "mr.review.approved")]
    MrReviewApproved,
    #[serde(rename = "mr.review.author")]
    MrReviewAuthor,
    /// Takes `count`.
    #[serde(rename = "mr.review.new_commits")]
    MrReviewNewCommits,
    #[serde(rename = "mr.pipeline.pending")]
    MrPipelinePending,
    #[serde(rename = "mr.pipeline.running")]
    MrPipelineRunning,
    #[serde(rename = "mr.pipeline.success")]
    MrPipelineSuccess,
    #[serde(rename = "mr.pipeline.failed")]
    MrPipelineFailed,
    #[serde(rename = "mr.pipeline.canceled")]
    MrPipelineCanceled,
    #[serde(rename = "mr.pipeline.skipped")]
    MrPipelineSkipped,
    #[serde(rename = "mr.pipeline.manual")]
    MrPipelineManual,
    #[serde(rename = "mr.jira")]
    MrJira,
    #[serde(rename = "mr.jira_hint")]
    MrJiraHint,
    /// Takes `count`.
    #[serde(rename = "diff.folded")]
    DiffFolded,
    #[serde(rename = "mr.tab.label")]
    MrTabLabel,
    #[serde(rename = "mr.tab.overview")]
    MrTabOverview,
    #[serde(rename = "mr.tab.changes")]
    MrTabChanges,
    #[serde(rename = "mr.tab.commits")]
    MrTabCommits,
    #[serde(rename = "mr.fetching_one")]
    MrFetchingOne,
    #[serde(rename = "mr.fact.author")]
    MrFactAuthor,
    #[serde(rename = "mr.fact.branches")]
    MrFactBranches,
    #[serde(rename = "mr.fact.pipeline")]
    MrFactPipeline,
    #[serde(rename = "mr.fact.ticket")]
    MrFactTicket,
    #[serde(rename = "mr.fact.size")]
    MrFactSize,
    #[serde(rename = "mr.fact.reviewers")]
    MrFactReviewers,
    #[serde(rename = "mr.fact.labels")]
    MrFactLabels,
    /// Takes `state` and `minutes`.
    #[serde(rename = "mr.pipeline.took")]
    MrPipelineTook,
    #[serde(rename = "mr.no_description")]
    MrNoDescription,
    #[serde(rename = "mr.reviewer.approved")]
    MrReviewerApproved,
    #[serde(rename = "mr.no_reviewers")]
    MrNoReviewers,
    #[serde(rename = "mr.open_in_browser")]
    MrOpenInBrowser,
    #[serde(rename = "mr.not_here")]
    MrNotHere,
    #[serde(rename = "mr.changes.files")]
    MrChangesFiles,
    /// Takes `count`.
    #[serde(rename = "mr.changes.generated")]
    MrChangesGenerated,
    #[serde(rename = "mr.changes.none")]
    MrChangesNone,
    #[serde(rename = "mr.change.added")]
    MrChangeAdded,
    #[serde(rename = "mr.change.removed")]
    MrChangeRemoved,
    /// Takes `path`.
    #[serde(rename = "mr.change.renamed")]
    MrChangeRenamed,
    #[serde(rename = "mr.change.binary")]
    MrChangeBinary,
    #[serde(rename = "mr.diff.label")]
    MrDiffLabel,
    #[serde(rename = "mr.diff.split")]
    MrDiffSplit,
    #[serde(rename = "mr.diff.unified")]
    MrDiffUnified,
    #[serde(rename = "mr.diff.blanks")]
    MrDiffBlanks,
    #[serde(rename = "mr.diff.fold")]
    MrDiffFold,
    #[serde(rename = "mr.diff.keys")]
    MrDiffKeys,
    #[serde(rename = "mr.diff.loading")]
    MrDiffLoading,
    #[serde(rename = "mr.diff.empty")]
    MrDiffEmpty,
    #[serde(rename = "mr.diff.missing")]
    MrDiffMissing,
    #[serde(rename = "mr.diff.pick")]
    MrDiffPick,
    #[serde(rename = "mr.commits.none")]
    MrCommitsNone,
    #[serde(rename = "mr.seen")]
    MrSeen,
    /// Takes `path`.
    #[serde(rename = "mr.seen_file")]
    MrSeenFile,
    /// Takes `seen` and `total`.
    #[serde(rename = "mr.seen_progress")]
    MrSeenProgress,
    #[serde(rename = "mr.new_since_review")]
    MrNewSinceReview,
    #[serde(rename = "mr.diff.compare")]
    MrDiffCompare,
    #[serde(rename = "mr.diff.all")]
    MrDiffAll,
    #[serde(rename = "mr.diff.since")]
    MrDiffSince,
    #[serde(rename = "mr.diff.none_since")]
    MrDiffNoneSince,
    /// Takes `id` and `subject`.
    #[serde(rename = "mr.commit.showing")]
    MrCommitShowing,
    #[serde(rename = "mr.commit.all")]
    MrCommitAll,
    #[serde(rename = "mr.commits.new")]
    MrCommitsNew,
    #[serde(rename = "mr.overview.files")]
    MrOverviewFiles,
    /// Takes `reference`.
    #[serde(rename = "mr.card.label")]
    MrCardLabel,
    #[serde(rename = "mr.card.open")]
    MrCardOpen,
    /// Takes `count`.
    #[serde(rename = "mr.review.new_replies")]
    MrReviewNewReplies,
    /// Takes `reference` and `title` and `what`.
    #[serde(rename = "mr.news.one")]
    MrNewsOne,
    /// Takes `count` and `references`.
    #[serde(rename = "mr.news.several")]
    MrNewsSeveral,
    #[serde(rename = "mr.news.new_commits")]
    MrNewsNewCommits,
    /// Takes `count`.
    #[serde(rename = "mr.news.new_replies")]
    MrNewsNewReplies,
    #[serde(rename = "mr.news.pipeline_failed")]
    MrNewsPipelineFailed,
    #[serde(rename = "mr.news.show")]
    MrNewsShow,
    /// Takes `line`.
    #[serde(rename = "diff.comment_line")]
    DiffCommentLine,
    #[serde(rename = "mr.comment.field")]
    MrCommentField,
    #[serde(rename = "mr.comment.reply_field")]
    MrCommentReplyField,
    #[serde(rename = "mr.comment.placeholder")]
    MrCommentPlaceholder,
    #[serde(rename = "mr.comment.reply_placeholder")]
    MrCommentReplyPlaceholder,
    #[serde(rename = "mr.comment.suggestion")]
    MrCommentSuggestion,
    #[serde(rename = "mr.comment.markdown")]
    MrCommentMarkdown,
    #[serde(rename = "mr.comment.cancel")]
    MrCommentCancel,
    #[serde(rename = "mr.comment.send_now")]
    MrCommentSendNow,
    #[serde(rename = "mr.comment.to_draft")]
    MrCommentToDraft,
    #[serde(rename = "mr.comment.reply")]
    MrCommentReply,
    #[serde(rename = "mr.comment.write")]
    MrCommentWrite,
    /// Takes `name`.
    #[serde(rename = "mr.discussion.label")]
    MrDiscussionLabel,
    #[serde(rename = "mr.discussion.resolved")]
    MrDiscussionResolved,
    /// Takes `count`.
    #[serde(rename = "mr.discussion.answers")]
    MrDiscussionAnswers,
    #[serde(rename = "mr.discussion.outdated")]
    MrDiscussionOutdated,
    #[serde(rename = "mr.discussion.resolve")]
    MrDiscussionResolve,
    #[serde(rename = "mr.discussion.reopen")]
    MrDiscussionReopen,
    #[serde(rename = "mr.discussion.fold")]
    MrDiscussionFold,
    #[serde(rename = "mr.talk.title")]
    MrTalkTitle,
    #[serde(rename = "mr.unsent.label")]
    MrUnsentLabel,
    #[serde(rename = "mr.unsent.pill")]
    MrUnsentPill,
    #[serde(rename = "mr.unsent.gone")]
    MrUnsentGone,
    #[serde(rename = "mr.unsent.edit")]
    MrUnsentEdit,
    #[serde(rename = "mr.unsent.delete")]
    MrUnsentDelete,
    #[serde(rename = "mr.unsent.move")]
    MrUnsentMove,
    #[serde(rename = "mr.unsent.general")]
    MrUnsentGeneral,
    #[serde(rename = "mr.unsent.moving")]
    MrUnsentMoving,
    /// Takes `count`.
    #[serde(rename = "mr.unsent.count")]
    MrUnsentCount,
    #[serde(rename = "mr.unsent.send")]
    MrUnsentSend,
    #[serde(rename = "mr.unsent.count_one")]
    MrUnsentCountOne,
    #[serde(rename = "mr.discussion.open_one")]
    MrDiscussionOpenOne,
    #[serde(rename = "mr.approve_open")]
    MrApproveOpen,
    #[serde(rename = "mr.unapprove")]
    MrUnapprove,
    /// Takes `reference`.
    #[serde(rename = "mr.approve_dialog.title")]
    MrApproveDialogTitle,
    #[serde(rename = "mr.approve_dialog.comment")]
    MrApproveDialogComment,
    #[serde(rename = "mr.approve_dialog.placeholder")]
    MrApproveDialogPlaceholder,
    #[serde(rename = "mr.approve_dialog.resolve")]
    MrApproveDialogResolve,
    /// Takes `count`.
    #[serde(rename = "mr.approve_dialog.draft")]
    MrApproveDialogDraft,
    #[serde(rename = "mr.approve_dialog.confirm")]
    MrApproveDialogConfirm,
    /// Takes `reason`.
    #[serde(rename = "mr.approve_failed.draft")]
    MrApproveFailedDraft,
    /// Takes `reason`.
    #[serde(rename = "mr.approve_failed.comment")]
    MrApproveFailedComment,
    /// Takes `reason`.
    #[serde(rename = "mr.approve_failed.resolve")]
    MrApproveFailedResolve,
    /// Takes `reason`.
    #[serde(rename = "mr.approve_failed.approve")]
    MrApproveFailedApprove,
    #[serde(rename = "mr.reviewers.edit")]
    MrReviewersEdit,
    #[serde(rename = "mr.reviewers.add_me")]
    MrReviewersAddMe,
    /// Takes `reference`.
    #[serde(rename = "mr.reviewers.title")]
    MrReviewersTitle,
    #[serde(rename = "mr.reviewers.search")]
    MrReviewersSearch,
    #[serde(rename = "mr.reviewers.current")]
    MrReviewersCurrent,
    #[serde(rename = "mr.reviewers.found")]
    MrReviewersFound,
    /// Takes `name`.
    #[serde(rename = "mr.reviewers.add")]
    MrReviewersAdd,
    /// Takes `name`.
    #[serde(rename = "mr.reviewers.remove")]
    MrReviewersRemove,
    #[serde(rename = "mr.reviewers.none_found")]
    MrReviewersNoneFound,
    #[serde(rename = "mr.reviewers.done")]
    MrReviewersDone,
    #[serde(rename = "mr.reviewers.you")]
    MrReviewersYou,
    /// Takes `command`.
    #[serde(rename = "emoji.pick")]
    EmojiPick,
    #[serde(rename = "emoji.search")]
    EmojiSearch,
    #[serde(rename = "emoji.list")]
    EmojiList,
    #[serde(rename = "emoji.none")]
    EmojiNone,
    #[serde(rename = "sessions.new.model.pick")]
    SessionsNewModelPick,
    #[serde(rename = "sessions.new.name.field")]
    SessionsNewNameField,
    #[serde(rename = "sessions.new.name.placeholder")]
    SessionsNewNamePlaceholder,
    /// Takes `when`.
    #[serde(rename = "sessions.new.model.used_up")]
    SessionsNewModelUsedUp,
    /// Takes `number`.
    #[serde(rename = "mr.link.open")]
    MrLinkOpen,
    #[serde(rename = "sessions.cleared.title")]
    SessionsClearedTitle,
    #[serde(rename = "sessions.cleared.keep")]
    SessionsClearedKeep,
    #[serde(rename = "sessions.cleared.skip")]
    SessionsClearedSkip,
    #[serde(rename = "settings.rubric.code")]
    SettingsRubricCode,
    #[serde(rename = "settings.rubric.plugins")]
    SettingsRubricPlugins,
    #[serde(rename = "settings.rubric.hooks")]
    SettingsRubricHooks,
    #[serde(rename = "settings.rubric.sessions")]
    SettingsRubricSessions,
    #[serde(rename = "settings.default_model")]
    SettingsDefaultModel,
    #[serde(rename = "settings.default_model_hint")]
    SettingsDefaultModelHint,
    #[serde(rename = "hooks.hint")]
    HooksHint,
    #[serde(rename = "hooks.reading")]
    HooksReading,
    #[serde(rename = "hooks.none")]
    HooksNone,
    #[serde(rename = "hooks.not_found")]
    HooksNotFound,
    #[serde(rename = "hooks.version_unknown")]
    HooksVersionUnknown,
    #[serde(rename = "hooks.current")]
    HooksCurrent,
    /// Takes `{version}`.
    #[serde(rename = "hooks.available")]
    HooksAvailable,
    /// Takes `{name}`.
    #[serde(rename = "hooks.source.crate")]
    HooksSourceCrate,
    /// Takes `{name}`.
    #[serde(rename = "hooks.source.npm")]
    HooksSourceNpm,
    /// Takes `{name}`.
    #[serde(rename = "hooks.source.system")]
    HooksSourceSystem,
    #[serde(rename = "hooks.repository")]
    HooksRepository,
    #[serde(rename = "hooks.repository_placeholder")]
    HooksRepositoryPlaceholder,
    #[serde(rename = "hooks.error.not_a_repository")]
    HooksErrorNotARepository,
    #[serde(rename = "hooks.error.storage")]
    HooksErrorStorage,
    #[serde(rename = "hooks.summary_update")]
    HooksSummaryUpdate,
    /// Takes `{count}`.
    #[serde(rename = "hooks.summary_updates")]
    HooksSummaryUpdates,
    #[serde(rename = "hooks.release")]
    HooksRelease,
    #[serde(rename = "hooks.tools")]
    HooksTools,
    #[serde(rename = "hooks.script")]
    HooksScript,
    #[serde(rename = "hooks.name_source")]
    HooksNameSource,
    #[serde(rename = "hooks.change_source")]
    HooksChangeSource,
    #[serde(rename = "code.php.title")]
    CodePhpTitle,
    #[serde(rename = "code.php.hint")]
    CodePhpHint,
    /// Takes `name`.
    #[serde(rename = "code.loading")]
    CodeLoading,
    /// Takes `name`.
    #[serde(rename = "code.checking")]
    CodeChecking,
    /// Takes `version`.
    #[serde(rename = "code.installed")]
    CodeInstalled,
    /// Takes `name`.
    #[serde(rename = "code.remove_label")]
    CodeRemoveLabel,
    #[serde(rename = "code.failed.damaged")]
    CodeFailedDamaged,
    #[serde(rename = "code.failed.no_loader")]
    CodeFailedNoLoader,
    #[serde(rename = "code.failed.busy")]
    CodeFailedBusy,
    #[serde(rename = "code.jump.choose")]
    CodeJumpChoose,
    #[serde(rename = "code.jump.places")]
    CodeJumpPlaces,
    #[serde(rename = "code.jump.back")]
    CodeJumpBack,
    #[serde(rename = "code.jump.forward")]
    CodeJumpForward,
    /// Takes `name`.
    #[serde(rename = "code.not_running")]
    CodeNotRunning,
    #[serde(rename = "code.ready")]
    CodeReady,
    #[serde(rename = "code.off")]
    CodeOff,
    #[serde(rename = "code.none")]
    CodeNone,
    /// Takes `size`.
    #[serde(rename = "code.size")]
    CodeSize,
    /// Takes `name`, `program`.
    #[serde(rename = "code.size_with_program")]
    CodeSizeWithProgram,
    #[serde(rename = "code.setup")]
    CodeSetup,
    /// Takes `program`.
    #[serde(rename = "code.finish")]
    CodeFinish,
    #[serde(rename = "code.retry")]
    CodeRetry,
    #[serde(rename = "code.restart")]
    CodeRestart,
    /// Takes `name`.
    #[serde(rename = "code.menu")]
    CodeMenu,
    /// Takes `step`, `steps`.
    #[serde(rename = "code.step")]
    CodeStep,
    #[serde(rename = "code.goes_on")]
    CodeGoesOn,
    #[serde(rename = "code.setup_failed")]
    CodeSetupFailed,
    #[serde(rename = "code.show_message")]
    CodeShowMessage,
    #[serde(rename = "code.not_running_hint")]
    CodeNotRunningHint,
    #[serde(rename = "code.missing.size")]
    CodeMissingSize,
    #[serde(rename = "code.rust.title")]
    CodeRustTitle,
    #[serde(rename = "code.rust.hint")]
    CodeRustHint,
    /// Takes `program`.
    #[serde(rename = "code.missing.program")]
    CodeMissingProgram,
    /// Takes `program`.
    #[serde(rename = "code.missing.loading")]
    CodeMissingLoading,
    /// Takes `program`.
    #[serde(rename = "code.missing.installing")]
    CodeMissingInstalling,
    #[serde(rename = "file.search.label")]
    FileSearchLabel,
    #[serde(rename = "file.search.field")]
    FileSearchField,
    #[serde(rename = "console.code.code")]
    ConsoleCodeCode,
    #[serde(rename = "console.code.diagram")]
    ConsoleCodeDiagram,
    #[serde(rename = "console.code.drawing")]
    ConsoleCodeDrawing,
    #[serde(rename = "console.code.diagram_failed")]
    ConsoleCodeDiagramFailed,
    #[serde(rename = "diagram.open")]
    DiagramOpen,
    #[serde(rename = "diagram.zoom")]
    DiagramZoom,
    #[serde(rename = "diagram.smaller")]
    DiagramSmaller,
    #[serde(rename = "diagram.larger")]
    DiagramLarger,
    #[serde(rename = "diagram.fit")]
    DiagramFit,
    #[serde(rename = "diagram.key_wheel")]
    DiagramKeyWheel,
    #[serde(rename = "diagram.key_zoom")]
    DiagramKeyZoom,
    #[serde(rename = "diagram.key_drag")]
    DiagramKeyDrag,
    #[serde(rename = "diagram.key_move")]
    DiagramKeyMove,
    #[serde(rename = "diagram.copy")]
    DiagramCopy,
    #[serde(rename = "diagram.copied")]
    DiagramCopied,
    #[serde(rename = "diagram.copy_failed")]
    DiagramCopyFailed,
    #[serde(rename = "diagram.copy_source")]
    DiagramCopySource,
    #[serde(rename = "diagram.source_copied")]
    DiagramSourceCopied,
    #[serde(rename = "diagram.save")]
    DiagramSave,
    #[serde(rename = "diagram.save_failed")]
    DiagramSaveFailed,
    #[serde(rename = "diagram.actual")]
    DiagramActual,
    #[serde(rename = "diagram.whole")]
    DiagramWhole,
    #[serde(rename = "diagram.kind.flowchart")]
    DiagramKindFlowchart,
    #[serde(rename = "diagram.kind.sequence")]
    DiagramKindSequence,
    #[serde(rename = "diagram.kind.class")]
    DiagramKindClass,
    #[serde(rename = "diagram.kind.state")]
    DiagramKindState,
    #[serde(rename = "diagram.kind.er")]
    DiagramKindEr,
    #[serde(rename = "diagram.kind.gantt")]
    DiagramKindGantt,
    #[serde(rename = "diagram.kind.pie")]
    DiagramKindPie,
    #[serde(rename = "diagram.kind.mindmap")]
    DiagramKindMindmap,
    #[serde(rename = "diagram.kind.timeline")]
    DiagramKindTimeline,
    #[serde(rename = "diagram.kind.git")]
    DiagramKindGit,
    #[serde(rename = "diagram.kind.journey")]
    DiagramKindJourney,
    #[serde(rename = "diagram.save_picture")]
    DiagramSavePicture,
    #[serde(rename = "diagram.save_picture_failed")]
    DiagramSavePictureFailed,
    #[serde(rename = "diagram.file_name")]
    DiagramFileName,
    #[serde(rename = "drawing.title")]
    DrawingTitle,
    #[serde(rename = "drawing.failed")]
    DrawingFailed,
    #[serde(rename = "drawing.not_svg")]
    DrawingNotSvg,
    #[serde(rename = "drawing.no_size")]
    DrawingNoSize,
    #[serde(rename = "drawing.open")]
    DrawingOpen,
    #[serde(rename = "drawing.paper")]
    DrawingPaper,
    #[serde(rename = "drawing.file_name")]
    DrawingFileName,
    #[serde(rename = "sound.position")]
    SoundPosition,
    #[serde(rename = "sound.time")]
    SoundTime,
    #[serde(rename = "sound.play")]
    SoundPlay,
    #[serde(rename = "sound.pause")]
    SoundPause,
    #[serde(rename = "sound.volume")]
    SoundVolume,
    #[serde(rename = "sound.mute")]
    SoundMute,
    #[serde(rename = "sound.unmute")]
    SoundUnmute,
    #[serde(rename = "sound.missing")]
    SoundMissing,
    #[serde(rename = "sound.too_large")]
    SoundTooLarge,
    #[serde(rename = "sound.broken")]
    SoundBroken,
}

impl TextKey {
    /// Every key.
    pub const ALL: [TextKey; 1281] = [
        TextKey::AppName,
        TextKey::AppDevelopment,
        TextKey::AppVersion,
        TextKey::ProjectsTitle,
        TextKey::ProjectsAdd,
        TextKey::ProjectsRemove,
        TextKey::ProjectsFolderMissing,
        TextKey::ProjectsEmptyTitle,
        TextKey::ProjectsEmptyHint,
        TextKey::ProjectsErrorNotAFolder,
        TextKey::ProjectsErrorStorage,
        TextKey::ToastDismiss,
        TextKey::SessionsNewOpen,
        TextKey::SessionsNewTitle,
        TextKey::SessionsNewLoading,
        TextKey::SessionsNewRunningOutside,
        TextKey::SessionsNewFreshTitle,
        TextKey::SessionsNewFreshHint,
        TextKey::SessionsNewResumeTitle,
        TextKey::SessionsNewResumeEmpty,
        TextKey::ProjectsErrorHasSessions,
        TextKey::SessionsUntitled,
        TextKey::SessionsStateResting,
        TextKey::SessionsStateWorking,
        TextKey::SessionsStateYourTurn,
        TextKey::ConsoleComposerPlaceholder,
        TextKey::ConsoleComposerSend,
        TextKey::ConsoleQueued,
        TextKey::ConsoleWithdrawQueued,
        TextKey::ConsoleToEnd,
        TextKey::ConsoleMoveQueued,
        TextKey::ConsoleEditQueued,
        TextKey::ConsoleEditQueuedField,
        TextKey::ConsoleEditQueuedHint,
        TextKey::ConsoleSaveQueued,
        TextKey::ConsoleChangesShow,
        TextKey::ConsoleChangesCreated,
        TextKey::ConsoleChangesEdited,
        TextKey::ConsoleChangesDeleted,
        TextKey::ConsoleChangesNoDiff,
        TextKey::ConsoleChangesAllLines,
        TextKey::ConsoleChangesFewerLines,
        TextKey::ConsoleChangesMoreFiles,
        TextKey::ConsoleChangesNotNamed,
        TextKey::ConsoleWorktreeTitle,
        TextKey::ConsoleWorktreeFrom,
        TextKey::ConsoleWorktreeRead,
        TextKey::ConsoleWorktreeGone,
        TextKey::ConsoleWorktreeGoneRead,
        TextKey::ConsoleWorktreeNoChanges,
        TextKey::ConsolePictureOpen,
        TextKey::ConsolePictureBefore,
        TextKey::ConsolePictureAfter,
        TextKey::ConsolePictureMissing,
        TextKey::ConsolePictureNotShown,
        TextKey::ConsolePictureInfo,
        TextKey::ConsoleToolRunning,
        TextKey::ConsoleToolFailed,
        TextKey::ConsoleToolBrowse,
        TextKey::ConsoleToolCalled,
        TextKey::ConsoleToolResult,
        TextKey::ConsoleToolSucceeded,
        TextKey::ConsoleToolOutcomeFailed,
        TextKey::ConsoleToolOutcomeRunning,
        TextKey::ConsoleToolOutputLines,
        TextKey::ConsoleToolExitCode,
        TextKey::ConsoleToolTook,
        TextKey::ConsoleNoticeTurnFailed,
        TextKey::ConsoleNoticeLoginNeeded,
        TextKey::ConsoleNoticeLoginReason,
        TextKey::ConsoleNoticeProcessEnded,
        TextKey::ConsoleNoticeStartFailed,
        TextKey::SessionsStateNeedsYou,
        TextKey::ConsolePermissionTitle,
        TextKey::ConsolePermissionAllow,
        TextKey::ConsolePermissionDeny,
        TextKey::ConsolePermissionAllowed,
        TextKey::ConsolePermissionDenied,
        TextKey::ConsoleQuestionSubmit,
        TextKey::ConsoleQuestionOther,
        TextKey::ConsoleQuestionRecommended,
        TextKey::ConsoleQuestionNext,
        TextKey::ConsoleQuestionRead,
        TextKey::ConsoleQuestionWaiting,
        TextKey::ConsoleQuestionBack,
        TextKey::ConsoleQuestionHintOne,
        TextKey::ConsoleQuestionHintSeveral,
        TextKey::ConsoleQuestionOwn,
        TextKey::ConsoleQuestionAnswer,
        TextKey::ConsoleQuestionAnswers,
        TextKey::ConsoleRequestDropped,
        TextKey::ConsoleRequestError,
        TextKey::SessionsCloseLabel,
        TextKey::SessionsCloseConfirm,
        TextKey::SessionsCloseYes,
        TextKey::AppQuitConfirm,
        TextKey::AppQuitYes,
        TextKey::DialogCancel,
        TextKey::DialogSure,
        TextKey::ConsoleEmptyTitle,
        TextKey::ProjectsMenu,
        TextKey::ConsoleCodeCopy,
        TextKey::ConsoleAnswerCopy,
        TextKey::ConsoleUserCopy,
        TextKey::ConsoleCodeCopied,
        TextKey::ConsoleLoading,
        TextKey::ConsoleFreshTitle,
        TextKey::ConsoleFreshFlight,
        TextKey::ConsoleFreshNumber,
        TextKey::ConsoleFreshDestination,
        TextKey::ConsoleFreshStatus,
        TextKey::ConsoleFreshBoarding,
        TextKey::ConsoleFreshDeparted,
        TextKey::ConsoleFreshGoals,
        TextKey::ConsoleFreshFacts,
        TextKey::StartProjects,
        TextKey::StartSessions,
        TextKey::StartLimits,
        TextKey::StartConflicts,
        TextKey::StartFavorites,
        TextKey::StartLoading,
        TextKey::StartReady,
        TextKey::StartCleared,
        TextKey::StartPageLast,
        TextKey::StartPageProject,
        TextKey::StartPageNews,
        TextKey::StartPageNoSessions,
        TextKey::StartPageYou,
        TextKey::StartPageStatusNeedsYou,
        TextKey::StartPageStatusYourTurn,
        TextKey::StartPageStatusWorking,
        TextKey::StartPageStatusBackground,
        TextKey::StartPageStatusInTerminal,
        TextKey::StartPageStatusSuggestion,
        TextKey::StartPageStatusContext,
        TextKey::StartPageStatusResting,
        TextKey::ConsoleFreshPass,
        TextKey::ConsoleFreshFrom,
        TextKey::ConsoleFreshTo,
        TextKey::StartPageShow,
        TextKey::StartPageClaudeAvailable,
        TextKey::StartPageClaudeUpdate,
        TextKey::StartPageClaudeRunning,
        TextKey::StartPageClaudeDone,
        TextKey::StartPageClaudeRestart,
        TextKey::StartPageClaudeFailed,
        TextKey::StartPageClaudeNoReason,
        TextKey::StartPageClaudeRetry,
        TextKey::ConsoleCodeMoreLines,
        TextKey::ConsoleCodeShowAll,
        TextKey::ConsoleCodeFewerLines,
        TextKey::ConsoleToolOpen,
        TextKey::ConsoleToolBack,
        TextKey::ConsoleToolPrevious,
        TextKey::ConsoleToolNext,
        TextKey::ConsoleToolPosition,
        TextKey::ConsoleToolOutput,
        TextKey::ConsoleToolNoOutput,
        TextKey::ConsoleToolOutputShortened,
        TextKey::ConsoleToolUnknown,
        TextKey::UsageTitle,
        TextKey::UsageFiveHour,
        TextKey::UsageSevenDay,
        TextKey::UsageResets,
        TextKey::UsageSpoken,
        TextKey::UsageEmpty,
        TextKey::UsageRefresh,
        TextKey::UsageErrorUnknownAccount,
        TextKey::UsageErrorNotAsked,
        TextKey::UsageErrorNotUnderstood,
        TextKey::StashesOpen,
        TextKey::StashesTitle,
        TextKey::StashesEmpty,
        TextKey::StashesBranch,
        TextKey::StashesShortened,
        TextKey::StashesUnknown,
        TextKey::DialogClose,
        TextKey::DialogWhole,
        TextKey::DialogResize,
        TextKey::DialogSplit,
        TextKey::ConsoleHistoryOpen,
        TextKey::ConsoleHistoryTitle,
        TextKey::ConsoleHistorySearch,
        TextKey::ConsoleHistoryEmpty,
        TextKey::TimelineOpen,
        TextKey::TimelineTitleSession,
        TextKey::TimelineTitleProject,
        TextKey::TimelineEmpty,
        TextKey::TimelineKindFileCreated,
        TextKey::TimelineKindFileChanged,
        TextKey::TimelineKindFileDeleted,
        TextKey::TimelineKindBranchCreated,
        TextKey::TimelineKindBranchUpdated,
        TextKey::TimelineKindBranchDeleted,
        TextKey::TimelineKindCommit,
        TextKey::TimelineKindPush,
        TextKey::TimelineKindStashCreated,
        TextKey::TimelineKindStashUpdated,
        TextKey::TimelineKindStashDeleted,
        TextKey::TimelineKindQuestion,
        TextKey::EditorText,
        TextKey::EditorPlace,
        TextKey::EditorSelected,
        TextKey::EditorSearch,
        TextKey::EditorTakeBack,
        TextKey::EditorDecided,
        TextKey::EditorError,
        TextKey::EditorStatusSaved,
        TextKey::EditorStatusUnsaved,
        TextKey::EditorStatusClaude,
        TextKey::EditorStatusConflict,
        TextKey::EditorStatusFailed,
        TextKey::EditorStatusLocked,
        TextKey::EditorStatusGone,
        TextKey::EditorLockedOutside,
        TextKey::EditorLockedTooLarge,
        TextKey::EditorLockedLineEnds,
        TextKey::EditorChangeCount,
        TextKey::EditorChangePrevious,
        TextKey::EditorChangeNext,
        TextKey::EditorConflictTitle,
        TextKey::EditorConflictDeleted,
        TextKey::EditorConflictHint,
        TextKey::EditorConflictMine,
        TextKey::EditorConflictTheirs,
        TextKey::EditorConflictTogether,
        TextKey::EditorConflictDelete,
        TextKey::EditorConflictChoose,
        TextKey::EditorConflictSpot,
        TextKey::EditorConflictMyLines,
        TextKey::EditorConflictTheirLines,
        TextKey::EditorConflictNoLines,
        TextKey::EditorConflictApply,
        TextKey::EditorConflictBack,
        TextKey::EditorServerOff,
        TextKey::EditorServerIncomplete,
        TextKey::EditorServerReading,
        TextKey::EditorServerUnknown,
        TextKey::EditorServerSettings,
        TextKey::EditorProblemsErrors,
        TextKey::EditorProblemsWarnings,
        TextKey::EditorProblemsNext,
        TextKey::EditorToClaudeAction,
        TextKey::EditorToClaudeLabel,
        TextKey::EditorToClaudeDone,
        TextKey::EditorRenameTitle,
        TextKey::EditorRenameField,
        TextKey::EditorRenameRun,
        TextKey::EditorRenameSearching,
        TextKey::EditorRenameCount,
        TextKey::EditorRenameFile,
        TextKey::EditorRenameFolder,
        TextKey::EditorRenameNone,
        TextKey::EditorRenameNoAnswer,
        TextKey::EditorRenameFailed,
        TextKey::EditorRenameForeign,
        TextKey::EditorRenameOutdated,
        TextKey::EditorRenameUnsaved,
        TextKey::EditorRenameClaude,
        TextKey::EditorRenameNotWritten,
        TextKey::EditorRenameLeft,
        TextKey::EditorRenameDone,
        TextKey::EditorRenameUndo,
        TextKey::EditorRenameUndone,
        TextKey::FileOpen,
        TextKey::FileMissing,
        TextKey::FileNotText,
        TextKey::FileImageInfo,
        TextKey::FileImageFit,
        TextKey::FileImageActual,
        TextKey::FileImageStrip,
        TextKey::FileImageShow,
        TextKey::FileShortened,
        TextKey::WindowMinimize,
        TextKey::WindowMaximize,
        TextKey::WindowClose,
        TextKey::SessionsRenameLabel,
        TextKey::SessionsRenameField,
        TextKey::LinksIntro,
        TextKey::LinksBrowser,
        TextKey::LinksSystem,
        TextKey::LinksProfile,
        TextKey::LinksLastProfile,
        TextKey::LinksProfileGone,
        TextKey::LinksDomains,
        TextKey::LinksDomainsHint,
        TextKey::LinksDomain,
        TextKey::LinksDomainProfile,
        TextKey::LinksNewProfile,
        TextKey::LinksAdd,
        TextKey::LinksRemove,
        TextKey::LinksErrorNoDomain,
        TextKey::LinksErrorNotStored,
        TextKey::LinksErrorLoad,
        TextKey::SessionsMenu,
        TextKey::SessionsRenameOpen,
        TextKey::SessionsPinOn,
        TextKey::SessionsPinOff,
        TextKey::SessionsPinMark,
        TextKey::SessionsMuteOn,
        TextKey::SessionsMuteOff,
        TextKey::SessionsMuteMark,
        TextKey::ConsoleDetailsLabel,
        TextKey::ConsoleDetailsContext,
        TextKey::ConsoleDetailsTokens,
        TextKey::ConsoleDetailsCost,
        TextKey::ConsoleCommandsLabel,
        TextKey::ConsoleCommandsSkill,
        TextKey::ConsoleCommandsTower,
        TextKey::ConsoleCommandsClaudeAccount,
        TextKey::ConsoleCommandsGame,
        TextKey::GameTitle,
        TextKey::GameLoading,
        TextKey::GameNotLoaded,
        TextKey::GameNotKept,
        TextKey::GameKeySail,
        TextKey::GameKeySalvage,
        TextKey::GameKeySpace,
        TextKey::GameKeyHut,
        TextKey::GameKeyHold,
        TextKey::ConsoleNoticeCompacted,
        TextKey::ConsoleNoticeCompactedSummary,
        TextKey::SessionsStateInTerminal,
        TextKey::SessionsStateBackground,
        TextKey::TerminalOpen,
        TextKey::TerminalOpenLabel,
        TextKey::TerminalTitle,
        TextKey::TerminalHint,
        TextKey::TerminalBack,
        TextKey::TerminalErrorAtWork,
        TextKey::TerminalErrorNotStarted,
        TextKey::ConsoleDetailsModelMenu,
        TextKey::ConsoleDetailsEffort,
        TextKey::ConsoleDetailsEffortMenu,
        TextKey::ConsoleDetailsCompact,
        TextKey::ConsoleDetailsCompactLabel,
        TextKey::ConsoleDetailsModelUnknown,
        TextKey::ConsoleNoticeModeRefused,
        TextKey::ConsoleDetailsModeMenu,
        TextKey::ConsoleDetailsModeUnknown,
        TextKey::ConsoleModeDefault,
        TextKey::ConsoleModeAcceptEdits,
        TextKey::ConsoleModePlan,
        TextKey::ConsoleModeAuto,
        TextKey::ConsoleModeDontAsk,
        TextKey::ConsoleModeBypassPermissions,
        TextKey::ConsoleToolSteps,
        TextKey::ConsoleToolStepCount,
        TextKey::SidebarCollapse,
        TextKey::SidebarExpand,
        TextKey::UsageRing,
        TextKey::ConsoleNoticeTurnStopped,
        TextKey::DictationStart,
        TextKey::DictationOpening,
        TextKey::DictationNothingHint,
        TextKey::DictationHoldHint,
        TextKey::DictationSendsNow,
        TextKey::DictationStopsSending,
        TextKey::DictationLetGo,
        TextKey::DictationLetGoSend,
        TextKey::DictationDiscards,
        TextKey::DictationStops,
        TextKey::DictationListening,
        TextKey::DictationRecognizing,
        TextKey::DictationHold,
        TextKey::DictationNothing,
        TextKey::DictationSetupLanguageTitle,
        TextKey::DictationSetupLanguageHint,
        TextKey::DictationSetupLanguageDe,
        TextKey::DictationSetupLanguageEn,
        TextKey::DictationSendWord,
        TextKey::DictationSending,
        TextKey::DictationErrorNoRecorder,
        TextKey::DictationErrorRecorder,
        TextKey::DictationErrorNoSignal,
        TextKey::DictationErrorNotInstalled,
        TextKey::DictationErrorModelMissing,
        TextKey::DictationErrorFailed,
        TextKey::DictationKeyControl,
        TextKey::DictationKeyAlt,
        TextKey::DictationKeyShift,
        TextKey::DictationKeyMeta,
        TextKey::DictationKeySpace,
        TextKey::FavoritesTitle,
        TextKey::FavoritesKeep,
        TextKey::FavoritesKept,
        TextKey::FavoritesSearch,
        TextKey::FavoritesCount,
        TextKey::FavoritesThisSession,
        TextKey::FavoritesEmpty,
        TextKey::FavoritesEmptySession,
        TextKey::FavoritesNoMatch,
        TextKey::FavoritesShow,
        TextKey::FavoritesRemove,
        TextKey::FavoritesConfirm,
        TextKey::FavoritesErrorStorage,
        TextKey::FavoritesErrorProjectGone,
        TextKey::FavoritesErrorConversationGone,
        TextKey::FavoritesErrorRunningOutside,
        TextKey::DictationSetupSendTitle,
        TextKey::DictationSetupSendHint,
        TextKey::DictationSetupKeyTitle,
        TextKey::DictationSetupKeyHint,
        TextKey::DictationSetupKeyWaiting,
        TextKey::DictationSetupKeyPress,
        TextKey::DictationSetupKeyChange,
        TextKey::DictationSetupKeyReset,
        TextKey::DictationSetupKeyRefusedPlain,
        TextKey::DictationSetupKeyRefusedTaken,
        TextKey::DictationSetupTitle,
        TextKey::DictationSetupIntro,
        TextKey::DictationSetupInstall,
        TextKey::DictationSetupNotOffered,
        TextKey::DictationSetupModel,
        TextKey::DictationSetupModelLoadLabel,
        TextKey::DictationSetupModelHintTurboQ5,
        TextKey::DictationSetupModelHintTurboQ8,
        TextKey::DictationSetupModelInstalled,
        TextKey::DictationSetupModelRemoveLabel,
        TextKey::DictationSetupModelLoad,
        TextKey::DictationSetupModelLoading,
        TextKey::DictationSetupModelChecking,
        TextKey::DictationSetupModelRemove,
        TextKey::DictationSetupModelReady,
        TextKey::DictationSetupDeviceTitle,
        TextKey::DictationSetupDeviceNpu,
        TextKey::DictationSetupDeviceGraphics,
        TextKey::DictationSetupDeviceCpu,
        TextKey::DictationSetupDeviceUnknown,
        TextKey::DictationSetupNpuUnused,
        TextKey::DictationSetupReleaseTitle,
        TextKey::DictationSetupReleaseHint,
        TextKey::DictationSetupReleaseNever,
        TextKey::DictationSetupReleaseOneMinute,
        TextKey::DictationSetupReleaseTenMinutes,
        TextKey::DictationSetupReleaseOneHour,
        TextKey::DictationSetupErrorNoLoader,
        TextKey::DictationSetupErrorDamaged,
        TextKey::DictationSetupErrorModel,
        TextKey::DictationSetupErrorRelease,
        TextKey::DictationSetupErrorSetup,
        TextKey::ConsoleComposerStop,
        TextKey::ConsoleComposerStopLabel,
        TextKey::BackgroundTitle,
        TextKey::BackgroundStop,
        TextKey::BackgroundShellsOne,
        TextKey::BackgroundShellsMany,
        TextKey::BackgroundAgentsOne,
        TextKey::BackgroundAgentsMany,
        TextKey::BackgroundWorkflowsOne,
        TextKey::BackgroundWorkflowsMany,
        TextKey::BackgroundOthersOne,
        TextKey::BackgroundOthersMany,
        TextKey::BackgroundGroupShells,
        TextKey::BackgroundGroupAgents,
        TextKey::BackgroundGroupWorkflows,
        TextKey::BackgroundGroupOthers,
        TextKey::BackgroundWorkflowDone,
        TextKey::ConsoleToolStopTask,
        TextKey::TimelineTitleAll,
        TextKey::StashesOrigin,
        TextKey::TimelineSearch,
        TextKey::TimelineNoMatch,
        TextKey::TimelineCount,
        TextKey::TimelineFilterLabel,
        TextKey::TimelineFilterAll,
        TextKey::TimelineFilterFiles,
        TextKey::TimelineFilterBranches,
        TextKey::TimelineFilterCommits,
        TextKey::TimelineFilterStashes,
        TextKey::TimelineFilterQuestions,
        TextKey::TimelineFilterFailed,
        TextKey::FilePreview,
        TextKey::FileSource,
        TextKey::FileViewLabel,
        TextKey::FileFrontMatter,
        TextKey::ConsoleActivityWorking,
        TextKey::ConsoleActivityBackground,
        TextKey::ConsoleActivityElapsed,
        TextKey::ConsoleActivitySpoken,
        TextKey::ConsoleActivityTokens,
        TextKey::ViewsLabel,
        TextKey::ViewsConversation,
        TextKey::ViewsCommands,
        TextKey::ViewsCommandsEmpty,
        TextKey::ViewsCommandsLoading,
        TextKey::PdfOnePage,
        TextKey::PdfPageCount,
        TextKey::PdfOpenWith,
        TextKey::PdfView,
        TextKey::PdfSave,
        TextKey::PdfZoom,
        TextKey::PdfFitWidth,
        TextKey::PdfFitPage,
        TextKey::PdfSmaller,
        TextKey::PdfLarger,
        TextKey::PdfPages,
        TextKey::PdfGoToPage,
        TextKey::PdfPrevious,
        TextKey::PdfNext,
        TextKey::PdfPlace,
        TextKey::PdfFiles,
        TextKey::PdfFileView,
        TextKey::PdfFileSave,
        TextKey::PdfFileOpen,
        TextKey::PdfFileProgram,
        TextKey::PdfMoreFiles,
        TextKey::PdfSaveAll,
        TextKey::PdfTaken,
        TextKey::PdfOverwrite,
        TextKey::PdfSkip,
        TextKey::PdfCancel,
        TextKey::PdfSaved,
        TextKey::PdfFrom,
        TextKey::PdfLoading,
        TextKey::PdfMissing,
        TextKey::PdfNotShown,
        TextKey::PdfReasonDamaged,
        TextKey::PdfReasonLocked,
        TextKey::PdfReasonTooLarge,
        TextKey::PdfErrorNotThere,
        TextKey::PdfErrorNotWritten,
        TextKey::PdfErrorNotOpened,
        TextKey::ViewsNews,
        TextKey::ViewsUncommitted,
        TextKey::ViewsShowInFiles,
        TextKey::ViewsShowCommand,
        TextKey::ViewsResize,
        TextKey::FilesMenu,
        TextKey::FilesCopyPath,
        TextKey::FilesDiffCommitted,
        TextKey::FilesEditsTitle,
        TextKey::FilesFilterLabel,
        TextKey::FilesFilterBranch,
        TextKey::FilesFilterUncommitted,
        TextKey::FilesFilterChanged,
        TextKey::FilesFilterRead,
        TextKey::FilesFilterProject,
        TextKey::FilesSearch,
        TextKey::FilesSearchKey,
        TextKey::FilesReload,
        TextKey::FilesShowContent,
        TextKey::FilesShowDiff,
        TextKey::FilesContentOrDiff,
        TextKey::FilesPick,
        TextKey::FilesLinkedFolder,
        TextKey::SearchProjectTitle,
        TextKey::SearchProjectBy,
        TextKey::SearchProjectByName,
        TextKey::SearchProjectByText,
        TextKey::SearchProjectNameField,
        TextKey::SearchProjectTextField,
        TextKey::SearchProjectHint,
        TextKey::SearchProjectTouched,
        TextKey::SearchProjectFiles,
        TextKey::SearchProjectOneFile,
        TextKey::SearchProjectHits,
        TextKey::SearchProjectHitsInOneFile,
        TextKey::SearchProjectOneHit,
        TextKey::SearchProjectMoreFiles,
        TextKey::SearchProjectMoreHits,
        TextKey::SearchProjectWithoutIgnored,
        TextKey::SearchProjectPreview,
        TextKey::SearchProjectBeside,
        TextKey::SearchProjectKeyChoose,
        TextKey::SearchProjectKeyOpen,
        TextKey::SearchProjectKeyTabs,
        TextKey::SearchProjectKeyClose,
        TextKey::FilesPicture,
        TextKey::DiffLine,
        TextKey::DiffLines,
        TextKey::DiffNewFile,
        TextKey::DiffGoneFile,
        TextKey::AppMenu,
        TextKey::AppTextSizeDefault,
        TextKey::AppTextSizeLarge,
        TextKey::AppTextSizeLarger,
        TextKey::SidebarResize,
        TextKey::FooterNeedsYou,
        TextKey::FooterYourTurn,
        TextKey::FooterWorking,
        TextKey::FooterMemory,
        TextKey::FooterUpdateCurrent,
        TextKey::FooterUpdateAsk,
        TextKey::FooterUpdateChecking,
        TextKey::FooterUpdateUnknown,
        TextKey::FooterUpdateAvailable,
        TextKey::FooterUpdateTitle,
        TextKey::FooterUpdateOwn,
        TextKey::FooterUpdateNews,
        TextKey::FooterUpdateMore,
        TextKey::FooterUpdateInstallTitle,
        TextKey::FooterUpdateDownload,
        TextKey::FooterUpdateOpen,
        TextKey::FooterUpdateInstallDeb,
        TextKey::FooterUpdateNoteFeat,
        TextKey::FooterUpdateNoteFix,
        TextKey::FooterUpdateNoteChore,
        TextKey::FooterUpdateNoteOther,
        TextKey::PluginsTitle,
        TextKey::PluginsChecking,
        TextKey::PluginsAvailable,
        TextKey::PluginsAvailableUnnamed,
        TextKey::PluginsUnknown,
        TextKey::PluginsSummaryCurrent,
        TextKey::PluginsSummaryUpdates,
        TextKey::PluginsStale,
        TextKey::PluginsUpdateHint,
        TextKey::PluginsSummaryUpdate,
        TextKey::PluginsInstalled,
        TextKey::PluginsCopyCommand,
        TextKey::PluginsCopyAll,
        TextKey::AccountsTitle,
        TextKey::AccountsHint,
        TextKey::AccountsRemove,
        TextKey::AccountsName,
        TextKey::AccountsAdd,
        TextKey::AccountsPick,
        TextKey::AccountsErrorBlankName,
        TextKey::AccountsErrorNameTaken,
        TextKey::AccountsErrorNotAFolder,
        TextKey::AccountsErrorFolderTaken,
        TextKey::AccountsErrorInUse,
        TextKey::AccountsErrorStorage,
        TextKey::ForgesHint,
        TextKey::ForgesSearching,
        TextKey::ForgesNone,
        TextKey::ForgesSignedIn,
        TextKey::ForgesSignedOut,
        TextKey::ForgesNotKept,
        TextKey::ForgesSignIn,
        TextKey::ForgesSignInAgain,
        TextKey::ForgesSignOut,
        TextKey::ForgesNeedsToken,
        TextKey::ForgesOpenPage,
        TextKey::ForgesToken,
        TextKey::ForgesDetails,
        TextKey::ForgesKindGitlab,
        TextKey::ForgesKindGithub,
        TextKey::ForgesWaySsh,
        TextKey::ForgesWayGh,
        TextKey::ForgesWayManual,
        TextKey::ForgesErrorOffline,
        TextKey::ForgesErrorRejected,
        TextKey::ForgesErrorServer,
        TextKey::ForgesErrorUnknown,
        TextKey::ForgesErrorStorage,
        TextKey::SearchSessionOpen,
        TextKey::SearchSessionField,
        TextKey::SearchSessionCount,
        TextKey::SearchSessionNone,
        TextKey::SearchSessionPrevious,
        TextKey::SearchSessionNext,
        TextKey::SearchSessionLensLabel,
        TextKey::SearchSessionLensAll,
        TextKey::SearchSessionLensPrompts,
        TextKey::SearchSessionLensQuestions,
        TextKey::SearchAllTitle,
        TextKey::SearchAllField,
        TextKey::SearchAllHint,
        TextKey::SearchAllSearching,
        TextKey::SearchAllNoMatch,
        TextKey::SearchAllError,
        TextKey::SearchAllCount,
        TextKey::SearchAllMore,
        TextKey::SearchAllHidden,
        TextKey::SearchAllTools,
        TextKey::SearchAllWhoYou,
        TextKey::SearchAllWhoClaude,
        TextKey::SearchAllWhoTool,
        TextKey::SearchAllWhoTitle,
        TextKey::FilesOpen,
        TextKey::FilesTitle,
        TextKey::FilesEmpty,
        TextKey::FilesConflict,
        TextKey::FilesView,
        TextKey::FilesEdit,
        TextKey::FilesActionRead,
        TextKey::FilesActionCreated,
        TextKey::FilesActionChanged,
        TextKey::FilesActionDeleted,
        TextKey::FilesActionOther,
        TextKey::FilesOtherHint,
        TextKey::FilesFilterNone,
        TextKey::SourcesOpen,
        TextKey::SourcesEmpty,
        TextKey::SourcesKeeps,
        TextKey::SourcesCount,
        TextKey::SourcesSearch,
        TextKey::SourcesFilterLabel,
        TextKey::SourcesFilterAll,
        TextKey::SourcesFilterWeb,
        TextKey::SourcesFilterFiles,
        TextKey::SourcesFilterTemporary,
        TextKey::SourcesFilterNone,
        TextKey::SourcesGroupSearches,
        TextKey::SourcesGroupPages,
        TextKey::SourcesGroupDownloads,
        TextKey::SourcesGroupDerived,
        TextKey::SourcesHits,
        TextKey::SourcesNoHits,
        TextKey::SourcesMarkSubagent,
        TextKey::SourcesMarkFailed,
        TextKey::SourcesMarkTemporary,
        TextKey::SourcesMarkProject,
        TextKey::SourcesMarkGone,
        TextKey::SourcesMarkFetched,
        TextKey::SourcesBySession,
        TextKey::SourcesBySubagent,
        TextKey::SourcesBrowser,
        TextKey::SourcesReceived,
        TextKey::SourcesCharacters,
        TextKey::SourcesFolder,
        TextKey::SourcesFolderError,
        TextKey::SourcesSave,
        TextKey::SourcesSaved,
        TextKey::SourcesSaveError,
        TextKey::SourcesDetailAddress,
        TextKey::SourcesDetailTime,
        TextKey::SourcesDetailBy,
        TextKey::SourcesDetailAnswer,
        TextKey::SourcesDetailPutAside,
        TextKey::SourcesDetailPath,
        TextKey::SourcesDetailSize,
        TextKey::SourcesDetailMadeWith,
        TextKey::SourcesDetailState,
        TextKey::SourcesDetailFiles,
        TextKey::SourcesStateTemporary,
        TextKey::SourcesStateProject,
        TextKey::SourcesStateElsewhere,
        TextKey::SourcesStateGone,
        TextKey::SourcesOrigin,
        TextKey::SourcesMadeFromIt,
        TextKey::SourcesPreview,
        TextKey::FilesGitUnchanged,
        TextKey::FilesGitModified,
        TextKey::FilesGitAdded,
        TextKey::FilesGitUntracked,
        TextKey::FilesGitDeleted,
        TextKey::FilesGitIgnored,
        TextKey::FilesFilterIgnored,
        TextKey::FilesGitNoRepository,
        TextKey::FilesGitOutside,
        TextKey::FilesDiscardOpen,
        TextKey::FilesDiscardConfirm,
        TextKey::FilesDiscardYes,
        TextKey::FilesDiscardAtWork,
        TextKey::FilesDiscardNewFile,
        TextKey::FilesDiscardError,
        TextKey::FilesDiffNone,
        TextKey::FilesDiffUnknown,
        TextKey::FilesDiffShortened,
        TextKey::SessionsConflict,
        TextKey::SessionsConflictMark,
        TextKey::ConsoleDropTitle,
        TextKey::ConsoleDropHint,
        TextKey::ConsoleAttachmentList,
        TextKey::ConsoleAttachmentImage,
        TextKey::ConsoleAttachmentRemove,
        TextKey::ConsoleAttachmentNotAnImage,
        TextKey::ConsoleAttachmentTooLarge,
        TextKey::ConsoleAttachmentTooMany,
        TextKey::ConsoleAttachmentBroken,
        TextKey::ConsoleAttachmentNotSent,
        TextKey::ConsoleAttachmentDismiss,
        TextKey::ConsoleTemplatesOpen,
        TextKey::ConsoleTemplatesEmpty,
        TextKey::ConsoleTemplatesUse,
        TextKey::ConsoleTemplatesRename,
        TextKey::ConsoleTemplatesRemove,
        TextKey::ConsoleTemplatesName,
        TextKey::ConsoleTemplatesNewName,
        TextKey::ConsoleTemplatesSave,
        TextKey::ConsoleTemplatesSaveHint,
        TextKey::ConsoleTemplatesRenameDone,
        TextKey::ConsoleTemplatesErrorBlankName,
        TextKey::ConsoleTemplatesErrorNameTooLong,
        TextKey::ConsoleTemplatesErrorBlankText,
        TextKey::ConsoleTemplatesErrorNameTaken,
        TextKey::ConsoleTemplatesErrorStorage,
        TextKey::ConsolePastePlaceholder,
        TextKey::ConsolePasteChip,
        TextKey::ConsolePasteShow,
        TextKey::ConsolePasteRemove,
        TextKey::ProjectsCollapse,
        TextKey::ProjectsExpand,
        TextKey::ProjectsCollapseAll,
        TextKey::ProjectsExpandAll,
        TextKey::ProjectsOpenFolder,
        TextKey::ProjectsOpenTerminal,
        TextKey::ProjectsNewSession,
        TextKey::ProjectsOverviewLabel,
        TextKey::ProjectsOverviewSessions,
        TextKey::ProjectsOverviewNoSessions,
        TextKey::ProjectsOverviewFolderMissing,
        TextKey::ProjectsOverviewChanges,
        TextKey::ProjectsOverviewNoChanges,
        TextKey::ProjectsOverviewLoading,
        TextKey::ProjectsOverviewSuggestion,
        TextKey::ProjectsOverviewLastActive,
        TextKey::ProjectsOverviewChangedFiles,
        TextKey::ProjectsOverviewAnswerWanted,
        TextKey::ProjectsOverviewSendSuggestion,
        TextKey::ProjectsOverviewReview,
        TextKey::ProjectsOverviewQueued,
        TextKey::ProjectsOverviewInBackground,
        TextKey::ProjectsOverviewToPull,
        TextKey::ProjectsOverviewToPush,
        TextKey::ProjectsOverviewInSync,
        TextKey::ProjectsOverviewStashes,
        TextKey::ProjectsOverviewNone,
        TextKey::ProjectsOverviewMoreResting,
        TextKey::GitLogTitle,
        TextKey::GitLogOpen,
        TextKey::GitLogToPull,
        TextKey::GitLogToPush,
        TextKey::GitLogFailed,
        TextKey::GitLogEmpty,
        TextKey::GitLogNone,
        TextKey::GitLogHistory,
        TextKey::GitLogNotPushed,
        TextKey::GitLogResizeTree,
        TextKey::GitLogResizeDetail,
        TextKey::GitLogCopyId,
        TextKey::GitLogCopyName,
        TextKey::GitLogTreeLabel,
        TextKey::GitLogTreeSearch,
        TextKey::GitLogTreeLocal,
        TextKey::GitLogTreeRemote,
        TextKey::GitLogTreeTags,
        TextKey::GitLogTreeNothing,
        TextKey::GitLogTreeCurrent,
        TextKey::GitLogTreeNoUpstream,
        TextKey::GitLogTreeAhead,
        TextKey::GitLogTreeBehind,
        TextKey::GitLogTreeMenu,
        TextKey::GitLogFilterLabel,
        TextKey::GitLogFilterSearch,
        TextKey::GitLogFilterBranch,
        TextKey::GitLogFilterAuthor,
        TextKey::GitLogFilterDate,
        TextKey::GitLogFilterPath,
        TextKey::GitLogFilterFind,
        TextKey::GitLogFilterMe,
        TextKey::GitLogFilterPathHint,
        TextKey::GitLogFilterRemove,
        TextKey::GitLogFilterReset,
        TextKey::GitLogDateDay,
        TextKey::GitLogDateWeek,
        TextKey::GitLogDateMonth,
        TextKey::GitLogDateFrom,
        TextKey::GitLogDateTo,
        TextKey::GitLogDateSince,
        TextKey::GitLogDateUntil,
        TextKey::GitLogDateRange,
        TextKey::GitLogDetailLabel,
        TextKey::GitLogDetailNothing,
        TextKey::GitLogDetailGone,
        TextKey::GitLogDetailSeveral,
        TextKey::GitLogDetailCommitter,
        TextKey::GitLogDetailParents,
        TextKey::GitLogDetailIn,
        TextKey::GitLogDetailInMore,
        TextKey::GitLogDetailFiles,
        TextKey::GitLogDetailNoFiles,
        TextKey::GitLogDetailRenamed,
        TextKey::GitLogResizeFiles,
        TextKey::GitLogDiffLabel,
        TextKey::GitLogDiffLines,
        TextKey::GitLogDiffSplit,
        TextKey::GitLogRemoteFetch,
        TextKey::GitLogRemoteFetching,
        TextKey::GitLogRemotePulling,
        TextKey::GitLogRemotePushing,
        TextKey::GitLogRemoteFetchedAt,
        TextKey::GitLogRemoteFetched,
        TextKey::GitLogRemoteUpToDate,
        TextKey::GitLogRemotePullBranch,
        TextKey::GitLogRemotePushBranch,
        TextKey::GitLogRemotePulled,
        TextKey::GitLogRemotePullCurrent,
        TextKey::GitLogRemotePullAtWork,
        TextKey::GitLogRemotePullYes,
        TextKey::GitLogRemoteCheckout,
        TextKey::GitLogRemoteCheckoutBranch,
        TextKey::GitLogRemoteCheckingOut,
        TextKey::GitLogRemoteCheckedOut,
        TextKey::GitLogRemoteCheckedOutNew,
        TextKey::GitLogRemoteCheckoutAtWork,
        TextKey::GitLogRemotePushYes,
        TextKey::GitLogRemotePushTo,
        TextKey::GitLogRemotePushFollows,
        TextKey::GitLogRemotePushCommits,
        TextKey::GitLogRemotePushNone,
        TextKey::GitLogRemotePushMore,
        TextKey::GitLogRemotePushed,
        TextKey::GitLogRemoteOpenLink,
        TextKey::GitLogRemoteDetails,
        TextKey::GitLogRemoteOutput,
        TextKey::GitLogProblemFetch,
        TextKey::GitLogProblemPull,
        TextKey::GitLogProblemPush,
        TextKey::GitLogProblemCheckout,
        TextKey::GitLogProblemBusy,
        TextKey::GitLogProblemBranchGone,
        TextKey::GitLogProblemNoUpstream,
        TextKey::GitLogProblemNoRemote,
        TextKey::GitLogProblemDiverged,
        TextKey::GitLogProblemInTheWay,
        TextKey::GitLogProblemInTheWayCheckout,
        TextKey::GitLogProblemOtherWorktree,
        TextKey::GitLogProblemChanged,
        TextKey::GitLogProblemBehind,
        TextKey::GitLogProblemRefused,
        TextKey::GitLogProblemAuthentication,
        TextKey::GitLogProblemUnreachable,
        TextKey::GitLogProblemTimedOut,
        TextKey::GitLogProblemCancelled,
        TextKey::GitLogRemotePull,
        TextKey::GitLogRemotePush,
        TextKey::GitLogReading,
        TextKey::SidebarFilterLabel,
        TextKey::SidebarFilterClear,
        TextKey::SidebarFilterNone,
        TextKey::SettingsTitle,
        TextKey::SettingsSearch,
        TextKey::SettingsNone,
        TextKey::SettingsRubrics,
        TextKey::SettingsTextSize,
        TextKey::SettingsTextSizeHint,
        TextKey::SettingsBashChangesHint,
        TextKey::SettingsGitDiff,
        TextKey::SettingsGitDiffHint,
        TextKey::SettingsLinksNeedBrowser,
        TextKey::SettingsRubricDisplay,
        TextKey::SettingsRubricLinks,
        TextKey::SettingsRubricMergeRequests,
        TextKey::GitLogTreeFavorite,
        TextKey::GitLogTreeNoFavorite,
        TextKey::LinksErrorFile,
        TextKey::WorkflowStarting,
        TextKey::WorkflowFinished,
        TextKey::WorkflowPhase,
        TextKey::WorkflowCalls,
        TextKey::WorkflowTokens,
        TextKey::ContextTitle,
        TextKey::ContextOpen,
        TextKey::ContextTokens,
        TextKey::ContextReload,
        TextKey::ContextLoading,
        TextKey::ContextShowSection,
        TextKey::ContextOpenFile,
        TextKey::ContextOnDemand,
        TextKey::ContextToolsDeferred,
        TextKey::ContextSystemPrompt,
        TextKey::ContextColumnTool,
        TextKey::ContextColumnServer,
        TextKey::ContextColumnType,
        TextKey::ContextColumnPath,
        TextKey::ContextColumnSkill,
        TextKey::ContextColumnSource,
        TextKey::ContextColumnTokens,
        TextKey::ContextNoConversation,
        TextKey::ContextFailed,
        TextKey::ContextUnknownSession,
        TextKey::ContextCategorySystemPrompt,
        TextKey::ContextCategorySystemTools,
        TextKey::ContextCategorySystemToolsDeferred,
        TextKey::ContextCategoryMcpTools,
        TextKey::ContextCategoryMcpToolsDeferred,
        TextKey::ContextCategoryMcpInstructions,
        TextKey::ContextCategoryCustomAgents,
        TextKey::ContextCategoryMemoryFiles,
        TextKey::ContextCategorySkills,
        TextKey::ContextCategoryMessages,
        TextKey::ContextCategoryFreeSpace,
        TextKey::ContextCategoryAutocompactBuffer,
        TextKey::WorkflowMore,
        TextKey::WorkflowExpand,
        TextKey::WorkflowCollapse,
        TextKey::WorkflowStop,
        TextKey::WorkflowAgents,
        TextKey::WorkflowStatusRunning,
        TextKey::WorkflowStatusCompleted,
        TextKey::WorkflowStatusFailed,
        TextKey::WorkflowStatusStopped,
        TextKey::WorkflowAgentWaiting,
        TextKey::WorkflowAgentDone,
        TextKey::WorkflowAgentFailed,
        TextKey::WorkflowAgentStopped,
        TextKey::WorkflowAgentOpen,
        TextKey::WorkflowAgentClose,
        TextKey::WorkflowStatsAgents,
        TextKey::WorkflowStatsPhase,
        TextKey::WorkflowStatsCalls,
        TextKey::WorkflowStatsTokens,
        TextKey::WorkflowStepsNone,
        TextKey::WorkflowStepsUnknown,
        TextKey::MrButton,
        TextKey::MrOpen,
        TextKey::MrWaiting,
        TextKey::MrTitle,
        TextKey::MrSearch,
        TextKey::MrFetching,
        TextKey::MrFetched,
        TextKey::MrReload,
        TextKey::MrOffline,
        TextKey::MrNone,
        TextKey::MrNoneFound,
        TextKey::MrSignedOut,
        TextKey::MrSignIn,
        TextKey::MrDraft,
        TextKey::MrFiles,
        TextKey::MrDiscussions,
        TextKey::MrGroupWaiting,
        TextKey::MrGroupOthers,
        TextKey::MrScopeLabel,
        TextKey::MrScopeReviewer,
        TextKey::MrScopeMine,
        TextKey::MrScopeAll,
        TextKey::MrFilterLabel,
        TextKey::MrFilterFailed,
        TextKey::MrFilterHideDrafts,
        TextKey::MrFilterAuthor,
        TextKey::MrFilterTag,
        TextKey::MrFilterNothing,
        TextKey::MrReviewToReview,
        TextKey::MrReviewApproved,
        TextKey::MrReviewAuthor,
        TextKey::MrReviewNewCommits,
        TextKey::MrPipelinePending,
        TextKey::MrPipelineRunning,
        TextKey::MrPipelineSuccess,
        TextKey::MrPipelineFailed,
        TextKey::MrPipelineCanceled,
        TextKey::MrPipelineSkipped,
        TextKey::MrPipelineManual,
        TextKey::MrJira,
        TextKey::MrJiraHint,
        TextKey::DiffFolded,
        TextKey::MrTabLabel,
        TextKey::MrTabOverview,
        TextKey::MrTabChanges,
        TextKey::MrTabCommits,
        TextKey::MrFetchingOne,
        TextKey::MrFactAuthor,
        TextKey::MrFactBranches,
        TextKey::MrFactPipeline,
        TextKey::MrFactTicket,
        TextKey::MrFactSize,
        TextKey::MrFactReviewers,
        TextKey::MrFactLabels,
        TextKey::MrPipelineTook,
        TextKey::MrNoDescription,
        TextKey::MrReviewerApproved,
        TextKey::MrNoReviewers,
        TextKey::MrOpenInBrowser,
        TextKey::MrNotHere,
        TextKey::MrChangesFiles,
        TextKey::MrChangesGenerated,
        TextKey::MrChangesNone,
        TextKey::MrChangeAdded,
        TextKey::MrChangeRemoved,
        TextKey::MrChangeRenamed,
        TextKey::MrChangeBinary,
        TextKey::MrDiffLabel,
        TextKey::MrDiffSplit,
        TextKey::MrDiffUnified,
        TextKey::MrDiffBlanks,
        TextKey::MrDiffFold,
        TextKey::MrDiffKeys,
        TextKey::MrDiffLoading,
        TextKey::MrDiffEmpty,
        TextKey::MrDiffMissing,
        TextKey::MrDiffPick,
        TextKey::MrCommitsNone,
        TextKey::MrSeen,
        TextKey::MrSeenFile,
        TextKey::MrSeenProgress,
        TextKey::MrNewSinceReview,
        TextKey::MrDiffCompare,
        TextKey::MrDiffAll,
        TextKey::MrDiffSince,
        TextKey::MrDiffNoneSince,
        TextKey::MrCommitShowing,
        TextKey::MrCommitAll,
        TextKey::MrCommitsNew,
        TextKey::MrOverviewFiles,
        TextKey::MrCardLabel,
        TextKey::MrCardOpen,
        TextKey::MrReviewNewReplies,
        TextKey::MrNewsOne,
        TextKey::MrNewsSeveral,
        TextKey::MrNewsNewCommits,
        TextKey::MrNewsNewReplies,
        TextKey::MrNewsPipelineFailed,
        TextKey::MrNewsShow,
        TextKey::DiffCommentLine,
        TextKey::MrCommentField,
        TextKey::MrCommentReplyField,
        TextKey::MrCommentPlaceholder,
        TextKey::MrCommentReplyPlaceholder,
        TextKey::MrCommentSuggestion,
        TextKey::MrCommentMarkdown,
        TextKey::MrCommentCancel,
        TextKey::MrCommentSendNow,
        TextKey::MrCommentToDraft,
        TextKey::MrCommentReply,
        TextKey::MrCommentWrite,
        TextKey::MrDiscussionLabel,
        TextKey::MrDiscussionResolved,
        TextKey::MrDiscussionAnswers,
        TextKey::MrDiscussionOutdated,
        TextKey::MrDiscussionResolve,
        TextKey::MrDiscussionReopen,
        TextKey::MrDiscussionFold,
        TextKey::MrTalkTitle,
        TextKey::MrUnsentLabel,
        TextKey::MrUnsentPill,
        TextKey::MrUnsentGone,
        TextKey::MrUnsentEdit,
        TextKey::MrUnsentDelete,
        TextKey::MrUnsentMove,
        TextKey::MrUnsentGeneral,
        TextKey::MrUnsentMoving,
        TextKey::MrUnsentCount,
        TextKey::MrUnsentSend,
        TextKey::MrUnsentCountOne,
        TextKey::MrDiscussionOpenOne,
        TextKey::MrApproveOpen,
        TextKey::MrUnapprove,
        TextKey::MrApproveDialogTitle,
        TextKey::MrApproveDialogComment,
        TextKey::MrApproveDialogPlaceholder,
        TextKey::MrApproveDialogResolve,
        TextKey::MrApproveDialogDraft,
        TextKey::MrApproveDialogConfirm,
        TextKey::MrApproveFailedDraft,
        TextKey::MrApproveFailedComment,
        TextKey::MrApproveFailedResolve,
        TextKey::MrApproveFailedApprove,
        TextKey::MrReviewersEdit,
        TextKey::MrReviewersAddMe,
        TextKey::MrReviewersTitle,
        TextKey::MrReviewersSearch,
        TextKey::MrReviewersCurrent,
        TextKey::MrReviewersFound,
        TextKey::MrReviewersAdd,
        TextKey::MrReviewersRemove,
        TextKey::MrReviewersNoneFound,
        TextKey::MrReviewersDone,
        TextKey::MrReviewersYou,
        TextKey::EmojiPick,
        TextKey::EmojiSearch,
        TextKey::EmojiList,
        TextKey::EmojiNone,
        TextKey::SessionsNewModelPick,
        TextKey::SessionsNewNameField,
        TextKey::SessionsNewNamePlaceholder,
        TextKey::SessionsNewModelUsedUp,
        TextKey::MrLinkOpen,
        TextKey::SessionsClearedTitle,
        TextKey::SessionsClearedKeep,
        TextKey::SessionsClearedSkip,
        TextKey::SettingsRubricCode,
        TextKey::SettingsRubricPlugins,
        TextKey::SettingsRubricHooks,
        TextKey::SettingsRubricSessions,
        TextKey::SettingsDefaultModel,
        TextKey::SettingsDefaultModelHint,
        TextKey::HooksHint,
        TextKey::HooksReading,
        TextKey::HooksNone,
        TextKey::HooksNotFound,
        TextKey::HooksVersionUnknown,
        TextKey::HooksCurrent,
        TextKey::HooksAvailable,
        TextKey::HooksSourceCrate,
        TextKey::HooksSourceNpm,
        TextKey::HooksSourceSystem,
        TextKey::HooksRepository,
        TextKey::HooksRepositoryPlaceholder,
        TextKey::HooksErrorNotARepository,
        TextKey::HooksErrorStorage,
        TextKey::HooksSummaryUpdate,
        TextKey::HooksSummaryUpdates,
        TextKey::HooksRelease,
        TextKey::HooksTools,
        TextKey::HooksScript,
        TextKey::HooksNameSource,
        TextKey::HooksChangeSource,
        TextKey::CodePhpTitle,
        TextKey::CodePhpHint,
        TextKey::CodeLoading,
        TextKey::CodeChecking,
        TextKey::CodeInstalled,
        TextKey::CodeRemoveLabel,
        TextKey::CodeFailedDamaged,
        TextKey::CodeFailedNoLoader,
        TextKey::CodeFailedBusy,
        TextKey::CodeJumpChoose,
        TextKey::CodeJumpPlaces,
        TextKey::CodeJumpBack,
        TextKey::CodeJumpForward,
        TextKey::CodeNotRunning,
        TextKey::CodeReady,
        TextKey::CodeOff,
        TextKey::CodeNone,
        TextKey::CodeSize,
        TextKey::CodeSizeWithProgram,
        TextKey::CodeSetup,
        TextKey::CodeFinish,
        TextKey::CodeRetry,
        TextKey::CodeRestart,
        TextKey::CodeMenu,
        TextKey::CodeStep,
        TextKey::CodeGoesOn,
        TextKey::CodeSetupFailed,
        TextKey::CodeShowMessage,
        TextKey::CodeNotRunningHint,
        TextKey::CodeMissingSize,
        TextKey::CodeRustTitle,
        TextKey::CodeRustHint,
        TextKey::CodeMissingProgram,
        TextKey::CodeMissingLoading,
        TextKey::CodeMissingInstalling,
        TextKey::FileSearchLabel,
        TextKey::FileSearchField,
        TextKey::ConsoleCodeCode,
        TextKey::ConsoleCodeDiagram,
        TextKey::ConsoleCodeDrawing,
        TextKey::ConsoleCodeDiagramFailed,
        TextKey::DiagramOpen,
        TextKey::DiagramZoom,
        TextKey::DiagramSmaller,
        TextKey::DiagramLarger,
        TextKey::DiagramFit,
        TextKey::DiagramKeyWheel,
        TextKey::DiagramKeyZoom,
        TextKey::DiagramKeyDrag,
        TextKey::DiagramKeyMove,
        TextKey::DiagramCopy,
        TextKey::DiagramCopied,
        TextKey::DiagramCopyFailed,
        TextKey::DiagramCopySource,
        TextKey::DiagramSourceCopied,
        TextKey::DiagramSave,
        TextKey::DiagramSaveFailed,
        TextKey::DiagramActual,
        TextKey::DiagramWhole,
        TextKey::DiagramKindFlowchart,
        TextKey::DiagramKindSequence,
        TextKey::DiagramKindClass,
        TextKey::DiagramKindState,
        TextKey::DiagramKindEr,
        TextKey::DiagramKindGantt,
        TextKey::DiagramKindPie,
        TextKey::DiagramKindMindmap,
        TextKey::DiagramKindTimeline,
        TextKey::DiagramKindGit,
        TextKey::DiagramKindJourney,
        TextKey::DiagramSavePicture,
        TextKey::DiagramSavePictureFailed,
        TextKey::DiagramFileName,
        TextKey::DrawingTitle,
        TextKey::DrawingFailed,
        TextKey::DrawingNotSvg,
        TextKey::DrawingNoSize,
        TextKey::DrawingOpen,
        TextKey::DrawingPaper,
        TextKey::DrawingFileName,
        TextKey::SoundPosition,
        TextKey::SoundTime,
        TextKey::SoundPlay,
        TextKey::SoundPause,
        TextKey::SoundVolume,
        TextKey::SoundMute,
        TextKey::SoundUnmute,
        TextKey::SoundMissing,
        TextKey::SoundTooLarge,
        TextKey::SoundBroken,
    ];

    /// The key's name in the catalog files (table names and the entry, joined by dots) and
    /// for the UI.
    // One line per text: the table is long, not complicated.
    #[allow(clippy::too_many_lines)]
    pub const fn id(self) -> &'static str {
        match self {
            TextKey::AppName => "app.name",
            TextKey::AppDevelopment => "app.development",
            TextKey::AppVersion => "app.version",
            TextKey::ProjectsTitle => "projects.title",
            TextKey::ProjectsAdd => "projects.add",
            TextKey::ProjectsRemove => "projects.remove",
            TextKey::ProjectsFolderMissing => "projects.folder_missing",
            TextKey::ProjectsEmptyTitle => "projects.empty.title",
            TextKey::ProjectsEmptyHint => "projects.empty.hint",
            TextKey::ProjectsErrorNotAFolder => "projects.error.not_a_folder",
            TextKey::ProjectsErrorStorage => "projects.error.storage",
            TextKey::ToastDismiss => "toast.dismiss",
            TextKey::SessionsNewOpen => "sessions.new.open",
            TextKey::SessionsNewTitle => "sessions.new.title",
            TextKey::SessionsNewLoading => "sessions.new.loading",
            TextKey::SessionsNewRunningOutside => "sessions.new.running_outside",
            TextKey::SessionsNewFreshTitle => "sessions.new.fresh.title",
            TextKey::SessionsNewFreshHint => "sessions.new.fresh.hint",
            TextKey::SessionsNewResumeTitle => "sessions.new.resume.title",
            TextKey::SessionsNewResumeEmpty => "sessions.new.resume.empty",
            TextKey::ProjectsErrorHasSessions => "projects.error.has_sessions",
            TextKey::SessionsUntitled => "sessions.untitled",
            TextKey::SessionsStateResting => "sessions.state.resting",
            TextKey::SessionsStateWorking => "sessions.state.working",
            TextKey::SessionsStateYourTurn => "sessions.state.your_turn",
            TextKey::ConsoleComposerPlaceholder => "console.composer.placeholder",
            TextKey::ConsoleComposerSend => "console.composer.send",
            TextKey::ConsoleQueued => "console.queued",
            TextKey::ConsoleWithdrawQueued => "console.withdraw_queued",
            TextKey::ConsoleToEnd => "console.to_end",
            TextKey::ConsoleMoveQueued => "console.move_queued",
            TextKey::ConsoleEditQueued => "console.edit_queued",
            TextKey::ConsoleEditQueuedField => "console.edit_queued_field",
            TextKey::ConsoleEditQueuedHint => "console.edit_queued_hint",
            TextKey::ConsoleSaveQueued => "console.save_queued",
            TextKey::ConsoleChangesShow => "console.changes.show",
            TextKey::ConsoleChangesCreated => "console.changes.created",
            TextKey::ConsoleChangesEdited => "console.changes.edited",
            TextKey::ConsoleChangesDeleted => "console.changes.deleted",
            TextKey::ConsoleChangesNoDiff => "console.changes.no_diff",
            TextKey::ConsoleChangesAllLines => "console.changes.all_lines",
            TextKey::ConsoleChangesFewerLines => "console.changes.fewer_lines",
            TextKey::ConsoleChangesMoreFiles => "console.changes.more_files",
            TextKey::ConsoleChangesNotNamed => "console.changes.not_named",
            TextKey::ConsoleWorktreeTitle => "console.worktree.title",
            TextKey::ConsoleWorktreeFrom => "console.worktree.from",
            TextKey::ConsoleWorktreeRead => "console.worktree.read",
            TextKey::ConsoleWorktreeGone => "console.worktree.gone",
            TextKey::ConsoleWorktreeGoneRead => "console.worktree.gone_read",
            TextKey::ConsoleWorktreeNoChanges => "console.worktree.no_changes",
            TextKey::ConsolePictureOpen => "console.picture.open",
            TextKey::ConsolePictureBefore => "console.picture.before",
            TextKey::ConsolePictureAfter => "console.picture.after",
            TextKey::ConsolePictureMissing => "console.picture.missing",
            TextKey::ConsolePictureNotShown => "console.picture.not_shown",
            TextKey::ConsolePictureInfo => "console.picture.info",
            TextKey::ConsoleToolRunning => "console.tool.running",
            TextKey::ConsoleToolFailed => "console.tool.failed",
            TextKey::ConsoleToolBrowse => "console.tool.browse",
            TextKey::ConsoleToolCalled => "console.tool.called",
            TextKey::ConsoleToolResult => "console.tool.result",
            TextKey::ConsoleToolSucceeded => "console.tool.succeeded",
            TextKey::ConsoleToolOutcomeFailed => "console.tool.outcome_failed",
            TextKey::ConsoleToolOutcomeRunning => "console.tool.outcome_running",
            TextKey::ConsoleToolOutputLines => "console.tool.output_lines",
            TextKey::ConsoleToolExitCode => "console.tool.exit_code",
            TextKey::ConsoleToolTook => "console.tool.took",
            TextKey::ConsoleNoticeTurnFailed => "console.notice.turn_failed",
            TextKey::ConsoleNoticeLoginNeeded => "console.notice.login_needed",
            TextKey::ConsoleNoticeLoginReason => "console.notice.login_reason",
            TextKey::ConsoleNoticeProcessEnded => "console.notice.process_ended",
            TextKey::ConsoleNoticeStartFailed => "console.notice.start_failed",
            TextKey::SessionsStateNeedsYou => "sessions.state.needs_you",
            TextKey::ConsolePermissionTitle => "console.permission.title",
            TextKey::ConsolePermissionAllow => "console.permission.allow",
            TextKey::ConsolePermissionDeny => "console.permission.deny",
            TextKey::ConsolePermissionAllowed => "console.permission.allowed",
            TextKey::ConsolePermissionDenied => "console.permission.denied",
            TextKey::ConsoleQuestionSubmit => "console.question.submit",
            TextKey::ConsoleQuestionOther => "console.question.other",
            TextKey::ConsoleQuestionRecommended => "console.question.recommended",
            TextKey::ConsoleQuestionNext => "console.question.next",
            TextKey::ConsoleQuestionRead => "console.question.read",
            TextKey::ConsoleQuestionWaiting => "console.question.waiting",
            TextKey::ConsoleQuestionBack => "console.question.back",
            TextKey::ConsoleQuestionHintOne => "console.question.hint_one",
            TextKey::ConsoleQuestionHintSeveral => "console.question.hint_several",
            TextKey::ConsoleQuestionOwn => "console.question.own",
            TextKey::ConsoleQuestionAnswer => "console.question.answer",
            TextKey::ConsoleQuestionAnswers => "console.question.answers",
            TextKey::ConsoleRequestDropped => "console.request.dropped",
            TextKey::ConsoleRequestError => "console.request.error",
            TextKey::SessionsCloseLabel => "sessions.close.label",
            TextKey::SessionsCloseConfirm => "sessions.close.confirm",
            TextKey::SessionsCloseYes => "sessions.close.yes",
            TextKey::AppQuitConfirm => "app.quit.confirm",
            TextKey::AppQuitYes => "app.quit.yes",
            TextKey::DialogCancel => "dialog.cancel",
            TextKey::DialogSure => "dialog.sure",
            TextKey::ConsoleEmptyTitle => "console.empty.title",
            TextKey::ProjectsMenu => "projects.menu",
            TextKey::ConsoleCodeCopy => "console.code.copy",
            TextKey::ConsoleAnswerCopy => "console.answer.copy",
            TextKey::ConsoleUserCopy => "console.user.copy",
            TextKey::ConsoleCodeCopied => "console.code.copied",
            TextKey::ConsoleLoading => "console.loading",
            TextKey::ConsoleFreshTitle => "console.fresh.title",
            TextKey::ConsoleFreshFlight => "console.fresh.flight",
            TextKey::ConsoleFreshNumber => "console.fresh.number",
            TextKey::ConsoleFreshDestination => "console.fresh.destination",
            TextKey::ConsoleFreshStatus => "console.fresh.status",
            TextKey::ConsoleFreshBoarding => "console.fresh.boarding",
            TextKey::ConsoleFreshDeparted => "console.fresh.departed",
            TextKey::ConsoleFreshGoals => "console.fresh.goals",
            TextKey::ConsoleFreshFacts => "console.fresh.facts",
            TextKey::StartProjects => "start.projects",
            TextKey::StartSessions => "start.sessions",
            TextKey::StartLimits => "start.limits",
            TextKey::StartConflicts => "start.conflicts",
            TextKey::StartFavorites => "start.favorites",
            TextKey::StartLoading => "start.loading",
            TextKey::StartReady => "start.ready",
            TextKey::StartCleared => "start.cleared",
            TextKey::StartPageLast => "start_page.last",
            TextKey::StartPageProject => "start_page.project",
            TextKey::StartPageNews => "start_page.news",
            TextKey::StartPageNoSessions => "start_page.no_sessions",
            TextKey::StartPageYou => "start_page.you",
            TextKey::StartPageStatusNeedsYou => "start_page.status.needs_you",
            TextKey::StartPageStatusYourTurn => "start_page.status.your_turn",
            TextKey::StartPageStatusWorking => "start_page.status.working",
            TextKey::StartPageStatusBackground => "start_page.status.background",
            TextKey::StartPageStatusInTerminal => "start_page.status.in_terminal",
            TextKey::StartPageStatusSuggestion => "start_page.status.suggestion",
            TextKey::StartPageStatusContext => "start_page.status.context",
            TextKey::StartPageStatusResting => "start_page.status.resting",
            TextKey::ConsoleFreshPass => "console.fresh.pass",
            TextKey::ConsoleFreshFrom => "console.fresh.from",
            TextKey::ConsoleFreshTo => "console.fresh.to",
            TextKey::StartPageShow => "start_page.show",
            TextKey::StartPageClaudeAvailable => "start_page.claude.available",
            TextKey::StartPageClaudeUpdate => "start_page.claude.update",
            TextKey::StartPageClaudeRunning => "start_page.claude.running",
            TextKey::StartPageClaudeDone => "start_page.claude.done",
            TextKey::StartPageClaudeRestart => "start_page.claude.restart",
            TextKey::StartPageClaudeFailed => "start_page.claude.failed",
            TextKey::StartPageClaudeNoReason => "start_page.claude.no_reason",
            TextKey::StartPageClaudeRetry => "start_page.claude.retry",
            TextKey::ConsoleCodeMoreLines => "console.code.more_lines",
            TextKey::ConsoleCodeShowAll => "console.code.show_all",
            TextKey::ConsoleCodeFewerLines => "console.code.fewer_lines",
            TextKey::ConsoleToolOpen => "console.tool.open",
            TextKey::ConsoleToolBack => "console.tool.back",
            TextKey::ConsoleToolPrevious => "console.tool.previous",
            TextKey::ConsoleToolNext => "console.tool.next",
            TextKey::ConsoleToolPosition => "console.tool.position",
            TextKey::ConsoleToolOutput => "console.tool.output",
            TextKey::ConsoleToolNoOutput => "console.tool.no_output",
            TextKey::ConsoleToolOutputShortened => "console.tool.output_shortened",
            TextKey::ConsoleToolUnknown => "console.tool.unknown",
            TextKey::UsageTitle => "usage.title",
            TextKey::UsageFiveHour => "usage.five_hour",
            TextKey::UsageSevenDay => "usage.seven_day",
            TextKey::UsageResets => "usage.resets",
            TextKey::UsageSpoken => "usage.spoken",
            TextKey::UsageEmpty => "usage.empty",
            TextKey::UsageRefresh => "usage.refresh",
            TextKey::UsageErrorUnknownAccount => "usage.error.unknown_account",
            TextKey::UsageErrorNotAsked => "usage.error.not_asked",
            TextKey::UsageErrorNotUnderstood => "usage.error.not_understood",
            TextKey::StashesOpen => "stashes.open",
            TextKey::StashesTitle => "stashes.title",
            TextKey::StashesEmpty => "stashes.empty",
            TextKey::StashesBranch => "stashes.branch",
            TextKey::StashesShortened => "stashes.shortened",
            TextKey::StashesUnknown => "stashes.unknown",
            TextKey::DialogClose => "dialog.close",
            TextKey::DialogWhole => "dialog.whole",
            TextKey::DialogResize => "dialog.resize",
            TextKey::DialogSplit => "dialog.split",
            TextKey::ConsoleHistoryOpen => "console.history.open",
            TextKey::ConsoleHistoryTitle => "console.history.title",
            TextKey::ConsoleHistorySearch => "console.history.search",
            TextKey::ConsoleHistoryEmpty => "console.history.empty",
            TextKey::TimelineOpen => "timeline.open",
            TextKey::TimelineTitleSession => "timeline.title.session",
            TextKey::TimelineTitleProject => "timeline.title.project",
            TextKey::TimelineEmpty => "timeline.empty",
            TextKey::TimelineKindFileCreated => "timeline.kind.file_created",
            TextKey::TimelineKindFileChanged => "timeline.kind.file_changed",
            TextKey::TimelineKindFileDeleted => "timeline.kind.file_deleted",
            TextKey::TimelineKindBranchCreated => "timeline.kind.branch_created",
            TextKey::TimelineKindBranchUpdated => "timeline.kind.branch_updated",
            TextKey::TimelineKindBranchDeleted => "timeline.kind.branch_deleted",
            TextKey::TimelineKindCommit => "timeline.kind.commit",
            TextKey::TimelineKindPush => "timeline.kind.push",
            TextKey::TimelineKindStashCreated => "timeline.kind.stash_created",
            TextKey::TimelineKindStashUpdated => "timeline.kind.stash_updated",
            TextKey::TimelineKindStashDeleted => "timeline.kind.stash_deleted",
            TextKey::TimelineKindQuestion => "timeline.kind.question",
            TextKey::EditorText => "editor.text",
            TextKey::EditorPlace => "editor.place",
            TextKey::EditorSelected => "editor.selected",
            TextKey::EditorSearch => "editor.search",
            TextKey::EditorTakeBack => "editor.take_back",
            TextKey::EditorDecided => "editor.decided",
            TextKey::EditorError => "editor.error",
            TextKey::EditorStatusSaved => "editor.status.saved",
            TextKey::EditorStatusUnsaved => "editor.status.unsaved",
            TextKey::EditorStatusClaude => "editor.status.claude",
            TextKey::EditorStatusConflict => "editor.status.conflict",
            TextKey::EditorStatusFailed => "editor.status.failed",
            TextKey::EditorStatusLocked => "editor.status.locked",
            TextKey::EditorStatusGone => "editor.status.gone",
            TextKey::EditorLockedOutside => "editor.locked.outside",
            TextKey::EditorLockedTooLarge => "editor.locked.too_large",
            TextKey::EditorLockedLineEnds => "editor.locked.line_ends",
            TextKey::EditorChangeCount => "editor.change.count",
            TextKey::EditorChangePrevious => "editor.change.previous",
            TextKey::EditorChangeNext => "editor.change.next",
            TextKey::EditorConflictTitle => "editor.conflict.title",
            TextKey::EditorConflictDeleted => "editor.conflict.deleted",
            TextKey::EditorConflictHint => "editor.conflict.hint",
            TextKey::EditorConflictMine => "editor.conflict.mine",
            TextKey::EditorConflictTheirs => "editor.conflict.theirs",
            TextKey::EditorConflictTogether => "editor.conflict.together",
            TextKey::EditorConflictDelete => "editor.conflict.delete",
            TextKey::EditorConflictChoose => "editor.conflict.choose",
            TextKey::EditorConflictSpot => "editor.conflict.spot",
            TextKey::EditorConflictMyLines => "editor.conflict.my_lines",
            TextKey::EditorConflictTheirLines => "editor.conflict.their_lines",
            TextKey::EditorConflictNoLines => "editor.conflict.no_lines",
            TextKey::EditorConflictApply => "editor.conflict.apply",
            TextKey::EditorConflictBack => "editor.conflict.back",
            TextKey::EditorServerOff => "editor.server.off",
            TextKey::EditorServerIncomplete => "editor.server.incomplete",
            TextKey::EditorServerReading => "editor.server.reading",
            TextKey::EditorServerUnknown => "editor.server.unknown",
            TextKey::EditorServerSettings => "editor.server.settings",
            TextKey::EditorProblemsErrors => "editor.problems.errors",
            TextKey::EditorProblemsWarnings => "editor.problems.warnings",
            TextKey::EditorProblemsNext => "editor.problems.next",
            TextKey::EditorToClaudeAction => "editor.to_claude.action",
            TextKey::EditorToClaudeLabel => "editor.to_claude.label",
            TextKey::EditorToClaudeDone => "editor.to_claude.done",
            TextKey::EditorRenameTitle => "editor.rename.title",
            TextKey::EditorRenameField => "editor.rename.field",
            TextKey::EditorRenameRun => "editor.rename.run",
            TextKey::EditorRenameSearching => "editor.rename.searching",
            TextKey::EditorRenameCount => "editor.rename.count",
            TextKey::EditorRenameFile => "editor.rename.file",
            TextKey::EditorRenameFolder => "editor.rename.folder",
            TextKey::EditorRenameNone => "editor.rename.none",
            TextKey::EditorRenameNoAnswer => "editor.rename.no_answer",
            TextKey::EditorRenameFailed => "editor.rename.failed",
            TextKey::EditorRenameForeign => "editor.rename.foreign",
            TextKey::EditorRenameOutdated => "editor.rename.outdated",
            TextKey::EditorRenameUnsaved => "editor.rename.unsaved",
            TextKey::EditorRenameClaude => "editor.rename.claude",
            TextKey::EditorRenameNotWritten => "editor.rename.not_written",
            TextKey::EditorRenameLeft => "editor.rename.left",
            TextKey::EditorRenameDone => "editor.rename.done",
            TextKey::EditorRenameUndo => "editor.rename.undo",
            TextKey::EditorRenameUndone => "editor.rename.undone",
            TextKey::FileOpen => "file.open",
            TextKey::FileMissing => "file.missing",
            TextKey::FileNotText => "file.not_text",
            TextKey::FileImageInfo => "file.image.info",
            TextKey::FileImageFit => "file.image.fit",
            TextKey::FileImageActual => "file.image.actual",
            TextKey::FileImageStrip => "file.image.strip",
            TextKey::FileImageShow => "file.image.show",
            TextKey::FileShortened => "file.shortened",
            TextKey::WindowMinimize => "window.minimize",
            TextKey::WindowMaximize => "window.maximize",
            TextKey::WindowClose => "window.close",
            TextKey::SessionsRenameLabel => "sessions.rename.label",
            TextKey::SessionsRenameField => "sessions.rename.field",
            TextKey::LinksIntro => "links.intro",
            TextKey::LinksBrowser => "links.browser",
            TextKey::LinksSystem => "links.system",
            TextKey::LinksProfile => "links.profile",
            TextKey::LinksLastProfile => "links.last_profile",
            TextKey::LinksProfileGone => "links.profile_gone",
            TextKey::LinksDomains => "links.domains",
            TextKey::LinksDomainsHint => "links.domains_hint",
            TextKey::LinksDomain => "links.domain",
            TextKey::LinksDomainProfile => "links.domain_profile",
            TextKey::LinksNewProfile => "links.new_profile",
            TextKey::LinksAdd => "links.add",
            TextKey::LinksRemove => "links.remove",
            TextKey::LinksErrorNoDomain => "links.error.no_domain",
            TextKey::LinksErrorNotStored => "links.error.not_stored",
            TextKey::LinksErrorLoad => "links.error.load",
            TextKey::SessionsMenu => "sessions.menu",
            TextKey::SessionsRenameOpen => "sessions.rename.open",
            TextKey::SessionsPinOn => "sessions.pin.on",
            TextKey::SessionsPinOff => "sessions.pin.off",
            TextKey::SessionsPinMark => "sessions.pin.mark",
            TextKey::SessionsMuteOn => "sessions.mute.on",
            TextKey::SessionsMuteOff => "sessions.mute.off",
            TextKey::SessionsMuteMark => "sessions.mute.mark",
            TextKey::ConsoleDetailsLabel => "console.details.label",
            TextKey::ConsoleDetailsContext => "console.details.context",
            TextKey::ConsoleDetailsTokens => "console.details.tokens",
            TextKey::ConsoleDetailsCost => "console.details.cost",
            TextKey::ConsoleCommandsLabel => "console.commands.label",
            TextKey::ConsoleCommandsSkill => "console.commands.skill",
            TextKey::ConsoleCommandsTower => "console.commands.tower",
            TextKey::ConsoleCommandsClaudeAccount => "console.commands.claude_account",
            TextKey::ConsoleCommandsGame => "console.commands.game",
            TextKey::GameTitle => "game.title",
            TextKey::GameLoading => "game.loading",
            TextKey::GameNotLoaded => "game.not_loaded",
            TextKey::GameNotKept => "game.not_kept",
            TextKey::GameKeySail => "game.key_sail",
            TextKey::GameKeySalvage => "game.key_salvage",
            TextKey::GameKeySpace => "game.key_space",
            TextKey::GameKeyHut => "game.key_hut",
            TextKey::GameKeyHold => "game.key_hold",
            TextKey::ConsoleNoticeCompacted => "console.notice.compacted",
            TextKey::ConsoleNoticeCompactedSummary => "console.notice.compacted_summary",
            TextKey::SessionsStateInTerminal => "sessions.state.in_terminal",
            TextKey::SessionsStateBackground => "sessions.state.background",
            TextKey::TerminalOpen => "terminal.open",
            TextKey::TerminalOpenLabel => "terminal.open_label",
            TextKey::TerminalTitle => "terminal.title",
            TextKey::TerminalHint => "terminal.hint",
            TextKey::TerminalBack => "terminal.back",
            TextKey::TerminalErrorAtWork => "terminal.error.at_work",
            TextKey::TerminalErrorNotStarted => "terminal.error.not_started",
            TextKey::ConsoleDetailsModelMenu => "console.details.model_menu",
            TextKey::ConsoleDetailsEffort => "console.details.effort",
            TextKey::ConsoleDetailsEffortMenu => "console.details.effort_menu",
            TextKey::ConsoleDetailsCompact => "console.details.compact",
            TextKey::ConsoleDetailsCompactLabel => "console.details.compact_label",
            TextKey::ConsoleDetailsModelUnknown => "console.details.model_unknown",
            TextKey::ConsoleNoticeModeRefused => "console.notice.mode_refused",
            TextKey::ConsoleDetailsModeMenu => "console.details.mode_menu",
            TextKey::ConsoleDetailsModeUnknown => "console.details.mode_unknown",
            TextKey::ConsoleModeDefault => "console.mode.default",
            TextKey::ConsoleModeAcceptEdits => "console.mode.accept_edits",
            TextKey::ConsoleModePlan => "console.mode.plan",
            TextKey::ConsoleModeAuto => "console.mode.auto",
            TextKey::ConsoleModeDontAsk => "console.mode.dont_ask",
            TextKey::ConsoleModeBypassPermissions => "console.mode.bypass_permissions",
            TextKey::ConsoleToolSteps => "console.tool.steps",
            TextKey::ConsoleToolStepCount => "console.tool.step_count",
            TextKey::SidebarCollapse => "sidebar.collapse",
            TextKey::SidebarExpand => "sidebar.expand",
            TextKey::UsageRing => "usage.ring",
            TextKey::ConsoleNoticeTurnStopped => "console.notice.turn_stopped",
            TextKey::DictationStart => "dictation.start",
            TextKey::DictationOpening => "dictation.opening",
            TextKey::DictationNothingHint => "dictation.nothing_hint",
            TextKey::DictationHoldHint => "dictation.hold_hint",
            TextKey::DictationSendsNow => "dictation.sends_now",
            TextKey::DictationStopsSending => "dictation.stops_sending",
            TextKey::DictationLetGo => "dictation.let_go",
            TextKey::DictationLetGoSend => "dictation.let_go_send",
            TextKey::DictationDiscards => "dictation.discards",
            TextKey::DictationStops => "dictation.stops",
            TextKey::DictationListening => "dictation.listening",
            TextKey::DictationRecognizing => "dictation.recognizing",
            TextKey::DictationHold => "dictation.hold",
            TextKey::DictationNothing => "dictation.nothing",
            TextKey::DictationSetupLanguageTitle => "dictation.setup.language_title",
            TextKey::DictationSetupLanguageHint => "dictation.setup.language_hint",
            TextKey::DictationSetupLanguageDe => "dictation.setup.language.de",
            TextKey::DictationSetupLanguageEn => "dictation.setup.language.en",
            TextKey::DictationSendWord => "dictation.send_word",
            TextKey::DictationSending => "dictation.sending",
            TextKey::DictationErrorNoRecorder => "dictation.error.no_recorder",
            TextKey::DictationErrorRecorder => "dictation.error.recorder",
            TextKey::DictationErrorNoSignal => "dictation.error.no_signal",
            TextKey::DictationErrorNotInstalled => "dictation.error.not_installed",
            TextKey::DictationErrorModelMissing => "dictation.error.model_missing",
            TextKey::DictationErrorFailed => "dictation.error.failed",
            TextKey::DictationKeyControl => "dictation.key.control",
            TextKey::DictationKeyAlt => "dictation.key.alt",
            TextKey::DictationKeyShift => "dictation.key.shift",
            TextKey::DictationKeyMeta => "dictation.key.meta",
            TextKey::DictationKeySpace => "dictation.key.space",
            TextKey::FavoritesTitle => "favorites.title",
            TextKey::FavoritesKeep => "favorites.keep",
            TextKey::FavoritesKept => "favorites.kept",
            TextKey::FavoritesSearch => "favorites.search",
            TextKey::FavoritesCount => "favorites.count",
            TextKey::FavoritesThisSession => "favorites.this_session",
            TextKey::FavoritesEmpty => "favorites.empty",
            TextKey::FavoritesEmptySession => "favorites.empty_session",
            TextKey::FavoritesNoMatch => "favorites.no_match",
            TextKey::FavoritesShow => "favorites.show",
            TextKey::FavoritesRemove => "favorites.remove",
            TextKey::FavoritesConfirm => "favorites.confirm",
            TextKey::FavoritesErrorStorage => "favorites.error.storage",
            TextKey::FavoritesErrorProjectGone => "favorites.error.project_gone",
            TextKey::FavoritesErrorConversationGone => "favorites.error.conversation_gone",
            TextKey::FavoritesErrorRunningOutside => "favorites.error.running_outside",
            TextKey::DictationSetupSendTitle => "dictation.setup.send_title",
            TextKey::DictationSetupSendHint => "dictation.setup.send_hint",
            TextKey::DictationSetupKeyTitle => "dictation.setup.key_title",
            TextKey::DictationSetupKeyHint => "dictation.setup.key_hint",
            TextKey::DictationSetupKeyWaiting => "dictation.setup.key_waiting",
            TextKey::DictationSetupKeyPress => "dictation.setup.key_press",
            TextKey::DictationSetupKeyChange => "dictation.setup.key_change",
            TextKey::DictationSetupKeyReset => "dictation.setup.key_reset",
            TextKey::DictationSetupKeyRefusedPlain => "dictation.setup.key_refused.plain",
            TextKey::DictationSetupKeyRefusedTaken => "dictation.setup.key_refused.taken",
            TextKey::DictationSetupTitle => "dictation.setup.title",
            TextKey::DictationSetupIntro => "dictation.setup.intro",
            TextKey::DictationSetupInstall => "dictation.setup.install",
            TextKey::DictationSetupNotOffered => "dictation.setup.not_offered",
            TextKey::DictationSetupModel => "dictation.setup.model",
            TextKey::DictationSetupModelLoadLabel => "dictation.setup.model_load_label",
            TextKey::DictationSetupModelHintTurboQ5 => "dictation.setup.model_hint.turbo_q5",
            TextKey::DictationSetupModelHintTurboQ8 => "dictation.setup.model_hint.turbo_q8",
            TextKey::DictationSetupModelInstalled => "dictation.setup.model_installed",
            TextKey::DictationSetupModelRemoveLabel => "dictation.setup.model_remove_label",
            TextKey::DictationSetupModelLoad => "dictation.setup.model_load",
            TextKey::DictationSetupModelLoading => "dictation.setup.model_loading",
            TextKey::DictationSetupModelChecking => "dictation.setup.model_checking",
            TextKey::DictationSetupModelRemove => "dictation.setup.model_remove",
            TextKey::DictationSetupModelReady => "dictation.setup.model_ready",
            TextKey::DictationSetupDeviceTitle => "dictation.setup.device_title",
            TextKey::DictationSetupDeviceNpu => "dictation.setup.device.npu",
            TextKey::DictationSetupDeviceGraphics => "dictation.setup.device.graphics",
            TextKey::DictationSetupDeviceCpu => "dictation.setup.device.cpu",
            TextKey::DictationSetupDeviceUnknown => "dictation.setup.device.unknown",
            TextKey::DictationSetupNpuUnused => "dictation.setup.npu_unused",
            TextKey::DictationSetupReleaseTitle => "dictation.setup.release_title",
            TextKey::DictationSetupReleaseHint => "dictation.setup.release_hint",
            TextKey::DictationSetupReleaseNever => "dictation.setup.release.never",
            TextKey::DictationSetupReleaseOneMinute => "dictation.setup.release.one_minute",
            TextKey::DictationSetupReleaseTenMinutes => "dictation.setup.release.ten_minutes",
            TextKey::DictationSetupReleaseOneHour => "dictation.setup.release.one_hour",
            TextKey::DictationSetupErrorNoLoader => "dictation.setup.error.no_loader",
            TextKey::DictationSetupErrorDamaged => "dictation.setup.error.damaged",
            TextKey::DictationSetupErrorModel => "dictation.setup.error.model",
            TextKey::DictationSetupErrorRelease => "dictation.setup.error.release",
            TextKey::DictationSetupErrorSetup => "dictation.setup.error.setup",
            TextKey::ConsoleComposerStop => "console.composer.stop",
            TextKey::ConsoleComposerStopLabel => "console.composer.stop_label",
            TextKey::BackgroundTitle => "background.title",
            TextKey::BackgroundStop => "background.stop",
            TextKey::BackgroundShellsOne => "background.shells.one",
            TextKey::BackgroundShellsMany => "background.shells.many",
            TextKey::BackgroundAgentsOne => "background.agents.one",
            TextKey::BackgroundAgentsMany => "background.agents.many",
            TextKey::BackgroundWorkflowsOne => "background.workflows.one",
            TextKey::BackgroundWorkflowsMany => "background.workflows.many",
            TextKey::BackgroundOthersOne => "background.others.one",
            TextKey::BackgroundOthersMany => "background.others.many",
            TextKey::BackgroundGroupShells => "background.group.shells",
            TextKey::BackgroundGroupAgents => "background.group.agents",
            TextKey::BackgroundGroupWorkflows => "background.group.workflows",
            TextKey::BackgroundGroupOthers => "background.group.others",
            TextKey::BackgroundWorkflowDone => "background.workflow_done",
            TextKey::ConsoleToolStopTask => "console.tool.stop_task",
            TextKey::TimelineTitleAll => "timeline.title.all",
            TextKey::StashesOrigin => "stashes.origin",
            TextKey::TimelineSearch => "timeline.search",
            TextKey::TimelineNoMatch => "timeline.no_match",
            TextKey::TimelineCount => "timeline.count",
            TextKey::TimelineFilterLabel => "timeline.filter_label",
            TextKey::TimelineFilterAll => "timeline.filter.all",
            TextKey::TimelineFilterFiles => "timeline.filter.files",
            TextKey::TimelineFilterBranches => "timeline.filter.branches",
            TextKey::TimelineFilterCommits => "timeline.filter.commits",
            TextKey::TimelineFilterStashes => "timeline.filter.stashes",
            TextKey::TimelineFilterQuestions => "timeline.filter.questions",
            TextKey::TimelineFilterFailed => "timeline.filter.failed",
            TextKey::FilePreview => "file.preview",
            TextKey::FileSource => "file.source",
            TextKey::FileViewLabel => "file.view_label",
            TextKey::FileFrontMatter => "file.front_matter",
            TextKey::ConsoleActivityWorking => "console.activity.working",
            TextKey::ConsoleActivityBackground => "console.activity.background",
            TextKey::ConsoleActivityElapsed => "console.activity.elapsed",
            TextKey::ConsoleActivitySpoken => "console.activity.spoken",
            TextKey::ConsoleActivityTokens => "console.activity.tokens",
            TextKey::ViewsLabel => "views.label",
            TextKey::ViewsConversation => "views.conversation",
            TextKey::ViewsCommands => "views.commands",
            TextKey::ViewsCommandsEmpty => "views.commands_empty",
            TextKey::ViewsCommandsLoading => "views.commands_loading",
            TextKey::PdfOnePage => "pdf.one_page",
            TextKey::PdfPageCount => "pdf.page_count",
            TextKey::PdfOpenWith => "pdf.open_with",
            TextKey::PdfView => "pdf.view",
            TextKey::PdfSave => "pdf.save",
            TextKey::PdfZoom => "pdf.zoom",
            TextKey::PdfFitWidth => "pdf.fit_width",
            TextKey::PdfFitPage => "pdf.fit_page",
            TextKey::PdfSmaller => "pdf.smaller",
            TextKey::PdfLarger => "pdf.larger",
            TextKey::PdfPages => "pdf.pages",
            TextKey::PdfGoToPage => "pdf.go_to_page",
            TextKey::PdfPrevious => "pdf.previous",
            TextKey::PdfNext => "pdf.next",
            TextKey::PdfPlace => "pdf.place",
            TextKey::PdfFiles => "pdf.files",
            TextKey::PdfFileView => "pdf.file_view",
            TextKey::PdfFileSave => "pdf.file_save",
            TextKey::PdfFileOpen => "pdf.file_open",
            TextKey::PdfFileProgram => "pdf.file_program",
            TextKey::PdfMoreFiles => "pdf.more_files",
            TextKey::PdfSaveAll => "pdf.save_all",
            TextKey::PdfTaken => "pdf.taken",
            TextKey::PdfOverwrite => "pdf.overwrite",
            TextKey::PdfSkip => "pdf.skip",
            TextKey::PdfCancel => "pdf.cancel",
            TextKey::PdfSaved => "pdf.saved",
            TextKey::PdfFrom => "pdf.from",
            TextKey::PdfLoading => "pdf.loading",
            TextKey::PdfMissing => "pdf.missing",
            TextKey::PdfNotShown => "pdf.not_shown",
            TextKey::PdfReasonDamaged => "pdf.reason.damaged",
            TextKey::PdfReasonLocked => "pdf.reason.locked",
            TextKey::PdfReasonTooLarge => "pdf.reason.too_large",
            TextKey::PdfErrorNotThere => "pdf.error.not_there",
            TextKey::PdfErrorNotWritten => "pdf.error.not_written",
            TextKey::PdfErrorNotOpened => "pdf.error.not_opened",
            TextKey::ViewsNews => "views.news",
            TextKey::ViewsUncommitted => "views.uncommitted",
            TextKey::ViewsShowInFiles => "views.show_in_files",
            TextKey::ViewsShowCommand => "views.show_command",
            TextKey::ViewsResize => "views.resize",
            TextKey::FilesMenu => "files.menu",
            TextKey::FilesCopyPath => "files.copy_path",
            TextKey::FilesDiffCommitted => "files.diff.committed",
            TextKey::FilesEditsTitle => "files.edits.title",
            TextKey::FilesFilterLabel => "files.filter.label",
            TextKey::FilesFilterBranch => "files.filter.branch",
            TextKey::FilesFilterUncommitted => "files.filter.uncommitted",
            TextKey::FilesFilterChanged => "files.filter.changed",
            TextKey::FilesFilterRead => "files.filter.read",
            TextKey::FilesFilterProject => "files.filter.project",
            TextKey::FilesSearch => "files.search",
            TextKey::FilesSearchKey => "files.search_key",
            TextKey::FilesReload => "files.reload",
            TextKey::FilesShowContent => "files.show_content",
            TextKey::FilesShowDiff => "files.show_diff",
            TextKey::FilesContentOrDiff => "files.content_or_diff",
            TextKey::FilesPick => "files.pick",
            TextKey::FilesLinkedFolder => "files.linked_folder",
            TextKey::SearchProjectTitle => "search.project.title",
            TextKey::SearchProjectBy => "search.project.by",
            TextKey::SearchProjectByName => "search.project.by_name",
            TextKey::SearchProjectByText => "search.project.by_text",
            TextKey::SearchProjectNameField => "search.project.name_field",
            TextKey::SearchProjectTextField => "search.project.text_field",
            TextKey::SearchProjectHint => "search.project.hint",
            TextKey::SearchProjectTouched => "search.project.touched",
            TextKey::SearchProjectFiles => "search.project.files",
            TextKey::SearchProjectOneFile => "search.project.one_file",
            TextKey::SearchProjectHits => "search.project.hits",
            TextKey::SearchProjectHitsInOneFile => "search.project.hits_in_one_file",
            TextKey::SearchProjectOneHit => "search.project.one_hit",
            TextKey::SearchProjectMoreFiles => "search.project.more_files",
            TextKey::SearchProjectMoreHits => "search.project.more_hits",
            TextKey::SearchProjectWithoutIgnored => "search.project.without_ignored",
            TextKey::SearchProjectPreview => "search.project.preview",
            TextKey::SearchProjectBeside => "search.project.beside",
            TextKey::SearchProjectKeyChoose => "search.project.key_choose",
            TextKey::SearchProjectKeyOpen => "search.project.key_open",
            TextKey::SearchProjectKeyTabs => "search.project.key_tabs",
            TextKey::SearchProjectKeyClose => "search.project.key_close",
            TextKey::FilesPicture => "files.picture",
            TextKey::DiffLine => "diff.line",
            TextKey::DiffLines => "diff.lines",
            TextKey::DiffNewFile => "diff.new_file",
            TextKey::DiffGoneFile => "diff.gone_file",
            TextKey::AppMenu => "app.menu",
            TextKey::AppTextSizeDefault => "app.text_size.default",
            TextKey::AppTextSizeLarge => "app.text_size.large",
            TextKey::AppTextSizeLarger => "app.text_size.larger",
            TextKey::SidebarResize => "sidebar.resize",
            TextKey::FooterNeedsYou => "footer.needs_you",
            TextKey::FooterYourTurn => "footer.your_turn",
            TextKey::FooterWorking => "footer.working",
            TextKey::FooterMemory => "footer.memory",
            TextKey::FooterUpdateCurrent => "footer.update_current",
            TextKey::FooterUpdateAsk => "footer.update_ask",
            TextKey::FooterUpdateChecking => "footer.update_checking",
            TextKey::FooterUpdateUnknown => "footer.update_unknown",
            TextKey::FooterUpdateAvailable => "footer.update_available",
            TextKey::FooterUpdateTitle => "footer.update_title",
            TextKey::FooterUpdateOwn => "footer.update_own",
            TextKey::FooterUpdateNews => "footer.update_news",
            TextKey::FooterUpdateMore => "footer.update_more",
            TextKey::FooterUpdateInstallTitle => "footer.update_install_title",
            TextKey::FooterUpdateDownload => "footer.update_download",
            TextKey::FooterUpdateOpen => "footer.update_open",
            TextKey::FooterUpdateInstallDeb => "footer.update_install.deb",
            TextKey::FooterUpdateNoteFeat => "footer.update_note.feat",
            TextKey::FooterUpdateNoteFix => "footer.update_note.fix",
            TextKey::FooterUpdateNoteChore => "footer.update_note.chore",
            TextKey::FooterUpdateNoteOther => "footer.update_note.other",
            TextKey::PluginsTitle => "plugins.title",
            TextKey::PluginsChecking => "plugins.checking",
            TextKey::PluginsAvailable => "plugins.available",
            TextKey::PluginsAvailableUnnamed => "plugins.available_unnamed",
            TextKey::PluginsUnknown => "plugins.unknown",
            TextKey::PluginsSummaryCurrent => "plugins.summary_current",
            TextKey::PluginsSummaryUpdates => "plugins.summary_updates",
            TextKey::PluginsStale => "plugins.stale",
            TextKey::PluginsUpdateHint => "plugins.update_hint",
            TextKey::PluginsSummaryUpdate => "plugins.summary_update",
            TextKey::PluginsInstalled => "plugins.installed",
            TextKey::PluginsCopyCommand => "plugins.copy_command",
            TextKey::PluginsCopyAll => "plugins.copy_all",
            TextKey::AccountsTitle => "accounts.title",
            TextKey::AccountsHint => "accounts.hint",
            TextKey::AccountsRemove => "accounts.remove",
            TextKey::AccountsName => "accounts.name",
            TextKey::AccountsAdd => "accounts.add",
            TextKey::AccountsPick => "accounts.pick",
            TextKey::AccountsErrorBlankName => "accounts.error.blank_name",
            TextKey::AccountsErrorNameTaken => "accounts.error.name_taken",
            TextKey::AccountsErrorNotAFolder => "accounts.error.not_a_folder",
            TextKey::AccountsErrorFolderTaken => "accounts.error.folder_taken",
            TextKey::AccountsErrorInUse => "accounts.error.in_use",
            TextKey::AccountsErrorStorage => "accounts.error.storage",
            TextKey::ForgesHint => "forges.hint",
            TextKey::ForgesSearching => "forges.searching",
            TextKey::ForgesNone => "forges.none",
            TextKey::ForgesSignedIn => "forges.signed_in",
            TextKey::ForgesSignedOut => "forges.signed_out",
            TextKey::ForgesNotKept => "forges.not_kept",
            TextKey::ForgesSignIn => "forges.sign_in",
            TextKey::ForgesSignInAgain => "forges.sign_in_again",
            TextKey::ForgesSignOut => "forges.sign_out",
            TextKey::ForgesNeedsToken => "forges.needs_token",
            TextKey::ForgesOpenPage => "forges.open_page",
            TextKey::ForgesToken => "forges.token",
            TextKey::ForgesDetails => "forges.details",
            TextKey::ForgesKindGitlab => "forges.kind.gitlab",
            TextKey::ForgesKindGithub => "forges.kind.github",
            TextKey::ForgesWaySsh => "forges.way.ssh",
            TextKey::ForgesWayGh => "forges.way.gh",
            TextKey::ForgesWayManual => "forges.way.manual",
            TextKey::ForgesErrorOffline => "forges.error.offline",
            TextKey::ForgesErrorRejected => "forges.error.rejected",
            TextKey::ForgesErrorServer => "forges.error.server",
            TextKey::ForgesErrorUnknown => "forges.error.unknown",
            TextKey::ForgesErrorStorage => "forges.error.storage",
            TextKey::SearchSessionOpen => "search.session.open",
            TextKey::SearchSessionField => "search.session.field",
            TextKey::SearchSessionCount => "search.session.count",
            TextKey::SearchSessionNone => "search.session.none",
            TextKey::SearchSessionPrevious => "search.session.previous",
            TextKey::SearchSessionNext => "search.session.next",
            TextKey::SearchSessionLensLabel => "search.session.lens_label",
            TextKey::SearchSessionLensAll => "search.session.lens.all",
            TextKey::SearchSessionLensPrompts => "search.session.lens.prompts",
            TextKey::SearchSessionLensQuestions => "search.session.lens.questions",
            TextKey::SearchAllTitle => "search.all.title",
            TextKey::SearchAllField => "search.all.field",
            TextKey::SearchAllHint => "search.all.hint",
            TextKey::SearchAllSearching => "search.all.searching",
            TextKey::SearchAllNoMatch => "search.all.no_match",
            TextKey::SearchAllError => "search.all.error",
            TextKey::SearchAllCount => "search.all.count",
            TextKey::SearchAllMore => "search.all.more",
            TextKey::SearchAllHidden => "search.all.hidden",
            TextKey::SearchAllTools => "search.all.tools",
            TextKey::SearchAllWhoYou => "search.all.who.you",
            TextKey::SearchAllWhoClaude => "search.all.who.claude",
            TextKey::SearchAllWhoTool => "search.all.who.tool",
            TextKey::SearchAllWhoTitle => "search.all.who.title",
            TextKey::FilesOpen => "files.open",
            TextKey::FilesTitle => "files.title",
            TextKey::FilesEmpty => "files.empty",
            TextKey::FilesConflict => "files.conflict",
            TextKey::FilesView => "files.view",
            TextKey::FilesEdit => "files.edit",
            TextKey::FilesActionRead => "files.action.read",
            TextKey::FilesActionCreated => "files.action.created",
            TextKey::FilesActionChanged => "files.action.changed",
            TextKey::FilesActionDeleted => "files.action.deleted",
            TextKey::FilesActionOther => "files.action.other",
            TextKey::FilesOtherHint => "files.other_hint",
            TextKey::FilesFilterNone => "files.filter.none",
            TextKey::SourcesOpen => "sources.open",
            TextKey::SourcesEmpty => "sources.empty",
            TextKey::SourcesKeeps => "sources.keeps",
            TextKey::SourcesCount => "sources.count",
            TextKey::SourcesSearch => "sources.search",
            TextKey::SourcesFilterLabel => "sources.filter.label",
            TextKey::SourcesFilterAll => "sources.filter.all",
            TextKey::SourcesFilterWeb => "sources.filter.web",
            TextKey::SourcesFilterFiles => "sources.filter.files",
            TextKey::SourcesFilterTemporary => "sources.filter.temporary",
            TextKey::SourcesFilterNone => "sources.filter.none",
            TextKey::SourcesGroupSearches => "sources.group.searches",
            TextKey::SourcesGroupPages => "sources.group.pages",
            TextKey::SourcesGroupDownloads => "sources.group.downloads",
            TextKey::SourcesGroupDerived => "sources.group.derived",
            TextKey::SourcesHits => "sources.hits",
            TextKey::SourcesNoHits => "sources.no_hits",
            TextKey::SourcesMarkSubagent => "sources.mark.subagent",
            TextKey::SourcesMarkFailed => "sources.mark.failed",
            TextKey::SourcesMarkTemporary => "sources.mark.temporary",
            TextKey::SourcesMarkProject => "sources.mark.project",
            TextKey::SourcesMarkGone => "sources.mark.gone",
            TextKey::SourcesMarkFetched => "sources.mark.fetched",
            TextKey::SourcesBySession => "sources.by_session",
            TextKey::SourcesBySubagent => "sources.by_subagent",
            TextKey::SourcesBrowser => "sources.browser",
            TextKey::SourcesReceived => "sources.received",
            TextKey::SourcesCharacters => "sources.characters",
            TextKey::SourcesFolder => "sources.folder",
            TextKey::SourcesFolderError => "sources.folder_error",
            TextKey::SourcesSave => "sources.save",
            TextKey::SourcesSaved => "sources.saved",
            TextKey::SourcesSaveError => "sources.save_error",
            TextKey::SourcesDetailAddress => "sources.detail.address",
            TextKey::SourcesDetailTime => "sources.detail.time",
            TextKey::SourcesDetailBy => "sources.detail.by",
            TextKey::SourcesDetailAnswer => "sources.detail.answer",
            TextKey::SourcesDetailPutAside => "sources.detail.put_aside",
            TextKey::SourcesDetailPath => "sources.detail.path",
            TextKey::SourcesDetailSize => "sources.detail.size",
            TextKey::SourcesDetailMadeWith => "sources.detail.made_with",
            TextKey::SourcesDetailState => "sources.detail.state",
            TextKey::SourcesDetailFiles => "sources.detail.files",
            TextKey::SourcesStateTemporary => "sources.state.temporary",
            TextKey::SourcesStateProject => "sources.state.project",
            TextKey::SourcesStateElsewhere => "sources.state.elsewhere",
            TextKey::SourcesStateGone => "sources.state.gone",
            TextKey::SourcesOrigin => "sources.origin",
            TextKey::SourcesMadeFromIt => "sources.made_from_it",
            TextKey::SourcesPreview => "sources.preview",
            TextKey::FilesGitUnchanged => "files.git.unchanged",
            TextKey::FilesGitModified => "files.git.modified",
            TextKey::FilesGitAdded => "files.git.added",
            TextKey::FilesGitUntracked => "files.git.untracked",
            TextKey::FilesGitDeleted => "files.git.deleted",
            TextKey::FilesGitIgnored => "files.git.ignored",
            TextKey::FilesFilterIgnored => "files.filter.ignored",
            TextKey::FilesGitNoRepository => "files.git.no_repository",
            TextKey::FilesGitOutside => "files.git.outside",
            TextKey::FilesDiscardOpen => "files.discard.open",
            TextKey::FilesDiscardConfirm => "files.discard.confirm",
            TextKey::FilesDiscardYes => "files.discard.yes",
            TextKey::FilesDiscardAtWork => "files.discard.at_work",
            TextKey::FilesDiscardNewFile => "files.discard.new_file",
            TextKey::FilesDiscardError => "files.discard.error",
            TextKey::FilesDiffNone => "files.diff.none",
            TextKey::FilesDiffUnknown => "files.diff.unknown",
            TextKey::FilesDiffShortened => "files.diff.shortened",
            TextKey::SessionsConflict => "sessions.conflict",
            TextKey::SessionsConflictMark => "sessions.conflict_mark",
            TextKey::ConsoleDropTitle => "console.drop.title",
            TextKey::ConsoleDropHint => "console.drop.hint",
            TextKey::ConsoleAttachmentList => "console.attachment.list",
            TextKey::ConsoleAttachmentImage => "console.attachment.image",
            TextKey::ConsoleAttachmentRemove => "console.attachment.remove",
            TextKey::ConsoleAttachmentNotAnImage => "console.attachment.not_an_image",
            TextKey::ConsoleAttachmentTooLarge => "console.attachment.too_large",
            TextKey::ConsoleAttachmentTooMany => "console.attachment.too_many",
            TextKey::ConsoleAttachmentBroken => "console.attachment.broken",
            TextKey::ConsoleAttachmentNotSent => "console.attachment.not_sent",
            TextKey::ConsoleAttachmentDismiss => "console.attachment.dismiss",
            TextKey::ConsoleTemplatesOpen => "console.templates.open",
            TextKey::ConsoleTemplatesEmpty => "console.templates.empty",
            TextKey::ConsoleTemplatesUse => "console.templates.use",
            TextKey::ConsoleTemplatesRename => "console.templates.rename",
            TextKey::ConsoleTemplatesRemove => "console.templates.remove",
            TextKey::ConsoleTemplatesName => "console.templates.name",
            TextKey::ConsoleTemplatesNewName => "console.templates.new_name",
            TextKey::ConsoleTemplatesSave => "console.templates.save",
            TextKey::ConsoleTemplatesSaveHint => "console.templates.save_hint",
            TextKey::ConsoleTemplatesRenameDone => "console.templates.rename_done",
            TextKey::ConsoleTemplatesErrorBlankName => "console.templates.error.blank_name",
            TextKey::ConsoleTemplatesErrorNameTooLong => "console.templates.error.name_too_long",
            TextKey::ConsoleTemplatesErrorBlankText => "console.templates.error.blank_text",
            TextKey::ConsoleTemplatesErrorNameTaken => "console.templates.error.name_taken",
            TextKey::ConsoleTemplatesErrorStorage => "console.templates.error.storage",
            TextKey::ConsolePastePlaceholder => "console.paste.placeholder",
            TextKey::ConsolePasteChip => "console.paste.chip",
            TextKey::ConsolePasteShow => "console.paste.show",
            TextKey::ConsolePasteRemove => "console.paste.remove",
            TextKey::ProjectsCollapse => "projects.collapse",
            TextKey::ProjectsExpand => "projects.expand",
            TextKey::ProjectsCollapseAll => "projects.collapse_all",
            TextKey::ProjectsExpandAll => "projects.expand_all",
            TextKey::ProjectsOpenFolder => "projects.open_folder",
            TextKey::ProjectsOpenTerminal => "projects.open_terminal",
            TextKey::ProjectsNewSession => "projects.new_session",
            TextKey::ProjectsOverviewLabel => "projects.overview.label",
            TextKey::ProjectsOverviewSessions => "projects.overview.sessions",
            TextKey::ProjectsOverviewNoSessions => "projects.overview.no_sessions",
            TextKey::ProjectsOverviewFolderMissing => "projects.overview.folder_missing",
            TextKey::ProjectsOverviewChanges => "projects.overview.changes",
            TextKey::ProjectsOverviewNoChanges => "projects.overview.no_changes",
            TextKey::ProjectsOverviewLoading => "projects.overview.loading",
            TextKey::ProjectsOverviewSuggestion => "projects.overview.suggestion",
            TextKey::ProjectsOverviewLastActive => "projects.overview.last_active",
            TextKey::ProjectsOverviewChangedFiles => "projects.overview.changed_files",
            TextKey::ProjectsOverviewAnswerWanted => "projects.overview.answer_wanted",
            TextKey::ProjectsOverviewSendSuggestion => "projects.overview.send_suggestion",
            TextKey::ProjectsOverviewReview => "projects.overview.review",
            TextKey::ProjectsOverviewQueued => "projects.overview.queued",
            TextKey::ProjectsOverviewInBackground => "projects.overview.in_background",
            TextKey::ProjectsOverviewToPull => "projects.overview.to_pull",
            TextKey::ProjectsOverviewToPush => "projects.overview.to_push",
            TextKey::ProjectsOverviewInSync => "projects.overview.in_sync",
            TextKey::ProjectsOverviewStashes => "projects.overview.stashes",
            TextKey::ProjectsOverviewNone => "projects.overview.none",
            TextKey::ProjectsOverviewMoreResting => "projects.overview.more_resting",
            TextKey::GitLogTitle => "git_log.title",
            TextKey::GitLogOpen => "git_log.open",
            TextKey::GitLogToPull => "git_log.to_pull",
            TextKey::GitLogToPush => "git_log.to_push",
            TextKey::GitLogFailed => "git_log.failed",
            TextKey::GitLogEmpty => "git_log.empty",
            TextKey::GitLogNone => "git_log.none",
            TextKey::GitLogHistory => "git_log.history",
            TextKey::GitLogNotPushed => "git_log.not_pushed",
            TextKey::GitLogResizeTree => "git_log.resize_tree",
            TextKey::GitLogResizeDetail => "git_log.resize_detail",
            TextKey::GitLogCopyId => "git_log.copy_id",
            TextKey::GitLogCopyName => "git_log.copy_name",
            TextKey::GitLogTreeLabel => "git_log.tree.label",
            TextKey::GitLogTreeSearch => "git_log.tree.search",
            TextKey::GitLogTreeLocal => "git_log.tree.local",
            TextKey::GitLogTreeRemote => "git_log.tree.remote",
            TextKey::GitLogTreeTags => "git_log.tree.tags",
            TextKey::GitLogTreeNothing => "git_log.tree.nothing",
            TextKey::GitLogTreeCurrent => "git_log.tree.current",
            TextKey::GitLogTreeNoUpstream => "git_log.tree.no_upstream",
            TextKey::GitLogTreeAhead => "git_log.tree.ahead",
            TextKey::GitLogTreeBehind => "git_log.tree.behind",
            TextKey::GitLogTreeMenu => "git_log.tree.menu",
            TextKey::GitLogFilterLabel => "git_log.filter.label",
            TextKey::GitLogFilterSearch => "git_log.filter.search",
            TextKey::GitLogFilterBranch => "git_log.filter.branch",
            TextKey::GitLogFilterAuthor => "git_log.filter.author",
            TextKey::GitLogFilterDate => "git_log.filter.date",
            TextKey::GitLogFilterPath => "git_log.filter.path",
            TextKey::GitLogFilterFind => "git_log.filter.find",
            TextKey::GitLogFilterMe => "git_log.filter.me",
            TextKey::GitLogFilterPathHint => "git_log.filter.path_hint",
            TextKey::GitLogFilterRemove => "git_log.filter.remove",
            TextKey::GitLogFilterReset => "git_log.filter.reset",
            TextKey::GitLogDateDay => "git_log.date.day",
            TextKey::GitLogDateWeek => "git_log.date.week",
            TextKey::GitLogDateMonth => "git_log.date.month",
            TextKey::GitLogDateFrom => "git_log.date.from",
            TextKey::GitLogDateTo => "git_log.date.to",
            TextKey::GitLogDateSince => "git_log.date.since",
            TextKey::GitLogDateUntil => "git_log.date.until",
            TextKey::GitLogDateRange => "git_log.date.range",
            TextKey::GitLogDetailLabel => "git_log.detail.label",
            TextKey::GitLogDetailNothing => "git_log.detail.nothing",
            TextKey::GitLogDetailGone => "git_log.detail.gone",
            TextKey::GitLogDetailSeveral => "git_log.detail.several",
            TextKey::GitLogDetailCommitter => "git_log.detail.committer",
            TextKey::GitLogDetailParents => "git_log.detail.parents",
            TextKey::GitLogDetailIn => "git_log.detail.in",
            TextKey::GitLogDetailInMore => "git_log.detail.in_more",
            TextKey::GitLogDetailFiles => "git_log.detail.files",
            TextKey::GitLogDetailNoFiles => "git_log.detail.no_files",
            TextKey::GitLogDetailRenamed => "git_log.detail.renamed",
            TextKey::GitLogResizeFiles => "git_log.resize_files",
            TextKey::GitLogDiffLabel => "git_log.diff.label",
            TextKey::GitLogDiffLines => "git_log.diff.lines",
            TextKey::GitLogDiffSplit => "git_log.diff.split",
            TextKey::GitLogRemoteFetch => "git_log.remote.fetch",
            TextKey::GitLogRemoteFetching => "git_log.remote.fetching",
            TextKey::GitLogRemotePulling => "git_log.remote.pulling",
            TextKey::GitLogRemotePushing => "git_log.remote.pushing",
            TextKey::GitLogRemoteFetchedAt => "git_log.remote.fetched_at",
            TextKey::GitLogRemoteFetched => "git_log.remote.fetched",
            TextKey::GitLogRemoteUpToDate => "git_log.remote.up_to_date",
            TextKey::GitLogRemotePullBranch => "git_log.remote.pull_branch",
            TextKey::GitLogRemotePushBranch => "git_log.remote.push_branch",
            TextKey::GitLogRemotePulled => "git_log.remote.pulled",
            TextKey::GitLogRemotePullCurrent => "git_log.remote.pull_current",
            TextKey::GitLogRemotePullAtWork => "git_log.remote.pull_at_work",
            TextKey::GitLogRemotePullYes => "git_log.remote.pull_yes",
            TextKey::GitLogRemoteCheckout => "git_log.remote.checkout",
            TextKey::GitLogRemoteCheckoutBranch => "git_log.remote.checkout_branch",
            TextKey::GitLogRemoteCheckingOut => "git_log.remote.checking_out",
            TextKey::GitLogRemoteCheckedOut => "git_log.remote.checked_out",
            TextKey::GitLogRemoteCheckedOutNew => "git_log.remote.checked_out_new",
            TextKey::GitLogRemoteCheckoutAtWork => "git_log.remote.checkout_at_work",
            TextKey::GitLogRemotePushYes => "git_log.remote.push_yes",
            TextKey::GitLogRemotePushTo => "git_log.remote.push_to",
            TextKey::GitLogRemotePushFollows => "git_log.remote.push_follows",
            TextKey::GitLogRemotePushCommits => "git_log.remote.push_commits",
            TextKey::GitLogRemotePushNone => "git_log.remote.push_none",
            TextKey::GitLogRemotePushMore => "git_log.remote.push_more",
            TextKey::GitLogRemotePushed => "git_log.remote.pushed",
            TextKey::GitLogRemoteOpenLink => "git_log.remote.open_link",
            TextKey::GitLogRemoteDetails => "git_log.remote.details",
            TextKey::GitLogRemoteOutput => "git_log.remote.output",
            TextKey::GitLogProblemFetch => "git_log.problem.fetch",
            TextKey::GitLogProblemPull => "git_log.problem.pull",
            TextKey::GitLogProblemPush => "git_log.problem.push",
            TextKey::GitLogProblemCheckout => "git_log.problem.checkout",
            TextKey::GitLogProblemBusy => "git_log.problem.busy",
            TextKey::GitLogProblemBranchGone => "git_log.problem.branch_gone",
            TextKey::GitLogProblemNoUpstream => "git_log.problem.no_upstream",
            TextKey::GitLogProblemNoRemote => "git_log.problem.no_remote",
            TextKey::GitLogProblemDiverged => "git_log.problem.diverged",
            TextKey::GitLogProblemInTheWay => "git_log.problem.in_the_way",
            TextKey::GitLogProblemInTheWayCheckout => "git_log.problem.in_the_way_checkout",
            TextKey::GitLogProblemOtherWorktree => "git_log.problem.other_worktree",
            TextKey::GitLogProblemChanged => "git_log.problem.changed",
            TextKey::GitLogProblemBehind => "git_log.problem.behind",
            TextKey::GitLogProblemRefused => "git_log.problem.refused",
            TextKey::GitLogProblemAuthentication => "git_log.problem.authentication",
            TextKey::GitLogProblemUnreachable => "git_log.problem.unreachable",
            TextKey::GitLogProblemTimedOut => "git_log.problem.timed_out",
            TextKey::GitLogProblemCancelled => "git_log.problem.cancelled",
            TextKey::GitLogRemotePull => "git_log.remote.pull",
            TextKey::GitLogRemotePush => "git_log.remote.push",
            TextKey::GitLogReading => "git_log.reading",
            TextKey::SidebarFilterLabel => "sidebar.filter.label",
            TextKey::SidebarFilterClear => "sidebar.filter.clear",
            TextKey::SidebarFilterNone => "sidebar.filter.none",
            TextKey::SettingsTitle => "settings.title",
            TextKey::SettingsSearch => "settings.search",
            TextKey::SettingsNone => "settings.none",
            TextKey::SettingsRubrics => "settings.rubrics",
            TextKey::SettingsTextSize => "settings.text_size",
            TextKey::SettingsTextSizeHint => "settings.text_size_hint",
            TextKey::SettingsBashChangesHint => "settings.bash_changes_hint",
            TextKey::SettingsGitDiff => "settings.git_diff",
            TextKey::SettingsGitDiffHint => "settings.git_diff_hint",
            TextKey::SettingsLinksNeedBrowser => "settings.links_need_browser",
            TextKey::SettingsRubricDisplay => "settings.rubric.display",
            TextKey::SettingsRubricLinks => "settings.rubric.links",
            TextKey::SettingsRubricMergeRequests => "settings.rubric.merge_requests",
            TextKey::GitLogTreeFavorite => "git_log.tree.favorite",
            TextKey::GitLogTreeNoFavorite => "git_log.tree.no_favorite",
            TextKey::LinksErrorFile => "links.error.file",
            TextKey::WorkflowStarting => "workflow.starting",
            TextKey::WorkflowFinished => "workflow.finished",
            TextKey::WorkflowPhase => "workflow.phase",
            TextKey::WorkflowCalls => "workflow.calls",
            TextKey::WorkflowTokens => "workflow.tokens",
            TextKey::ContextTitle => "context.title",
            TextKey::ContextOpen => "context.open",
            TextKey::ContextTokens => "context.tokens",
            TextKey::ContextReload => "context.reload",
            TextKey::ContextLoading => "context.loading",
            TextKey::ContextShowSection => "context.show_section",
            TextKey::ContextOpenFile => "context.open_file",
            TextKey::ContextOnDemand => "context.on_demand",
            TextKey::ContextToolsDeferred => "context.tools_deferred",
            TextKey::ContextSystemPrompt => "context.system_prompt",
            TextKey::ContextColumnTool => "context.column.tool",
            TextKey::ContextColumnServer => "context.column.server",
            TextKey::ContextColumnType => "context.column.type",
            TextKey::ContextColumnPath => "context.column.path",
            TextKey::ContextColumnSkill => "context.column.skill",
            TextKey::ContextColumnSource => "context.column.source",
            TextKey::ContextColumnTokens => "context.column.tokens",
            TextKey::ContextNoConversation => "context.no_conversation",
            TextKey::ContextFailed => "context.failed",
            TextKey::ContextUnknownSession => "context.unknown_session",
            TextKey::ContextCategorySystemPrompt => "context.category.system_prompt",
            TextKey::ContextCategorySystemTools => "context.category.system_tools",
            TextKey::ContextCategorySystemToolsDeferred => "context.category.system_tools_deferred",
            TextKey::ContextCategoryMcpTools => "context.category.mcp_tools",
            TextKey::ContextCategoryMcpToolsDeferred => "context.category.mcp_tools_deferred",
            TextKey::ContextCategoryMcpInstructions => "context.category.mcp_instructions",
            TextKey::ContextCategoryCustomAgents => "context.category.custom_agents",
            TextKey::ContextCategoryMemoryFiles => "context.category.memory_files",
            TextKey::ContextCategorySkills => "context.category.skills",
            TextKey::ContextCategoryMessages => "context.category.messages",
            TextKey::ContextCategoryFreeSpace => "context.category.free_space",
            TextKey::ContextCategoryAutocompactBuffer => "context.category.autocompact_buffer",
            TextKey::WorkflowMore => "workflow.more",
            TextKey::WorkflowExpand => "workflow.expand",
            TextKey::WorkflowCollapse => "workflow.collapse",
            TextKey::WorkflowStop => "workflow.stop",
            TextKey::WorkflowAgents => "workflow.agents",
            TextKey::WorkflowStatusRunning => "workflow.status.running",
            TextKey::WorkflowStatusCompleted => "workflow.status.completed",
            TextKey::WorkflowStatusFailed => "workflow.status.failed",
            TextKey::WorkflowStatusStopped => "workflow.status.stopped",
            TextKey::WorkflowAgentWaiting => "workflow.agent.waiting",
            TextKey::WorkflowAgentDone => "workflow.agent.done",
            TextKey::WorkflowAgentFailed => "workflow.agent.failed",
            TextKey::WorkflowAgentStopped => "workflow.agent.stopped",
            TextKey::WorkflowAgentOpen => "workflow.agent.open",
            TextKey::WorkflowAgentClose => "workflow.agent.close",
            TextKey::WorkflowStatsAgents => "workflow.stats.agents",
            TextKey::WorkflowStatsPhase => "workflow.stats.phase",
            TextKey::WorkflowStatsCalls => "workflow.stats.calls",
            TextKey::WorkflowStatsTokens => "workflow.stats.tokens",
            TextKey::WorkflowStepsNone => "workflow.steps.none",
            TextKey::WorkflowStepsUnknown => "workflow.steps.unknown",
            TextKey::MrButton => "mr.button",
            TextKey::MrOpen => "mr.open",
            TextKey::MrWaiting => "mr.waiting",
            TextKey::MrTitle => "mr.title",
            TextKey::MrSearch => "mr.search",
            TextKey::MrFetching => "mr.fetching",
            TextKey::MrFetched => "mr.fetched",
            TextKey::MrReload => "mr.reload",
            TextKey::MrOffline => "mr.offline",
            TextKey::MrNone => "mr.none",
            TextKey::MrNoneFound => "mr.none_found",
            TextKey::MrSignedOut => "mr.signed_out",
            TextKey::MrSignIn => "mr.sign_in",
            TextKey::MrDraft => "mr.draft",
            TextKey::MrFiles => "mr.files",
            TextKey::MrDiscussions => "mr.discussions",
            TextKey::MrGroupWaiting => "mr.group.waiting",
            TextKey::MrGroupOthers => "mr.group.others",
            TextKey::MrScopeLabel => "mr.scope.label",
            TextKey::MrScopeReviewer => "mr.scope.reviewer",
            TextKey::MrScopeMine => "mr.scope.mine",
            TextKey::MrScopeAll => "mr.scope.all",
            TextKey::MrFilterLabel => "mr.filter.label",
            TextKey::MrFilterFailed => "mr.filter.failed",
            TextKey::MrFilterHideDrafts => "mr.filter.hide_drafts",
            TextKey::MrFilterAuthor => "mr.filter.author",
            TextKey::MrFilterTag => "mr.filter.tag",
            TextKey::MrFilterNothing => "mr.filter.nothing",
            TextKey::MrReviewToReview => "mr.review.to_review",
            TextKey::MrReviewApproved => "mr.review.approved",
            TextKey::MrReviewAuthor => "mr.review.author",
            TextKey::MrReviewNewCommits => "mr.review.new_commits",
            TextKey::MrPipelinePending => "mr.pipeline.pending",
            TextKey::MrPipelineRunning => "mr.pipeline.running",
            TextKey::MrPipelineSuccess => "mr.pipeline.success",
            TextKey::MrPipelineFailed => "mr.pipeline.failed",
            TextKey::MrPipelineCanceled => "mr.pipeline.canceled",
            TextKey::MrPipelineSkipped => "mr.pipeline.skipped",
            TextKey::MrPipelineManual => "mr.pipeline.manual",
            TextKey::MrJira => "mr.jira",
            TextKey::MrJiraHint => "mr.jira_hint",
            TextKey::DiffFolded => "diff.folded",
            TextKey::MrTabLabel => "mr.tab.label",
            TextKey::MrTabOverview => "mr.tab.overview",
            TextKey::MrTabChanges => "mr.tab.changes",
            TextKey::MrTabCommits => "mr.tab.commits",
            TextKey::MrFetchingOne => "mr.fetching_one",
            TextKey::MrFactAuthor => "mr.fact.author",
            TextKey::MrFactBranches => "mr.fact.branches",
            TextKey::MrFactPipeline => "mr.fact.pipeline",
            TextKey::MrFactTicket => "mr.fact.ticket",
            TextKey::MrFactSize => "mr.fact.size",
            TextKey::MrFactReviewers => "mr.fact.reviewers",
            TextKey::MrFactLabels => "mr.fact.labels",
            TextKey::MrPipelineTook => "mr.pipeline.took",
            TextKey::MrNoDescription => "mr.no_description",
            TextKey::MrReviewerApproved => "mr.reviewer.approved",
            TextKey::MrNoReviewers => "mr.no_reviewers",
            TextKey::MrOpenInBrowser => "mr.open_in_browser",
            TextKey::MrNotHere => "mr.not_here",
            TextKey::MrChangesFiles => "mr.changes.files",
            TextKey::MrChangesGenerated => "mr.changes.generated",
            TextKey::MrChangesNone => "mr.changes.none",
            TextKey::MrChangeAdded => "mr.change.added",
            TextKey::MrChangeRemoved => "mr.change.removed",
            TextKey::MrChangeRenamed => "mr.change.renamed",
            TextKey::MrChangeBinary => "mr.change.binary",
            TextKey::MrDiffLabel => "mr.diff.label",
            TextKey::MrDiffSplit => "mr.diff.split",
            TextKey::MrDiffUnified => "mr.diff.unified",
            TextKey::MrDiffBlanks => "mr.diff.blanks",
            TextKey::MrDiffFold => "mr.diff.fold",
            TextKey::MrDiffKeys => "mr.diff.keys",
            TextKey::MrDiffLoading => "mr.diff.loading",
            TextKey::MrDiffEmpty => "mr.diff.empty",
            TextKey::MrDiffMissing => "mr.diff.missing",
            TextKey::MrDiffPick => "mr.diff.pick",
            TextKey::MrCommitsNone => "mr.commits.none",
            TextKey::MrSeen => "mr.seen",
            TextKey::MrSeenFile => "mr.seen_file",
            TextKey::MrSeenProgress => "mr.seen_progress",
            TextKey::MrNewSinceReview => "mr.new_since_review",
            TextKey::MrDiffCompare => "mr.diff.compare",
            TextKey::MrDiffAll => "mr.diff.all",
            TextKey::MrDiffSince => "mr.diff.since",
            TextKey::MrDiffNoneSince => "mr.diff.none_since",
            TextKey::MrCommitShowing => "mr.commit.showing",
            TextKey::MrCommitAll => "mr.commit.all",
            TextKey::MrCommitsNew => "mr.commits.new",
            TextKey::MrOverviewFiles => "mr.overview.files",
            TextKey::MrCardLabel => "mr.card.label",
            TextKey::MrCardOpen => "mr.card.open",
            TextKey::MrReviewNewReplies => "mr.review.new_replies",
            TextKey::MrNewsOne => "mr.news.one",
            TextKey::MrNewsSeveral => "mr.news.several",
            TextKey::MrNewsNewCommits => "mr.news.new_commits",
            TextKey::MrNewsNewReplies => "mr.news.new_replies",
            TextKey::MrNewsPipelineFailed => "mr.news.pipeline_failed",
            TextKey::MrNewsShow => "mr.news.show",
            TextKey::DiffCommentLine => "diff.comment_line",
            TextKey::MrCommentField => "mr.comment.field",
            TextKey::MrCommentReplyField => "mr.comment.reply_field",
            TextKey::MrCommentPlaceholder => "mr.comment.placeholder",
            TextKey::MrCommentReplyPlaceholder => "mr.comment.reply_placeholder",
            TextKey::MrCommentSuggestion => "mr.comment.suggestion",
            TextKey::MrCommentMarkdown => "mr.comment.markdown",
            TextKey::MrCommentCancel => "mr.comment.cancel",
            TextKey::MrCommentSendNow => "mr.comment.send_now",
            TextKey::MrCommentToDraft => "mr.comment.to_draft",
            TextKey::MrCommentReply => "mr.comment.reply",
            TextKey::MrCommentWrite => "mr.comment.write",
            TextKey::MrDiscussionLabel => "mr.discussion.label",
            TextKey::MrDiscussionResolved => "mr.discussion.resolved",
            TextKey::MrDiscussionAnswers => "mr.discussion.answers",
            TextKey::MrDiscussionOutdated => "mr.discussion.outdated",
            TextKey::MrDiscussionResolve => "mr.discussion.resolve",
            TextKey::MrDiscussionReopen => "mr.discussion.reopen",
            TextKey::MrDiscussionFold => "mr.discussion.fold",
            TextKey::MrTalkTitle => "mr.talk.title",
            TextKey::MrUnsentLabel => "mr.unsent.label",
            TextKey::MrUnsentPill => "mr.unsent.pill",
            TextKey::MrUnsentGone => "mr.unsent.gone",
            TextKey::MrUnsentEdit => "mr.unsent.edit",
            TextKey::MrUnsentDelete => "mr.unsent.delete",
            TextKey::MrUnsentMove => "mr.unsent.move",
            TextKey::MrUnsentGeneral => "mr.unsent.general",
            TextKey::MrUnsentMoving => "mr.unsent.moving",
            TextKey::MrUnsentCount => "mr.unsent.count",
            TextKey::MrUnsentSend => "mr.unsent.send",
            TextKey::MrUnsentCountOne => "mr.unsent.count_one",
            TextKey::MrDiscussionOpenOne => "mr.discussion.open_one",
            TextKey::MrApproveOpen => "mr.approve_open",
            TextKey::MrUnapprove => "mr.unapprove",
            TextKey::MrApproveDialogTitle => "mr.approve_dialog.title",
            TextKey::MrApproveDialogComment => "mr.approve_dialog.comment",
            TextKey::MrApproveDialogPlaceholder => "mr.approve_dialog.placeholder",
            TextKey::MrApproveDialogResolve => "mr.approve_dialog.resolve",
            TextKey::MrApproveDialogDraft => "mr.approve_dialog.draft",
            TextKey::MrApproveDialogConfirm => "mr.approve_dialog.confirm",
            TextKey::MrApproveFailedDraft => "mr.approve_failed.draft",
            TextKey::MrApproveFailedComment => "mr.approve_failed.comment",
            TextKey::MrApproveFailedResolve => "mr.approve_failed.resolve",
            TextKey::MrApproveFailedApprove => "mr.approve_failed.approve",
            TextKey::MrReviewersEdit => "mr.reviewers.edit",
            TextKey::MrReviewersAddMe => "mr.reviewers.add_me",
            TextKey::MrReviewersTitle => "mr.reviewers.title",
            TextKey::MrReviewersSearch => "mr.reviewers.search",
            TextKey::MrReviewersCurrent => "mr.reviewers.current",
            TextKey::MrReviewersFound => "mr.reviewers.found",
            TextKey::MrReviewersAdd => "mr.reviewers.add",
            TextKey::MrReviewersRemove => "mr.reviewers.remove",
            TextKey::MrReviewersNoneFound => "mr.reviewers.none_found",
            TextKey::MrReviewersDone => "mr.reviewers.done",
            TextKey::MrReviewersYou => "mr.reviewers.you",
            TextKey::EmojiPick => "emoji.pick",
            TextKey::EmojiSearch => "emoji.search",
            TextKey::EmojiList => "emoji.list",
            TextKey::EmojiNone => "emoji.none",
            TextKey::SessionsNewModelPick => "sessions.new.model.pick",
            TextKey::SessionsNewNameField => "sessions.new.name.field",
            TextKey::SessionsNewNamePlaceholder => "sessions.new.name.placeholder",
            TextKey::SessionsNewModelUsedUp => "sessions.new.model.used_up",
            TextKey::MrLinkOpen => "mr.link.open",
            TextKey::SessionsClearedTitle => "sessions.cleared.title",
            TextKey::SessionsClearedKeep => "sessions.cleared.keep",
            TextKey::SessionsClearedSkip => "sessions.cleared.skip",
            TextKey::SettingsRubricCode => "settings.rubric.code",
            TextKey::SettingsRubricPlugins => "settings.rubric.plugins",
            TextKey::SettingsRubricHooks => "settings.rubric.hooks",
            TextKey::SettingsRubricSessions => "settings.rubric.sessions",
            TextKey::SettingsDefaultModel => "settings.default_model",
            TextKey::SettingsDefaultModelHint => "settings.default_model_hint",
            TextKey::HooksHint => "hooks.hint",
            TextKey::HooksReading => "hooks.reading",
            TextKey::HooksNone => "hooks.none",
            TextKey::HooksNotFound => "hooks.not_found",
            TextKey::HooksVersionUnknown => "hooks.version_unknown",
            TextKey::HooksCurrent => "hooks.current",
            TextKey::HooksAvailable => "hooks.available",
            TextKey::HooksSourceCrate => "hooks.source.crate",
            TextKey::HooksSourceNpm => "hooks.source.npm",
            TextKey::HooksSourceSystem => "hooks.source.system",
            TextKey::HooksRepository => "hooks.repository",
            TextKey::HooksRepositoryPlaceholder => "hooks.repository_placeholder",
            TextKey::HooksErrorNotARepository => "hooks.error.not_a_repository",
            TextKey::HooksErrorStorage => "hooks.error.storage",
            TextKey::HooksSummaryUpdate => "hooks.summary_update",
            TextKey::HooksSummaryUpdates => "hooks.summary_updates",
            TextKey::HooksRelease => "hooks.release",
            TextKey::HooksTools => "hooks.tools",
            TextKey::HooksScript => "hooks.script",
            TextKey::HooksNameSource => "hooks.name_source",
            TextKey::HooksChangeSource => "hooks.change_source",
            TextKey::CodePhpTitle => "code.php.title",
            TextKey::CodePhpHint => "code.php.hint",
            TextKey::CodeLoading => "code.loading",
            TextKey::CodeChecking => "code.checking",
            TextKey::CodeInstalled => "code.installed",
            TextKey::CodeRemoveLabel => "code.remove_label",
            TextKey::CodeFailedDamaged => "code.failed.damaged",
            TextKey::CodeFailedNoLoader => "code.failed.no_loader",
            TextKey::CodeFailedBusy => "code.failed.busy",
            TextKey::CodeJumpChoose => "code.jump.choose",
            TextKey::CodeJumpPlaces => "code.jump.places",
            TextKey::CodeJumpBack => "code.jump.back",
            TextKey::CodeJumpForward => "code.jump.forward",
            TextKey::CodeNotRunning => "code.not_running",
            TextKey::CodeReady => "code.ready",
            TextKey::CodeOff => "code.off",
            TextKey::CodeNone => "code.none",
            TextKey::CodeSize => "code.size",
            TextKey::CodeSizeWithProgram => "code.size_with_program",
            TextKey::CodeSetup => "code.setup",
            TextKey::CodeFinish => "code.finish",
            TextKey::CodeRetry => "code.retry",
            TextKey::CodeRestart => "code.restart",
            TextKey::CodeMenu => "code.menu",
            TextKey::CodeStep => "code.step",
            TextKey::CodeGoesOn => "code.goes_on",
            TextKey::CodeSetupFailed => "code.setup_failed",
            TextKey::CodeShowMessage => "code.show_message",
            TextKey::CodeNotRunningHint => "code.not_running_hint",
            TextKey::CodeMissingSize => "code.missing.size",
            TextKey::CodeRustTitle => "code.rust.title",
            TextKey::CodeRustHint => "code.rust.hint",
            TextKey::CodeMissingProgram => "code.missing.program",
            TextKey::CodeMissingLoading => "code.missing.loading",
            TextKey::CodeMissingInstalling => "code.missing.installing",
            TextKey::FileSearchLabel => "file.search.label",
            TextKey::FileSearchField => "file.search.field",
            TextKey::ConsoleCodeCode => "console.code.code",
            TextKey::ConsoleCodeDiagram => "console.code.diagram",
            TextKey::ConsoleCodeDrawing => "console.code.drawing",
            TextKey::ConsoleCodeDiagramFailed => "console.code.diagram_failed",
            TextKey::DiagramOpen => "diagram.open",
            TextKey::DiagramZoom => "diagram.zoom",
            TextKey::DiagramSmaller => "diagram.smaller",
            TextKey::DiagramLarger => "diagram.larger",
            TextKey::DiagramFit => "diagram.fit",
            TextKey::DiagramKeyWheel => "diagram.key_wheel",
            TextKey::DiagramKeyZoom => "diagram.key_zoom",
            TextKey::DiagramKeyDrag => "diagram.key_drag",
            TextKey::DiagramKeyMove => "diagram.key_move",
            TextKey::DiagramCopy => "diagram.copy",
            TextKey::DiagramCopied => "diagram.copied",
            TextKey::DiagramCopyFailed => "diagram.copy_failed",
            TextKey::DiagramCopySource => "diagram.copy_source",
            TextKey::DiagramSourceCopied => "diagram.source_copied",
            TextKey::DiagramSave => "diagram.save",
            TextKey::DiagramSaveFailed => "diagram.save_failed",
            TextKey::DiagramActual => "diagram.actual",
            TextKey::DiagramWhole => "diagram.whole",
            TextKey::DiagramKindFlowchart => "diagram.kind.flowchart",
            TextKey::DiagramKindSequence => "diagram.kind.sequence",
            TextKey::DiagramKindClass => "diagram.kind.class",
            TextKey::DiagramKindState => "diagram.kind.state",
            TextKey::DiagramKindEr => "diagram.kind.er",
            TextKey::DiagramKindGantt => "diagram.kind.gantt",
            TextKey::DiagramKindPie => "diagram.kind.pie",
            TextKey::DiagramKindMindmap => "diagram.kind.mindmap",
            TextKey::DiagramKindTimeline => "diagram.kind.timeline",
            TextKey::DiagramKindGit => "diagram.kind.git",
            TextKey::DiagramKindJourney => "diagram.kind.journey",
            TextKey::DiagramSavePicture => "diagram.save_picture",
            TextKey::DiagramSavePictureFailed => "diagram.save_picture_failed",
            TextKey::DiagramFileName => "diagram.file_name",
            TextKey::DrawingTitle => "drawing.title",
            TextKey::DrawingFailed => "drawing.failed",
            TextKey::DrawingNotSvg => "drawing.not_svg",
            TextKey::DrawingNoSize => "drawing.no_size",
            TextKey::DrawingOpen => "drawing.open",
            TextKey::DrawingPaper => "drawing.paper",
            TextKey::DrawingFileName => "drawing.file_name",
            TextKey::SoundPosition => "sound.position",
            TextKey::SoundTime => "sound.time",
            TextKey::SoundPlay => "sound.play",
            TextKey::SoundPause => "sound.pause",
            TextKey::SoundVolume => "sound.volume",
            TextKey::SoundMute => "sound.mute",
            TextKey::SoundUnmute => "sound.unmute",
            TextKey::SoundMissing => "sound.missing",
            TextKey::SoundTooLarge => "sound.too_large",
            TextKey::SoundBroken => "sound.broken",
        }
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;

    use super::*;

    #[test]
    fn every_key_has_its_own_id() {
        let ids: HashSet<&str> = TextKey::ALL.iter().map(|key| key.id()).collect();

        assert_eq!(ids.len(), TextKey::ALL.len());
    }

    #[test]
    fn the_ui_gets_the_same_id_the_catalogs_use() {
        for key in TextKey::ALL {
            assert_eq!(serde_json::to_value(key).unwrap(), key.id());
        }
    }
}
