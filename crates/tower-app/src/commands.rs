//! The commands the UI can send. Each one only passes on to the core: no decision, no state
//! (Coding Guidelines, rule B1).
//!
//! Commands that touch the disk or wait for the user are marked `async`, so they run off the
//! main thread and the window stays responsive.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use tauri::{AppHandle, Emitter, State};
use tauri_plugin_dialog::DialogExt;
use tauri_specta::{Builder, collect_commands};
use tower_core::Core;
use tower_core::accounts::{Account, AccountError};
use tower_core::api::AppShell;
use tower_core::audio_file::AudioFile;
use tower_core::browser::{LinkSettings, LinkSettingsError, LinkSetup};
use tower_core::composer::{AttachmentError, Outgoing, SendError};
use tower_core::context_usage::{ContextError, ContextUsage};
use tower_core::conversation::{Entry, Step};
use tower_core::dictation::{
    Dictated, DictationError, DictationSetup, ModelError, NotStored, Release, SpeechModel,
};
use tower_core::editing::{
    EditDecision, EditDecisionError, MergePart, OpenedFile, RenameError, RenamePreview,
};
use tower_core::favorites::{Favorite, FavoriteError};
use tower_core::file_view::FileView;
use tower_core::forge::{DraftComment, ForgeError, ForgeLogin, ForgeUser, MergeRequestHome};
use tower_core::game::GameError;
use tower_core::git_changes::{DiscardError, FileDiff};
use tower_core::git_commit::{CommitDetail, CommitFile};
use tower_core::git_graph::Lane;
use tower_core::git_log::{GitAuthor, GitLogFilter, GitLogPage};
use tower_core::git_refs::{GitRefs, RemoteDistance};
use tower_core::git_remote::{CheckedOut, Fetched, Pulled, PushPreview, Pushed, RemoteError};
use tower_core::git_stash::{Stash, StashContent};
use tower_core::i18n::Locale;
use tower_core::language_servers::editing::{
    CodeCompletionInfo, CodeCompletions, CodeName, CodeProblem,
};
use tower_core::language_servers::{
    CodePlace, CodeSupport, CodeToken, InstallError, LanguageServerKind, LanguageServerState,
};
use tower_core::merge_requests::{
    ApproveResult, MergeRequestBadge, MergeRequestFilter, MergeRequestList, MergeRequestMark,
    MergeRequestReview,
};
use tower_core::mr_diff::{CommitChanges, ReviewDiff};
use tower_core::pdf::{Existing, PdfError};
use tower_core::project::{Project, ProjectError};
use tower_core::project_files::{FoundFiles, FoundLines, ProjectTree};
use tower_core::resume::search::SearchResult;
use tower_core::resume::{ResumableSession, TimelineEntry, ToolCall};
use tower_core::session::paced_events::PacedEvents;
use tower_core::session::{ConversationChange, Session, SessionError};
use tower_core::session_details::PermissionMode;
use tower_core::session_files::{RecentSession, SessionActivity, SessionConflict, SessionFiles};
use tower_core::slash_commands::SlashCommand;
use tower_core::sources::SessionSources;
use tower_core::templates::{Template, TemplateError};
use tower_core::terminal::TerminalSize;
use tower_core::tool_picture::ToolPicture;
use tower_core::tower_commands::CommandOutcome;
use tower_core::usage::{AccountUsage, UsageError};

/// All commands of the bridge. The UI's TypeScript bindings are generated from this list.
// A list, and long only because Tower can do much.
#[allow(clippy::too_many_lines)]
pub fn bridge() -> Builder<tauri::Wry> {
    // The payload of the `conversation-changed` event is used by no command, so it is named
    // here to get its TypeScript type generated.
    Builder::<tauri::Wry>::new()
        .typ::<ConversationChange>()
        .commands(collect_commands![
            load_app_shell,
            list_projects,
            choose_folder,
            add_project,
            remove_project,
            move_project,
            list_accounts,
            add_account,
            remove_account,
            list_forge_logins,
            merge_request_homes,
            forge_sign_in,
            forge_sign_in_with_token,
            forge_sign_out,
            open_forge_token_page,
            merge_request_badge,
            merge_requests,
            fetch_merge_requests,
            merge_request_review,
            merge_request_diff,
            merge_request_commit,
            merge_request_marks,
            set_review_file_seen,
            save_draft_comment,
            delete_draft_comment,
            send_draft,
            send_comment,
            reply_to_discussion,
            resolve_discussion,
            merge_request_members,
            set_merge_request_reviewers,
            approve_merge_request,
            unapprove_merge_request,
            jira_address,
            set_jira_address,
            list_resumable_sessions,
            list_sessions,
            start_fresh_session,
            resume_session,
            load_conversation,
            load_slash_commands,
            run_tower_command,
            rename_session,
            pin_session,
            mute_session,
            open_terminal,
            write_terminal,
            resize_terminal,
            close_terminal,
            load_tool_call,
            load_workflow_steps,
            load_tool_picture,
            load_message_image,
            message_image_file,
            load_usage,
            refresh_usage,
            session_context,
            load_memory,
            load_file,
            load_file_image,
            load_pdf,
            load_audio,
            view_pdf_file,
            open_pdf_file,
            save_pdf_file,
            save_pdf_files,
            save_pdf,
            open_link,
            open_page,
            find_text_documents,
            check_for_update,
            check_plugin_updates,
            hook_tools,
            set_hook_tool_repository,
            check_claude_update,
            update_claude_code,
            link_setup,
            set_links,
            load_session_timeline,
            load_project_timeline,
            load_global_timeline,
            search_sessions,
            stop_turn,
            withdraw_queued,
            move_queued,
            edit_queued,
            save_queued,
            leave_queued,
            stop_task,
            forget_task,
            set_permission_mode,
            next_permission_mode,
            list_stashes,
            load_stash,
            git_refs,
            git_distance,
            git_fetch,
            git_pull,
            git_checkout,
            git_push_preview,
            git_push,
            git_cancel,
            git_log_page,
            git_authors,
            git_paths,
            git_commit,
            git_range,
            git_commit_diff,
            load_session_files,
            load_project_tree,
            watch_project_folders,
            find_project_files,
            find_project_text,
            cancel_project_search,
            load_session_sources,
            load_received_from_web,
            open_source_folder,
            open_project_terminal,
            save_source_copy,
            load_file_diff,
            load_session_activity,
            load_recent_sessions,
            discard_file_change,
            load_file_conflicts,
            send_message,
            send_composed_message,
            check_image,
            mention_files,
            start_dictation,
            stop_dictation,
            cancel_dictation,
            load_dictation_setup,
            load_speech_model,
            cancel_speech_model,
            choose_speech_model,
            remove_speech_model,
            set_dictation_release,
            set_dictation_language,
            language_servers,
            enable_language_server,
            disable_language_server,
            install_missing_program,
            cancel_language_server,
            remove_language_server,
            open_for_editing,
            edit_file,
            save_edited_file,
            close_edited_file,
            load_edit_conflict,
            decide_edit_conflict,
            take_back_edit_decision,
            code_tokens,
            code_definitions,
            code_completions,
            code_completion_info,
            code_problems,
            code_support,
            code_name,
            preview_rename,
            rename_code,
            undo_rename,
            save_diagram,
            save_diagram_picture,
            list_favorites,
            add_favorite,
            remove_favorite,
            check_favorite,
            load_game_state,
            keep_game_state,
            list_templates,
            add_template,
            rename_template,
            remove_template,
            decide_permission,
            answer_questions,
            close_session,
            quit,
            window_start_drag,
            window_minimize,
            window_toggle_maximize,
            window_close,
            window_set_zoom,
        ])
}

