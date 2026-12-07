//! The interface between the core and whatever shows it (ADR 0002): plain data, defined here
//! once. The TypeScript types of the UI are generated from these types.

use serde::Serialize;
use specta::Type;

use crate::i18n::{Locale, Texts};
use crate::session_details::PermissionMode;
use crate::theme::Theme;

/// What the UI needs before it can draw anything: who Tower is, the texts in the user's
/// language and the colours.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AppShell {
    /// Tower's version, e.g. `0.1.0`.
    pub version: String,
    /// This Tower was built for working on Tower itself, not for use: its name says so.
    pub development: bool,
    /// The language the texts are in.
    pub locale: Locale,
    pub texts: Texts,
    pub theme: Theme,
    /// The permission modes a session can be changed to, in the order they are offered.
    pub permission_modes: Vec<PermissionMode>,
}
