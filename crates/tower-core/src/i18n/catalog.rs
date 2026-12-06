//! The wordings of one language, as they stand in its TOML file in `locales/`.

use std::collections::BTreeMap;
use std::fmt;

use super::{Locale, TextKey};

const GERMAN: &str = include_str!("../../locales/de.toml");
const ENGLISH: &str = include_str!("../../locales/en.toml");

/// All wordings of one locale, by the id of their [`TextKey`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Catalog {
    locale: Locale,
    wordings: BTreeMap<String, String>,
}

impl Catalog {
    /// Reads a catalog file. Tables nest as deep as they like; a text's id is the path to it,
    /// joined by dots (`[sessions.empty]` + `title` is `sessions.empty.title`).
    ///
    /// # Errors
    ///
    /// Fails if the source is not valid TOML or holds a value that is not a text.
    pub fn from_toml(locale: Locale, source: &str) -> Result<Catalog, CatalogError> {
        let table: toml::Table = source
            .parse()
            .map_err(|error: toml::de::Error| CatalogError::new(locale, error.to_string()))?;

        let mut wordings = BTreeMap::new();
        collect_wordings(locale, "", &table, &mut wordings)?;

        Ok(Catalog { locale, wordings })
    }

    pub fn locale(&self) -> Locale {
        self.locale
    }

    /// The wording of a text, or `None` if this catalog lacks it.
    pub fn wording(&self, key: TextKey) -> Option<&str> {
        self.wordings.get(key.id()).map(String::as_str)
    }

    /// The ids of all texts in this catalog, sorted.
    pub fn ids(&self) -> impl Iterator<Item = &str> {
        self.wordings.keys().map(String::as_str)
    }
}

/// The catalog that ships with Tower for a locale.
///
/// # Errors
///
/// Fails if the shipped file is broken. The tests rule that out.
pub fn embedded_catalog(locale: Locale) -> Result<Catalog, CatalogError> {
    let source = match locale {
        Locale::German => GERMAN,
        Locale::English => ENGLISH,
    };

    Catalog::from_toml(locale, source)
}

fn collect_wordings(
    locale: Locale,
    prefix: &str,
    table: &toml::Table,
    wordings: &mut BTreeMap<String, String>,
) -> Result<(), CatalogError> {
    for (name, value) in table {
        let id = if prefix.is_empty() {
            name.clone()
        } else {
            format!("{prefix}.{name}")
        };

        match value {
            toml::Value::String(wording) => {
                wordings.insert(id, wording.clone());
            }
            toml::Value::Table(inner) => collect_wordings(locale, &id, inner, wordings)?,
            _ => return Err(CatalogError::new(locale, format!("`{id}` is not a text"))),
        }
    }

    Ok(())
}

/// A catalog file that cannot be read.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CatalogError {
    locale: Locale,
    reason: String,
}

impl CatalogError {
    fn new(locale: Locale, reason: String) -> Self {
        Self { locale, reason }
    }
}

impl fmt::Display for CatalogError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            formatter,
            "catalog `{}` cannot be read: {}",
            self.locale.code(),
            self.reason
        )
    }
}

impl std::error::Error for CatalogError {}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use super::*;

    /// The `{name}` placeholders of a wording, sorted.
    fn placeholders(wording: &str) -> BTreeSet<String> {
        let mut found = BTreeSet::new();
        let mut rest = wording;

        while let Some(start) = rest.find('{') {
            let after = &rest[start + 1..];
            let Some(end) = after.find('}') else { break };
            found.insert(after[..end].to_string());
            rest = &after[end + 1..];
        }

        found
    }

    #[test]
    fn reads_wordings_from_nested_tables() {
        let source = "top = \"a\"\n[outer]\nname = \"b\"\n[outer.inner]\nname = \"c\"\n";

        let catalog = Catalog::from_toml(Locale::German, source).unwrap();

        let ids: Vec<&str> = catalog.ids().collect();
        assert_eq!(ids, ["outer.inner.name", "outer.name", "top"]);
    }

    #[test]
    fn finds_a_wording_by_its_key() {
        let catalog = Catalog::from_toml(Locale::German, "[app]\nname = \"Tower\"\n").unwrap();

        assert_eq!(catalog.wording(TextKey::AppName), Some("Tower"));
        assert_eq!(catalog.wording(TextKey::AppVersion), None);
    }

    #[test]
    fn rejects_broken_toml() {
        let error = Catalog::from_toml(Locale::English, "[app").unwrap_err();

        assert!(
            error
                .to_string()
                .starts_with("catalog `en` cannot be read: ")
        );
    }

    #[test]
    fn rejects_a_value_that_is_not_a_text() {
        let error = Catalog::from_toml(Locale::German, "[app]\ncount = 3\n").unwrap_err();

        assert_eq!(
            error.to_string(),
            "catalog `de` cannot be read: `app.count` is not a text"
        );
    }

    #[test]
    fn every_shipped_catalog_holds_exactly_the_known_keys() {
        let known: BTreeSet<&str> = TextKey::ALL.iter().map(|key| key.id()).collect();

        for locale in Locale::ALL {
            let catalog = embedded_catalog(locale).unwrap();
            let present: BTreeSet<&str> = catalog.ids().collect();

            assert_eq!(present, known, "catalog `{}`", locale.code());
        }
    }

    #[test]
    fn no_shipped_wording_is_empty() {
        for locale in Locale::ALL {
            let catalog = embedded_catalog(locale).unwrap();

            for key in TextKey::ALL {
                let wording = catalog.wording(key).unwrap();
                assert!(
                    !wording.trim().is_empty(),
                    "`{}` in `{}`",
                    key.id(),
                    locale.code()
                );
            }
        }
    }

    #[test]
    fn every_shipped_catalog_uses_the_same_placeholders() {
        let reference = embedded_catalog(Locale::REFERENCE).unwrap();

        for locale in Locale::ALL {
            let catalog = embedded_catalog(locale).unwrap();

            for key in TextKey::ALL {
                assert_eq!(
                    placeholders(catalog.wording(key).unwrap()),
                    placeholders(reference.wording(key).unwrap()),
                    "`{}` in `{}`",
                    key.id(),
                    locale.code()
                );
            }
        }
    }
}