/// What the UI needs before it can draw anything.
// Tauri hands the state over by value.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command]
#[specta::specta]
pub fn load_app_shell(core: State<'_, Core>) -> AppShell {
    core.app_shell()
}

/// All projects, in the order they were added.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn list_projects(core: State<'_, Core>) -> Vec<Project> {
    core.projects()
}

/// What a PDF holds, as base64, for drawing its pages. `None` if it is gone, too large or no
/// PDF.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_pdf(core: State<'_, Core>, path: String) -> Option<String> {
    core.pdf_data(Path::new(&path))
}

/// A sound file for playing it. A relative path is taken from the project folder.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_audio(core: State<'_, Core>, path: String, project_path: Option<String>) -> AudioFile {
    core.audio_file(&path, project_path.as_deref().map(Path::new))
}

/// Unpacks a file that lies in a PDF for looking at it and says where it lies.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn view_pdf_file(
    core: State<'_, Core>,
    path: String,
    index: u32,
    name: String,
) -> Result<String, PdfError> {
    core.unpack_pdf_file(Path::new(&path), index, &name)
        .map(|file| file.to_string_lossy().into_owned())
}

/// Opens a file that lies in a PDF in the program the desktop has for it.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn open_pdf_file(
    core: State<'_, Core>,
    path: String,
    index: u32,
    name: String,
) -> Result<(), PdfError> {
    core.open_pdf_file(Path::new(&path), index, &name)
}

/// Asks with the system's dialog where to save a file that lies in a PDF, and writes it
/// there. `false` if the user cancels.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn save_pdf_file(
    app: AppHandle,
    core: State<'_, Core>,
    path: String,
    index: u32,
    name: String,
) -> Result<bool, PdfError> {
    let Some(target) = ask_where_to_save(&app, Path::new(&path), &name) else {
        return Ok(false);
    };

    core.save_pdf_file(Path::new(&path), index, &name, &target)
        .map(|()| true)
}

/// Writes all files that lie in a PDF into the folder. The answer names those that are there
/// already, if that was to be asked; then nothing was written.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn save_pdf_files(
    core: State<'_, Core>,
    path: String,
    folder: String,
    existing: Existing,
) -> Result<Vec<String>, PdfError> {
    core.save_pdf_files(Path::new(&path), Path::new(&folder), existing)
}

/// Asks with the system's dialog where to save a copy of a PDF, and writes it there. `false`
/// if the user cancels.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn save_pdf(app: AppHandle, path: String) -> Result<bool, PdfError> {
    let path = Path::new(&path);
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    let Some(target) = ask_where_to_save(&app, path, &name) else {
        return Ok(false);
    };
    // Copying a file onto itself would empty it.
    if target.canonicalize().ok() == path.canonicalize().ok() {
        return Ok(true);
    }

    std::fs::copy(path, target)
        .map(|_| true)
        .map_err(|_| PdfError::NotWritten)
}

/// Where the user wants to save a file, starting beside `beside`. The dialog asks itself
/// before a file is replaced.
fn ask_where_to_save(app: &AppHandle, beside: &Path, name: &str) -> Option<PathBuf> {
    let mut dialog = app.dialog().file().set_file_name(name);
    if let Some(folder) = beside.parent() {
        dialog = dialog.set_directory(folder);
    }

    dialog.blocking_save_file()?.into_path().ok()
}

/// Asks with the system's dialog where to save a diagram as SVG, and writes it there. `name`
/// is what the dialog proposes. `Some(false)` if the user cancels, `None` if it could not be written.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn save_diagram(
    app: AppHandle,
    core: State<'_, Core>,
    svg: String,
    name: String,
) -> Option<bool> {
    let Some(target) = ask_where_to_save(&app, Path::new(""), &name) else {
        return Some(false);
    };

    core.save_diagram(&target, &svg).ok().map(|()| true)
}

/// Like [`save_diagram`], for the diagram as a PNG.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn save_diagram_picture(
    app: AppHandle,
    core: State<'_, Core>,
    png: Vec<u8>,
    name: String,
) -> Option<bool> {
    let Some(target) = ask_where_to_save(&app, Path::new(""), &name) else {
        return Some(false);
    };

    core.save_diagram_picture(&target, &png).ok().map(|()| true)
}

/// Lets the user pick a folder with the system's dialog. `None` if they cancel, or if the
/// folder has no path on this machine.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn choose_folder(app: AppHandle) -> Option<String> {
    let folder = app.dialog().file().blocking_pick_folder()?;
    let path = folder.into_path().ok()?;

    Some(path.to_string_lossy().into_owned())
}

/// Makes the folder a project. If it already is one, that project is returned.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn add_project(core: State<'_, Core>, path: String) -> Result<Project, ProjectError> {
    core.add_project(Path::new(&path))
}

/// Puts the project at `position` in the list of projects, counted from 0.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn move_project(
    core: State<'_, Core>,
    path: String,
    position: u32,
) -> Result<(), ProjectError> {
    core.move_project(Path::new(&path), position as usize)
}

/// Takes the project out of Tower. The folder itself is not touched.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn remove_project(core: State<'_, Core>, path: String) -> Result<(), ProjectError> {
    core.remove_project(Path::new(&path))
}

/// Every GitLab and GitHub of the projects, with whom Tower is signed in as there. Asks the
/// hosts it does not know yet.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn list_forge_logins(core: State<'_, Core>) -> Vec<ForgeLogin> {
    core.forge_logins()
}

/// The projects whose merge requests can be reviewed in Tower, for links in the conversation.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn merge_request_homes(core: State<'_, Core>) -> Vec<MergeRequestHome> {
    core.merge_request_homes()
}

/// Signs in at the instance anew, over ssh or with `gh`.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn forge_sign_in(core: State<'_, Core>, host: String) -> Result<ForgeLogin, ForgeError> {
    core.forge_sign_in(&host)
}

/// Signs in at the instance with a token the user pasted.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn forge_sign_in_with_token(
    core: State<'_, Core>,
    host: String,
    token: String,
) -> Result<ForgeLogin, ForgeError> {
    core.forge_sign_in_with_token(&host, &token)
}

/// Forgets the token of the instance.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn forge_sign_out(core: State<'_, Core>, host: String) -> Result<ForgeLogin, ForgeError> {
    core.forge_sign_out(&host)
}

/// Opens the page of the instance where a token is made, in the browser.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn open_forge_token_page(core: State<'_, Core>, host: String) -> Result<(), ForgeError> {
    core.open_forge_token_page(&host)
}

