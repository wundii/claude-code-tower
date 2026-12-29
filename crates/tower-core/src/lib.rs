//! Tower's core: everything Tower does and knows (ADR 0002).
//!
//! Nothing in this crate knows a UI toolkit or Tauri. Nothing knows an operating system unless
//! its file name says so (`*_linux.rs`, ADR 0006). Everything that reaches outside (environment,
//! file system, processes) sits behind a trait.

pub mod accounts;
pub mod api;
pub mod audio_file;
pub mod audio_hint;
pub mod bash_changes;
pub mod browser;
pub mod claude_process;
pub mod claude_question;
pub mod claude_stream;
pub mod claude_update;
pub mod composer;
pub mod context_usage;
pub mod conversation;
pub mod dictation;
pub mod drawing_hint;
pub mod editing;
pub mod environment;
pub mod favorites;
pub mod file_system;
pub mod file_view;
pub mod folder_watch;
pub mod forge;
pub mod forge_auth;
pub mod forge_client;
pub mod forge_http;
pub mod forge_remote;
pub mod forge_secrets;
pub mod forge_tools;
pub mod game;
pub mod git_base;
pub mod git_branch;
pub mod git_changes;
pub mod git_commit;
pub mod git_graph;
pub mod git_log;
pub mod git_process;
pub mod git_refs;
pub mod git_remote;
pub mod git_stash;
pub mod github;
pub mod gitlab;
pub mod hook_sources;
pub mod hook_tools;
pub mod i18n;
pub mod language_servers;
pub mod links;
pub mod memory;
pub mod merge_requests;
mod mr_comments;
pub mod mr_diff;
mod mr_review_state;
pub mod pdf;
pub mod plugin_updates;
pub mod programs;
pub mod project;
pub mod project_files;
pub mod resume;
pub mod running_sessions;
pub mod session;
pub mod session_details;
pub mod session_files;
pub mod slash_commands;
pub mod sources;
pub mod stash_origin;
pub mod templates;
pub mod terminal;
pub mod text_documents;
pub mod theme;
pub mod timeline;
pub mod tool_picture;
pub mod tower_commands;
pub mod update_check;
pub mod usage;
pub mod usage_text;
pub mod wall_clock;
pub mod window_size;
pub mod workflow;
pub mod worktree;

mod core;
mod storage_location;

pub use crate::core::{Core, Outside, StartError};
