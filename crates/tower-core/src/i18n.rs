//! Texts in the user's language (ADR 0009).
//!
//! Every text the user sees has a [`TextKey`]. A [`Catalog`] holds the wordings of one
//! [`Locale`] as they stand in its file; [`Texts`] is the complete set a user gets, with gaps
//! filled from the reference language. No code contains a text itself.

mod catalog;
mod environment_locale;
mod locale;
mod text_key;
mod texts;

pub use catalog::{Catalog, CatalogError, embedded_catalog};
pub use environment_locale::locale_from_environment;
pub use locale::Locale;
pub use text_key::TextKey;
pub use texts::Texts;