/// What the button for merge requests in the title bar shows; `None` if the project lives on
/// neither GitLab nor GitHub.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn merge_request_badge(
    core: State<'_, Core>,
    project_path: String,
) -> Option<MergeRequestBadge> {
    core.merge_request_badge(Path::new(&project_path))
}

/// The merge requests of the project, filtered and searched. Fetches them the first time.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn merge_requests(
    core: State<'_, Core>,
    project_path: String,
    filter: Option<MergeRequestFilter>,
    text: String,
) -> Result<MergeRequestList, ForgeError> {
    core.merge_requests(Path::new(&project_path), filter, &text)
}

/// Fetches the merge requests of the project anew, after "fetch all" with their commits.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn fetch_merge_requests(
    core: State<'_, Core>,
    project_path: String,
    with_commits: bool,
) -> Result<MergeRequestList, ForgeError> {
    core.fetch_merge_requests(Path::new(&project_path), with_commits)
}

/// The review of one merge request: overview, files and commits.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn merge_request_review(
    core: State<'_, Core>,
    project_path: String,
    number: u32,
) -> Result<MergeRequestReview, ForgeError> {
    core.merge_request_review(Path::new(&project_path), number)
}

/// The diff of one file of a review over the whole file, with the lines that came since
/// the head the user last reviewed.
#[allow(clippy::needless_pass_by_value, clippy::too_many_arguments)]
#[tauri::command(async)]
#[specta::specta]
pub fn merge_request_diff(
    core: State<'_, Core>,
    project_path: String,
    base: String,
    head: String,
    path: String,
    old_path: Option<String>,
    ignore_blanks: bool,
    reviewed: Option<String>,
) -> Option<ReviewDiff> {
    core.merge_request_diff(
        Path::new(&project_path),
        (&base, &head),
        (&path, old_path.as_deref()),
        ignore_blanks,
        reviewed.as_deref(),
    )
}

/// The open merge requests as the Git log marks them, from what was fetched last.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn merge_request_marks(core: State<'_, Core>, project_path: String) -> Vec<MergeRequestMark> {
    core.merge_request_marks(Path::new(&project_path))
}

/// The changes of one commit of a merge request.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn merge_request_commit(
    core: State<'_, Core>,
    project_path: String,
    id: String,
) -> Option<CommitChanges> {
    core.merge_request_commit(Path::new(&project_path), &id)
}

/// Marks a file of a review as seen or not; returns the review as it is then.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn set_review_file_seen(
    core: State<'_, Core>,
    project_path: String,
    number: u32,
    path: String,
    seen: bool,
) -> Result<MergeRequestReview, ForgeError> {
    core.set_review_file_seen(Path::new(&project_path), number, &path, seen)
}

/// Puts a comment into the draft of a review or changes it; without text it is taken out.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn save_draft_comment(
    core: State<'_, Core>,
    project_path: String,
    number: u32,
    comment: DraftComment,
) -> Result<MergeRequestReview, ForgeError> {
    core.save_draft_comment(Path::new(&project_path), number, comment)
}

/// Takes a comment out of the draft of a review.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn delete_draft_comment(
    core: State<'_, Core>,
    project_path: String,
    number: u32,
    id: String,
) -> Result<MergeRequestReview, ForgeError> {
    core.delete_draft_comment(Path::new(&project_path), number, &id)
}

/// Sends the draft of a review to GitLab or GitHub, all comments at once.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn send_draft(
    core: State<'_, Core>,
    project_path: String,
    number: u32,
) -> Result<MergeRequestReview, ForgeError> {
    core.send_draft(Path::new(&project_path), number)
}

/// Sends one comment at once, from the draft or new.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn send_comment(
    core: State<'_, Core>,
    project_path: String,
    number: u32,
    comment: DraftComment,
) -> Result<MergeRequestReview, ForgeError> {
    core.send_comment(Path::new(&project_path), number, &comment)
}

/// Answers in a discussion of a merge request.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn reply_to_discussion(
    core: State<'_, Core>,
    project_path: String,
    number: u32,
    discussion: String,
    body: String,
) -> Result<MergeRequestReview, ForgeError> {
    core.reply_to_discussion(Path::new(&project_path), number, &discussion, &body)
}

/// Marks a discussion of a merge request as done or opens it again.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn resolve_discussion(
    core: State<'_, Core>,
    project_path: String,
    number: u32,
    discussion: String,
    resolved: bool,
) -> Result<MergeRequestReview, ForgeError> {
    core.resolve_discussion(Path::new(&project_path), number, &discussion, resolved)
}

/// The members of the project whose name holds the search, to pick reviewers.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn merge_request_members(
    core: State<'_, Core>,
    project_path: String,
    search: String,
) -> Result<Vec<ForgeUser>, ForgeError> {
    core.merge_request_members(Path::new(&project_path), &search)
}

/// Makes these users the reviewers of a merge request.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn set_merge_request_reviewers(
    core: State<'_, Core>,
    project_path: String,
    number: u32,
    reviewers: Vec<String>,
) -> Result<MergeRequestReview, ForgeError> {
    core.set_merge_request_reviewers(Path::new(&project_path), number, &reviewers)
}

/// Approves a merge request with a comment and, if wanted, the draft.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn approve_merge_request(
    core: State<'_, Core>,
    project_path: String,
    number: u32,
    comment: String,
    resolve: bool,
    with_draft: bool,
) -> Result<ApproveResult, ForgeError> {
    core.approve_merge_request(
        Path::new(&project_path),
        number,
        &comment,
        resolve,
        with_draft,
    )
}

/// Takes the user's approve of a merge request back.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn unapprove_merge_request(
    core: State<'_, Core>,
    project_path: String,
    number: u32,
) -> Result<MergeRequestReview, ForgeError> {
    core.unapprove_merge_request(Path::new(&project_path), number)
}

/// Where Jira is, to link tickets.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn jira_address(core: State<'_, Core>) -> Option<String> {
    core.jira_address()
}

/// Sets where Jira is; an empty text forgets it.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn set_jira_address(core: State<'_, Core>, address: String) {
    core.set_jira_address(&address);
}

/// The earlier sessions of the project folder that can be taken up again, the most recent
/// first.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn list_resumable_sessions(
    core: State<'_, Core>,
    project_path: String,
    account: Option<String>,
) -> Vec<ResumableSession> {
    core.resumable_sessions_on(account.as_deref(), Path::new(&project_path))
}

/// All accounts, `main` first.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn list_accounts(core: State<'_, Core>) -> Vec<Account> {
    core.accounts()
}

/// Adds an account with this name for a config folder of Claude Code.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn add_account(
    core: State<'_, Core>,
    name: String,
    path: String,
) -> Result<Account, AccountError> {
    core.add_account(&name, Path::new(&path))
}

/// Takes the account out of Tower. Its folder is not touched.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn remove_account(core: State<'_, Core>, name: String) -> Result<(), AccountError> {
    core.remove_account(&name)
}

/// All sessions, in the order they were opened.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn list_sessions(core: State<'_, Core>) -> Vec<Session> {
    core.sessions()
}

/// Opens a session that begins empty in the project folder, on the given account and with the
/// chosen model. Without an account it runs on the account of Claude Code's own folder,
/// without a model Claude Code's settings decide.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn start_fresh_session(
    core: State<'_, Core>,
    project_path: String,
    account: Option<String>,
    model: Option<String>,
) -> Session {
    core.start_fresh_session_on(
        account.as_deref(),
        Path::new(&project_path),
        model.as_deref(),
    )
}

/// Opens an earlier session of the project folder on the given account, with its
/// conversation so far.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn resume_session(
    core: State<'_, Core>,
    project_path: String,
    account: Option<String>,
    session_id: String,
    title: String,
) -> Session {
    core.resume_session_on(
        account.as_deref(),
        Path::new(&project_path),
        &session_id,
        &title,
    )
}

/// The conversation of a session, or `None` if Tower has no such session.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_conversation(
    core: State<'_, Core>,
    events: State<'_, Arc<PacedEvents>>,
    session_id: String,
) -> Option<Vec<Entry>> {
    events.show(&session_id);
    core.conversation(&session_id)
}

/// The commands the session takes when a message starts with `/`.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_slash_commands(core: State<'_, Core>, session_id: String) -> Vec<SlashCommand> {
    core.slash_commands(&session_id)
}

/// Runs a command of Tower's own, named without its slash. Says what became of it.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn run_tower_command(core: State<'_, Core>, name: String) -> CommandOutcome {
    core.run_tower_command(&name)
        .unwrap_or(CommandOutcome::Failed)
}

/// Gives the session a name of the user's; a blank one brings Claude Code's title back.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn rename_session(
    core: State<'_, Core>,
    session_id: String,
    name: String,
) -> Result<Session, SessionError> {
    core.rename_session(&session_id, &name)
}

/// Pins the session before the others of its project, or takes the pin away.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn pin_session(
    core: State<'_, Core>,
    session_id: String,
    pinned: bool,
) -> Result<Session, SessionError> {
    core.pin_session(&session_id, pinned)
}

/// Mutes the session, so it does not ask for attention, or lets it ask again.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn mute_session(
    core: State<'_, Core>,
    session_id: String,
    muted: bool,
) -> Result<Session, SessionError> {
    core.mute_session(&session_id, muted)
}

/// Hands the session to a real terminal, where Claude Code runs `command` first.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn open_terminal(
    core: State<'_, Core>,
    session_id: String,
    command: Option<String>,
    rows: u16,
    columns: u16,
) -> Result<Session, SessionError> {
    core.open_terminal(
        &session_id,
        command.as_deref(),
        TerminalSize { rows, columns },
    )
}

/// Hands the terminal of the session what the user typed.
// Not `async`: on several threads, keys typed quickly could change places.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command]
#[specta::specta]
pub fn write_terminal(
    core: State<'_, Core>,
    session_id: String,
    input: String,
) -> Result<(), SessionError> {
    core.write_terminal(&session_id, input.as_bytes())
}

/// Tells the terminal of the session the new size of its screen.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command]
#[specta::specta]
pub fn resize_terminal(
    core: State<'_, Core>,
    session_id: String,
    rows: u16,
    columns: u16,
) -> Result<(), SessionError> {
    core.resize_terminal(&session_id, TerminalSize { rows, columns })
}

/// Takes the session back from its terminal.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn close_terminal(core: State<'_, Core>, session_id: String) -> Result<Session, SessionError> {
    core.close_terminal(&session_id)
}

/// How much memory Tower uses right now, in megabytes. `None` if the system does not say.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_memory(core: State<'_, Core>) -> Option<u32> {
    core.memory_megabytes(std::process::id())
}

/// A file's text for looking at it. A relative path is taken from the project folder.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_file(core: State<'_, Core>, path: String, project_path: Option<String>) -> FileView {
    core.file_view(project_path.as_deref().map(Path::new), &path)
}

/// A picture a document shows, as a `data:` URL. A relative path is taken from the folder the
/// document lies in. `None` if there is no such picture to show.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_file_image(
    core: State<'_, Core>,
    path: String,
    document_path: Option<String>,
) -> Option<String> {
    core.file_image(document_path.as_deref().map(Path::new), &path)
}

/// Whether there is a newer Tower than this one (spec 0002, U1 and U7). `None` if that
/// cannot be found out. Runs beside everything else; nothing waits for it.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn check_for_update(core: State<'_, Core>) -> Option<tower_core::update_check::UpdateState> {
    core.update_state()
}

/// Whether the plugins of Claude Code are up to date (spec 0020). `None` if none are
/// installed. Runs beside the start; nothing waits for it.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn check_plugin_updates(
    core: State<'_, Core>,
) -> Option<tower_core::plugin_updates::PluginCheck> {
    core.plugin_updates()
}

/// The tools in the hooks of Claude Code, each with its version (spec 0046). Runs beside
/// everything else: every tool is asked for its version.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn hook_tools(core: State<'_, Core>) -> Vec<tower_core::hook_tools::HookTool> {
    core.hook_tools()
}

/// Keeps the repository at GitHub a tool of the hooks comes from; an empty text forgets it.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn set_hook_tool_repository(
    core: State<'_, Core>,
    tool: String,
    repository: String,
) -> Result<(), tower_core::hook_sources::HookSourceError> {
    core.set_hook_tool_repository(&tool, &repository)
}

/// Whether there is a newer Claude Code than the installed one (spec 0041). `None` if that
/// cannot be found out. Runs beside the start; nothing waits for it.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn check_claude_update(
    core: State<'_, Core>,
) -> Option<tower_core::claude_update::ClaudeUpdateState> {
    core.claude_update_state()
}

/// Lets Claude Code update itself and says how that ended (spec 0041). Takes as long as the
/// update does; nothing waits for it.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn update_claude_code(core: State<'_, Core>) -> tower_core::claude_update::ClaudeUpdateOutcome {
    core.update_claude_code()
}

/// Opens an address on the web in the user's browser, and the file of a `file://` address in
/// the program the desktop has for it. Says whether that worked; nothing else is opened, and
/// no file that is a program.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn open_link(core: State<'_, Core>, address: String) -> bool {
    core.open_link(&address).is_ok()
}

/// Opens a page a session wrote (an `.htm` or `.html` file) in the user's browser. Says
/// whether that worked; any other file is not opened.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn open_page(core: State<'_, Core>, path: String) -> bool {
    core.open_page(&path).is_ok()
}

/// Those of the names from the text of an answer that are a page or a PDF and there as a
/// file (spec 0042). A name without a root is looked for in the folder.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn find_text_documents(
    core: State<'_, Core>,
    folder: Option<String>,
    names: Vec<String>,
) -> Vec<tower_core::text_documents::TextDocument> {
    core.text_documents(folder.as_deref().map(Path::new), &names)
}

/// The browsers and profiles a link can open in, and what is set.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn link_setup(core: State<'_, Core>) -> LinkSetup {
    core.link_setup()
}

/// Sets the browser and the profiles links open in.
#[tauri::command(async)]
#[specta::specta]
#[allow(clippy::needless_pass_by_value)]
pub fn set_links(core: State<'_, Core>, settings: LinkSettings) -> Result<(), LinkSettingsError> {
    core.set_links(settings)
}

/// What a session changed, oldest first.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_session_timeline(core: State<'_, Core>, session_id: String) -> Vec<TimelineEntry> {
    core.session_timeline(&session_id)
}

/// What all sessions of all projects changed, oldest first.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_global_timeline(core: State<'_, Core>) -> Vec<TimelineEntry> {
    core.global_timeline()
}

/// Looks for the text in the sessions of all projects, the most recently active first. With
/// `with_tools` the tool calls are searched, too.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn search_sessions(core: State<'_, Core>, text: String, with_tools: bool) -> SearchResult {
    core.search(&text, with_tools)
}

/// What all sessions of a project changed, oldest first.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_project_timeline(core: State<'_, Core>, project_path: String) -> Vec<TimelineEntry> {
    core.project_timeline(Path::new(&project_path))
}

/// The Git stashes of a project, the newest first.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn list_stashes(core: State<'_, Core>, project_path: String) -> Vec<Stash> {
    core.stashes(Path::new(&project_path))
}

/// What a stash of a project contains, or `None` if there is no such stash.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_stash(core: State<'_, Core>, project_path: String, index: u32) -> Option<StashContent> {
    core.stash_content(Path::new(&project_path), index)
}

/// The branches and tags of a project. `None` if it is in no repository or Git is missing.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn git_refs(core: State<'_, Core>, project_path: String) -> Option<GitRefs> {
    core.git_refs(Path::new(&project_path))
}

/// How far what is checked out in a project is from its remotes: what to pull and to push.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn git_distance(core: State<'_, Core>, project_path: String) -> RemoteDistance {
    core.git_distance(Path::new(&project_path))
}

/// Fetches all remotes of a project. Takes as long as the net does.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn git_fetch(core: State<'_, Core>, project_path: String) -> Result<Fetched, RemoteError> {
    core.git_fetch(Path::new(&project_path))
}

/// Moves a local branch forward to what it follows on its remote, or changes nothing.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn git_pull(
    core: State<'_, Core>,
    project_path: String,
    branch: String,
) -> Result<Pulled, RemoteError> {
    core.git_pull(Path::new(&project_path), &branch)
}

/// Checks out a branch, given by its id. A branch of a remote gets a local one that follows it.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn git_checkout(
    core: State<'_, Core>,
    project_path: String,
    id: String,
) -> Result<CheckedOut, RemoteError> {
    core.git_checkout(Path::new(&project_path), &id)
}

/// What a push of the branch would do. `remote` is the user's choice for a new branch.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn git_push_preview(
    core: State<'_, Core>,
    project_path: String,
    branch: String,
    remote: Option<String>,
) -> Result<PushPreview, RemoteError> {
    core.git_push_preview(Path::new(&project_path), &branch, remote.as_deref())
}

/// Pushes a branch, if it still stands at the commit the user was shown.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn git_push(
    core: State<'_, Core>,
    project_path: String,
    branch: String,
    remote: String,
    commit: String,
) -> Result<Pushed, RemoteError> {
    core.git_push(Path::new(&project_path), &branch, &remote, &commit)
}

/// Stops the fetch, pull or push under way in a project.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn git_cancel(core: State<'_, Core>, project_path: String) {
    core.git_cancel(Path::new(&project_path));
}

/// The next commits of a project's history, narrowed by the filter.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn git_log_page(
    core: State<'_, Core>,
    project_path: String,
    filter: GitLogFilter,
    skip: u32,
    count: u32,
    open: Vec<Option<Lane>>,
) -> Option<GitLogPage> {
    core.git_log_page(Path::new(&project_path), &filter, skip, count, open)
}

/// Everyone who wrote commits in a project, led by the user.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn git_authors(core: State<'_, Core>, project_path: String) -> Vec<GitAuthor> {
    core.git_authors(Path::new(&project_path))
}

/// Files and folders of a project whose path holds the text.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn git_paths(core: State<'_, Core>, project_path: String, text: String) -> Vec<String> {
    core.git_paths(Path::new(&project_path), &text)
}

/// A commit with the files it changed.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn git_commit(core: State<'_, Core>, project_path: String, id: String) -> Option<CommitDetail> {
    core.git_commit(Path::new(&project_path), &id)
}

/// The files that differ from before the oldest commit to the newest one.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn git_range(
    core: State<'_, Core>,
    project_path: String,
    oldest: String,
    newest: String,
) -> Option<Vec<CommitFile>> {
    core.git_range(Path::new(&project_path), &oldest, &newest)
}

/// How one of these files differs. `root` is the folder the repository starts at.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn git_commit_diff(
    core: State<'_, Core>,
    project_path: String,
    root: String,
    oldest: String,
    newest: String,
    path: String,
    before: Option<String>,
) -> Option<FileDiff> {
    core.git_commit_diff(
        Path::new(&project_path),
        Path::new(&root),
        (&oldest, &newest),
        (&path, before.as_deref()),
    )
}

/// The files a session read, created, changed or deleted, with what Git says about each.
/// `None` if Tower has no such session.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_session_files(core: State<'_, Core>, session_id: String) -> Option<SessionFiles> {
    core.session_files(&session_id)
}

/// What lies in some folders of the session's project, each named from its folder on (spec
/// 0028). `None` if Tower has no such session.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_project_tree(
    core: State<'_, Core>,
    session_id: String,
    paths: Vec<String>,
    with_ignored: bool,
) -> Option<ProjectTree> {
    core.project_tree(&session_id, &paths, with_ignored)
}

/// Watches the project folder of the session and these folders of its tree, and nothing else
/// (spec 0043). Without a session nothing is watched any more. A change is told with the
/// event `project-files-changed`.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn watch_project_folders(
    core: State<'_, Core>,
    session_id: Option<String>,
    paths: Vec<String>,
) {
    core.watch_project_folders(session_id.as_deref(), &paths);
}

/// Opens a file in the editor (spec 0044). A relative path is taken from `base`. How it
/// stands from then on is told with the event `edited-file-changed`.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn open_for_editing(core: State<'_, Core>, base: Option<String>, path: String) -> OpenedFile {
    core.open_for_editing(base.as_deref().map(Path::new), &path)
}

/// The user typed: `text` is all of the file now, typed on the text with this `generation`.
/// `revision` counts on with each change.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn edit_file(
    core: State<'_, Core>,
    path: String,
    generation: u32,
    revision: u32,
    text: String,
) {
    core.edit_file(Path::new(&path), generation, revision, text);
}

/// Saves a file of the editor now instead of in a moment.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn save_edited_file(core: State<'_, Core>, path: String) {
    core.save_edited_file(Path::new(&path));
}

/// The editor of the file is closed; it is saved before.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn close_edited_file(core: State<'_, Core>, path: String) {
    core.close_edited_file(Path::new(&path));
}

/// Both texts of a conflict brought together, with the places that need a choice. `None` if
/// there is another conflict by now, or none.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_edit_conflict(
    core: State<'_, Core>,
    path: String,
    number: u32,
) -> Option<Vec<MergePart>> {
    core.edit_conflict(Path::new(&path), number)
}

/// The user decided a conflict between their text and what someone else wrote.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn decide_edit_conflict(
    core: State<'_, Core>,
    path: String,
    number: u32,
    decision: EditDecision,
) -> Result<(), EditDecisionError> {
    core.decide_edit_conflict(Path::new(&path), number, &decision)
}

/// Takes the last decision in a conflict back.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn take_back_edit_decision(
    core: State<'_, Core>,
    path: String,
) -> Result<(), EditDecisionError> {
    core.take_back_edit_decision(Path::new(&path))
}

/// Looks for files of the session's project by name; without a text those the session touched.
/// `None` if another search was started in the meantime.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn find_project_files(
    core: State<'_, Core>,
    session_id: String,
    text: String,
    with_ignored: bool,
) -> Option<FoundFiles> {
    core.find_project_files(&session_id, &text, with_ignored)
}

/// Looks for a text in the files of the session's project. `None` if another search was
/// started in the meantime.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn find_project_text(
    core: State<'_, Core>,
    session_id: String,
    text: String,
    with_ignored: bool,
) -> Option<FoundLines> {
    core.find_project_text(&session_id, &text, with_ignored)
}

/// Ends the search through the files of a project that runs.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn cancel_project_search(core: State<'_, Core>) {
    core.cancel_project_search();
}

/// What a session and its subagents searched and fetched on the web, downloaded and made of
/// it (spec 0029). `None` if Tower has no such session.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_session_sources(core: State<'_, Core>, session_id: String) -> Option<SessionSources> {
    core.session_sources(&session_id)
}

/// What Claude got from a search or fetch of the session or one of its subagents. `None` if
/// there is no such call.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_received_from_web(
    core: State<'_, Core>,
    session_id: String,
    tool_id: String,
) -> Option<String> {
    core.received_from_web(&session_id, &tool_id)
}

/// Opens the folder a file of the session's sources lies in. `false` if that did not work.
/// Opens a terminal of the desktop in the folder of a project. `false` if it cannot.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn open_project_terminal(core: State<'_, Core>, path: String) -> bool {
    core.open_project_terminal(Path::new(&path)).is_ok()
}

#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn open_source_folder(core: State<'_, Core>, session_id: String, path: String) -> bool {
    core.open_source_folder(&session_id, &path).is_ok()
}

/// Asks with the system's dialog where to save a copy of a file of the session's sources,
/// beginning in the folder of the session, and writes it there. `Some(false)` if the user cancels, `None` if it could not be written.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn save_source_copy(
    app: AppHandle,
    core: State<'_, Core>,
    session_id: String,
    path: String,
) -> Option<bool> {
    let file = Path::new(&path);
    let name = file.file_name().unwrap_or_default().to_string_lossy();
    let beside = core.session_folder(&session_id)?.join(name.as_ref());
    let Some(target) = ask_where_to_save(&app, &beside, &name) else {
        return Some(false);
    };

    core.save_source_copy(&session_id, &path, &target)
        .ok()
        .map(|()| true)
}

/// What each open session of a project folder has been doing: when it was last active and
/// how many files it changed.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_session_activity(core: State<'_, Core>, project_path: String) -> Vec<SessionActivity> {
    core.session_activity(Path::new(&project_path))
}

/// Where every open session was left, the one active last first.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_recent_sessions(core: State<'_, Core>) -> Vec<RecentSession> {
    core.recent_sessions()
}

/// How a file of a session differs from the last commit, or `None` if Git cannot say.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_file_diff(
    core: State<'_, Core>,
    session_id: String,
    path: String,
    since_branch: bool,
) -> Option<FileDiff> {
    core.session_file_diff(&session_id, &path, since_branch)
}

/// Puts a file of a session back to the state of the last commit.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn discard_file_change(
    core: State<'_, Core>,
    session_id: String,
    path: String,
) -> Result<(), DiscardError> {
    core.discard_file_change(&session_id, &path)
}

/// The sessions that wrote to files another session in the same folder wrote to as well.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_file_conflicts(core: State<'_, Core>) -> Vec<SessionConflict> {
    core.file_conflicts()
}

/// How much of each account's limits is used right now, as far as it is known.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_usage(core: State<'_, Core>) -> Vec<AccountUsage> {
    core.usage(now_seconds())
}

/// Asks Claude Code how much of the account's limits is used right now and gives what is
/// known about the account after that.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn refresh_usage(core: State<'_, Core>, account: String) -> Result<AccountUsage, UsageError> {
    core.refresh_usage(&account, now_seconds())
}

/// What fills the context of a session, as Claude Code tells it with `/context` (spec 0040).
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn session_context(
    core: State<'_, Core>,
    session_id: String,
) -> Result<ContextUsage, ContextError> {
    core.session_context(&session_id)
}

/// What time it is, in seconds since 1970 (UTC). A clock that is set before 1970 or after
/// 2106 counts as 1970.
pub fn now_seconds() -> u32 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .ok()
        .and_then(|since| u32::try_from(since.as_secs()).ok())
        .unwrap_or(0)
}

/// One tool call of a session with all of its input and output, or `None` if it is not known.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_tool_call(
    core: State<'_, Core>,
    session_id: String,
    tool_id: String,
) -> Option<ToolCall> {
    core.tool_call(&session_id, &tool_id)
}

/// What one agent of the workflow a tool call of a session started did, or `None` if that
/// is not known.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_workflow_steps(
    core: State<'_, Core>,
    session_id: String,
    tool_id: String,
    agent_id: String,
) -> Option<Vec<Step>> {
    core.workflow_steps(&session_id, &tool_id, &agent_id)
}

/// The picture a tool call of a session read or wrote, or `None` if it is about none.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_tool_picture(
    core: State<'_, Core>,
    session_id: String,
    tool_id: String,
) -> Option<ToolPicture> {
    core.tool_picture(&session_id, &tool_id)
}

/// An image the user sent along with a message of the session, or one that waits to go, as
/// a `data:` URL. `None` if the session has no image with this id.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_message_image(
    core: State<'_, Core>,
    session_id: String,
    image_id: String,
) -> Option<String> {
    core.message_image(&session_id, &image_id)
}

/// The path of a file that holds an image of a message, to look at it in the viewer. `None`
/// if the session has no image with this id or it cannot be written.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn message_image_file(
    core: State<'_, Core>,
    session_id: String,
    image_id: String,
) -> Option<String> {
    core.message_image_file(&session_id, &image_id)
        .map(|file| file.to_string_lossy().into_owned())
}

/// Sends a message to the session.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn send_message(
    core: State<'_, Core>,
    session_id: String,
    text: String,
) -> Result<(), SessionError> {
    core.send_message(&session_id, &text)
}

/// Changes how much the session does without asking.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn set_permission_mode(
    core: State<'_, Core>,
    session_id: String,
    mode: PermissionMode,
) -> Result<Session, SessionError> {
    core.set_permission_mode(&session_id, mode)
}

/// Changes the session to the permission mode that follows its own.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn next_permission_mode(
    core: State<'_, Core>,
    session_id: String,
) -> Result<Session, SessionError> {
    core.next_permission_mode(&session_id)
}

/// Stops the turn a session is working on.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn stop_turn(core: State<'_, Core>, session_id: String) -> Result<(), SessionError> {
    core.stop_turn(&session_id)
}

/// Takes back a message that waits for the end of the turn, if it still waits.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn withdraw_queued(
    core: State<'_, Core>,
    session_id: String,
    index: u32,
    shown: String,
) -> Result<(), SessionError> {
    core.withdraw_queued(&session_id, index as usize, &shown)
}

/// Puts a message that waits for the end of the turn to another place in the line, if it
/// still waits. `to` counts in the line without it.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn move_queued(
    core: State<'_, Core>,
    session_id: String,
    index: u32,
    shown: String,
    to: u32,
) -> Result<(), SessionError> {
    core.move_queued(&session_id, index as usize, &shown, to as usize)
}

/// The user edits a message that waits for the end of the turn, if it still waits, and gets
/// all of it. It is not sent meanwhile, nor are those behind it.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn edit_queued(
    core: State<'_, Core>,
    session_id: String,
    index: u32,
    shown: String,
) -> Result<Option<Outgoing>, SessionError> {
    core.edit_queued(&session_id, index as usize, &shown)
}

/// Puts what the user made of the message that is being edited in its place.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn save_queued(
    core: State<'_, Core>,
    session_id: String,
    message: Outgoing,
) -> Result<(), SendError> {
    core.save_queued(&session_id, message)
}

/// Gives up editing a message that waits: it stays as it was.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn leave_queued(core: State<'_, Core>, session_id: String) -> Result<(), SessionError> {
    core.leave_queued(&session_id)
}

/// Stops one subagent or shell that runs beside the turn of a session.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn stop_task(
    core: State<'_, Core>,
    session_id: String,
    task_id: String,
) -> Result<(), SessionError> {
    core.stop_task(&session_id, &task_id)
}

/// Takes one piece of work off a session without asking Claude Code, for work it no longer
/// knows.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn forget_task(
    core: State<'_, Core>,
    session_id: String,
    task_id: String,
) -> Result<(), SessionError> {
    core.forget_task(&session_id, &task_id)
}

/// Answers a request for a permission.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn decide_permission(
    core: State<'_, Core>,
    session_id: String,
    request_id: String,
    allow: bool,
) -> Result<(), SessionError> {
    core.decide_permission(&session_id, &request_id, allow)
}

/// Answers Claude's questions: per question what the user picked, in their order.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn answer_questions(
    core: State<'_, Core>,
    session_id: String,
    request_id: String,
    picked: Vec<Vec<String>>,
) -> Result<(), SessionError> {
    core.answer_questions(&session_id, &request_id, &picked)
}

/// Closes the session. If Claude is working in it, only with `even_at_work`.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn close_session(
    core: State<'_, Core>,
    session_id: String,
    even_at_work: bool,
) -> Result<(), SessionError> {
    core.close_session(&session_id, even_at_work)
}

/// Quits Tower, also if sessions are at work: the user has confirmed it.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command]
#[specta::specta]
pub fn quit(app: tauri::AppHandle) {
    app.exit(0);
}

// Tower draws its own title bar, in the colours of its theme (the window has no frame of the
// desktop). These commands do what the frame's bar would do. A window that is gone cannot be
// moved or closed: such an error has nobody to tell.

/// Lets the user move the window: called when the mouse goes down on the title bar.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command]
#[specta::specta]
pub fn window_start_drag(window: tauri::Window) {
    let _ = window.start_dragging();
}

#[allow(clippy::needless_pass_by_value)]
#[tauri::command]
#[specta::specta]
pub fn window_minimize(window: tauri::Window) {
    let _ = window.minimize();
}

/// Makes the window as large as the screen, or as it was before.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command]
#[specta::specta]
pub fn window_toggle_maximize(window: tauri::Window) {
    if window.is_maximized().unwrap_or(false) {
        let _ = window.unmaximize();
    } else {
        let _ = window.maximize();
    }
}

/// Asks to close the window, like the frame's button would: if sessions are at work, the
/// user is asked first.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command]
#[specta::specta]
pub fn window_close(window: tauri::Window) {
    let _ = window.close();
}

/// Shows all the window holds larger: `factor` 1.0 is the size the UI is drawn for. The UI
/// offers a few steps (spec 0018); whatever else arrives is brought into that range.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command]
#[specta::specta]
pub fn window_set_zoom(window: tauri::WebviewWindow, factor: f64) {
    let _ = window.set_zoom(zoom_in_range(factor));
}

/// The scale the window takes for a wished one: between the drawn size and twice of it.
fn zoom_in_range(factor: f64) -> f64 {
    if factor.is_finite() {
        factor.clamp(1.0, 2.0)
    } else {
        1.0
    }
}

/// Sends a message as the composer put it together: with images (then the text can be
/// blank), or with a large pasted text that the conversation shows as a placeholder.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn send_composed_message(
    core: State<'_, Core>,
    session_id: String,
    message: Outgoing,
) -> Result<(), SendError> {
    core.send_composed_message(&session_id, message)
}

/// Says whether an image of this kind and size can be added to a message that already has
/// `already` images.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command]
#[specta::specta]
pub fn check_image(
    core: State<'_, Core>,
    media_type: String,
    bytes: u32,
    already: u32,
) -> Result<(), AttachmentError> {
    core.check_image(&media_type, bytes, already)
}

/// The text that mentions the files in a message to a session of the project.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command]
#[specta::specta]
pub fn mention_files(core: State<'_, Core>, project_path: String, paths: Vec<String>) -> String {
    core.mention_files(Path::new(&project_path), &paths)
}

/// Opens the microphone for a dictation.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn start_dictation(core: State<'_, Core>) -> Result<(), DictationError> {
    core.start_dictation()
}

/// Closes the microphone and answers what was said, once it is recognized.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn stop_dictation(
    core: State<'_, Core>,
    held_milliseconds: u32,
) -> Result<Dictated, DictationError> {
    core.stop_dictation(Duration::from_millis(held_milliseconds.into()))
}

/// Gives up the dictation that is under way, if there is one.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn cancel_dictation(core: State<'_, Core>) {
    core.cancel_dictation();
}

/// What dictation has and what it lacks.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_dictation_setup(core: State<'_, Core>) -> Result<DictationSetup, DictationError> {
    core.dictation_setup()
}

/// Loads a speech model from the net, recognizes with it from then on and answers then. The progress comes as
/// the event `dictation-model-progress`.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_speech_model(core: State<'_, Core>, model: SpeechModel) -> Result<(), ModelError> {
    core.load_speech_model(model)
}

/// Every language server Tower knows, with what the user set and what is on the disk
/// (spec 0035).
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn language_servers(core: State<'_, Core>) -> Vec<LanguageServerState> {
    core.language_servers()
}

/// Switches a language server on, loading its program first if it is not there, and
/// answers then. The progress comes as the event `language-server-progress`.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn enable_language_server(
    app: AppHandle,
    core: State<'_, Core>,
    kind: LanguageServerKind,
) -> Result<Vec<LanguageServerState>, InstallError> {
    core.enable_language_server(kind, &|percent| {
        let _ = app.emit(crate::events::LANGUAGE_SERVER_PROGRESS, percent);
    })
}

/// Switches a language server off. Its program stays on the disk.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn disable_language_server(
    core: State<'_, Core>,
    kind: LanguageServerKind,
) -> Result<Vec<LanguageServerState>, InstallError> {
    core.disable_language_server(kind)
}

/// Puts the program a language server needs on the computer, e.g. cargo for
/// rust-analyzer, and answers then. The progress comes as the event
/// `language-server-progress`; at 100 the installer runs.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn install_missing_program(
    app: AppHandle,
    core: State<'_, Core>,
    kind: LanguageServerKind,
) -> Result<Vec<LanguageServerState>, InstallError> {
    core.install_missing_program(kind, &|percent| {
        let _ = app.emit(crate::events::LANGUAGE_SERVER_PROGRESS, percent);
    })
}

/// Stops loading the program of a language server, if it is under way.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn cancel_language_server(core: State<'_, Core>) {
    core.cancel_language_server();
}

/// Removes the program of a language server and switches it off.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn remove_language_server(
    core: State<'_, Core>,
    kind: LanguageServerKind,
) -> Result<Vec<LanguageServerState>, InstallError> {
    core.remove_language_server(kind)
}

/// The colours of the names in a file of a project from its language server, or `null`
/// where highlight.js colours alone (spec 0035, F1).
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn code_tokens(core: State<'_, Core>, path: String) -> Option<Vec<CodeToken>> {
    core.code_tokens(&path)
}

/// Where the name at a place of a file is defined; lines and columns count from 0
/// (spec 0035, S1 to S5).
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn code_definitions(
    core: State<'_, Core>,
    path: String,
    line: u32,
    column: u32,
) -> Vec<CodePlace> {
    core.code_definitions(&path, line, column)
}

/// What could stand at a place of a file, whose text is `text`, saved or not.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn code_completions(
    core: State<'_, Core>,
    path: String,
    text: String,
    line: u32,
    column: u32,
) -> CodeCompletions {
    core.code_completions(&path, &text, line, column)
}

/// More about a completion.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn code_completion_info(
    core: State<'_, Core>,
    path: String,
    raw: String,
) -> CodeCompletionInfo {
    core.code_completion_info(&path, &raw)
}

/// What is wrong in a file, whose text is `text`, saved or not; `null` if nobody can say.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn code_problems(
    core: State<'_, Core>,
    path: String,
    text: String,
) -> Option<Vec<CodeProblem>> {
    core.code_problems(&path, &text)
}

/// Whether a language server can say something about a file, and why not.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn code_support(core: State<'_, Core>, path: String) -> CodeSupport {
    core.code_support(&path)
}

/// The name at a place, if it can be renamed.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn code_name(
    core: State<'_, Core>,
    path: String,
    text: String,
    line: u32,
    column: u32,
) -> Result<Option<CodeName>, RenameError> {
    core.code_name(&path, &text, line, column)
}

/// What renaming a name changes in all files. Nothing is written yet.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn preview_rename(
    core: State<'_, Core>,
    path: String,
    line: u32,
    column: u32,
    new_name: String,
) -> Result<RenamePreview, RenameError> {
    core.preview_rename(&path, line, column, &new_name)
}

/// Carries out the rename that was looked at last.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn rename_code(core: State<'_, Core>, plan: u32) -> Result<(), RenameError> {
    core.rename_code(plan)
}

/// Undoes the last rename.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn undo_rename(core: State<'_, Core>) -> Result<(), RenameError> {
    core.undo_rename()
}

/// Stops loading the speech model, if it is under way.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn cancel_speech_model(core: State<'_, Core>) {
    core.cancel_speech_model();
}

/// Recognizes with this speech model from now on.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn choose_speech_model(core: State<'_, Core>, model: SpeechModel) -> Result<(), NotStored> {
    core.choose_speech_model(model)
}

/// Removes a speech model.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn remove_speech_model(core: State<'_, Core>, model: SpeechModel) -> Result<(), ModelError> {
    core.remove_speech_model(model)
}

/// Sets how long after the last dictation the speech model leaves the memory.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn set_dictation_release(core: State<'_, Core>, release: Release) -> Result<(), NotStored> {
    core.set_dictation_release(release)
}

/// Sets the language the user speaks when dictating.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn set_dictation_language(core: State<'_, Core>, language: Locale) -> Result<(), NotStored> {
    core.set_dictation_language(language)
}

/// What the user has reached in the game, or `null` for a new game.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn load_game_state(core: State<'_, Core>) -> Option<String> {
    core.game_state()
}

/// Keeps what the user has reached in the game.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn keep_game_state(core: State<'_, Core>, state: String) -> Result<(), GameError> {
    core.keep_game_state(&state)
}

/// The answers the user kept, the one kept last first.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command]
#[specta::specta]
pub fn list_favorites(core: State<'_, Core>) -> Vec<Favorite> {
    core.favorites()
}

/// Keeps an answer of a session and returns all favorites.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn add_favorite(
    core: State<'_, Core>,
    session_id: String,
    text: String,
) -> Result<Vec<Favorite>, FavoriteError> {
    core.add_favorite(&session_id, &text)
}

/// Removes an answer from the favorites and returns those that are left.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn remove_favorite(
    core: State<'_, Core>,
    session_id: String,
    text: String,
) -> Result<Vec<Favorite>, FavoriteError> {
    core.remove_favorite(&session_id, &text)
}

/// Says whether the session of a favorite can be shown, or why not.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn check_favorite(
    core: State<'_, Core>,
    project_path: String,
    account: String,
    session_id: String,
) -> Result<(), FavoriteError> {
    core.check_favorite(Path::new(&project_path), &account, &session_id)
}

/// The user's templates, in the order they were added.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command]
#[specta::specta]
pub fn list_templates(core: State<'_, Core>) -> Vec<Template> {
    core.templates()
}

/// Keeps the text as a template under the name and returns all templates.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn add_template(
    core: State<'_, Core>,
    name: String,
    text: String,
) -> Result<Vec<Template>, TemplateError> {
    core.add_template(&name, &text)
}

/// Gives the template another name and returns all templates.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn rename_template(
    core: State<'_, Core>,
    name: String,
    new_name: String,
) -> Result<Vec<Template>, TemplateError> {
    core.rename_template(&name, &new_name)
}

/// Removes the template and returns the ones that are left.
#[allow(clippy::needless_pass_by_value)]
#[tauri::command(async)]
#[specta::specta]
pub fn remove_template(
    core: State<'_, Core>,
    name: String,
) -> Result<Vec<Template>, TemplateError> {
    core.remove_template(&name)
}

#[cfg(test)]
mod tests {
    use super::zoom_in_range;

    #[test]
    fn keeps_a_zoom_of_the_offered_steps() {
        assert!((zoom_in_range(1.15) - 1.15).abs() < f64::EPSILON);
    }

    #[test]
    fn brings_a_zoom_outside_the_range_back_into_it() {
        assert!((zoom_in_range(0.2) - 1.0).abs() < f64::EPSILON);
        assert!((zoom_in_range(9.0) - 2.0).abs() < f64::EPSILON);
        assert!((zoom_in_range(f64::NAN) - 1.0).abs() < f64::EPSILON);
    }
}
