//! The complete set of texts a user gets: every key has a wording.

use std::collections::BTreeMap;

use serde::Serialize;
use specta::Type;

use super::{Catalog, CatalogError, Locale, TextKey, embedded_catalog};

/// A wording for every [`TextKey`]. The core reads texts from it, and the UI receives it as a
/// map from the key's id to the wording.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct Texts(BTreeMap<TextKey, String>);

impl Texts {
    /// Takes each wording from the catalog and, where the catalog lacks one, from the
    /// reference catalog. A text neither has gets its id as wording, so the gap is visible.
    pub fn resolve(catalog: &Catalog, reference: &Catalog) -> Texts {
        let mut wordings = BTreeMap::new();

        for key in TextKey::ALL {
            let wording = catalog
                .wording(key)
                .or(reference.wording(key))
                .unwrap_or(key.id());
            wordings.insert(key, wording.to_string());
        }

        Texts(wordings)
    }

    /// The texts for a locale from the catalogs that ship with Tower.
    ///
    /// # Errors
    ///
    /// Fails if a shipped catalog is broken.
    pub fn embedded(locale: Locale) -> Result<Texts, CatalogError> {
        let catalog = embedded_catalog(locale)?;
        let reference = embedded_catalog(Locale::REFERENCE)?;

        Ok(Texts::resolve(&catalog, &reference))
    }

    /// The wording of a text.
    pub fn text(&self, key: TextKey) -> &str {
        // `resolve` fills every key, so the fallback never shows.
        self.0.get(&key).map_or(key.id(), String::as_str)
    }

    /// The wording with every `{name}` replaced by the value given for `name`.
    pub fn text_with(&self, key: TextKey, values: &[(&str, &str)]) -> String {
        let mut text = self.text(key).to_string();

        for (name, value) in values {
            text = text.replace(&format!("{{{name}}}"), value);
        }

        text
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn catalog(locale: Locale, source: &str) -> Catalog {
        Catalog::from_toml(locale, source).unwrap()
    }

    #[test]
    fn takes_the_wording_from_the_catalog() {
        let texts = Texts::resolve(
            &catalog(Locale::English, "[projects]\ntitle = \"Projects (en)\"\n"),
            &catalog(Locale::German, "[projects]\ntitle = \"Projekte (de)\"\n"),
        );

        assert_eq!(texts.text(TextKey::ProjectsTitle), "Projects (en)");
    }

    #[test]
    fn takes_the_wording_from_the_reference_if_the_catalog_lacks_it() {
        let texts = Texts::resolve(
            &catalog(Locale::English, ""),
            &catalog(Locale::German, "[projects]\ntitle = \"Projekte (de)\"\n"),
        );

        assert_eq!(texts.text(TextKey::ProjectsTitle), "Projekte (de)");
    }

    #[test]
    fn shows_the_id_if_no_catalog_has_the_text() {
        let texts = Texts::resolve(&catalog(Locale::English, ""), &catalog(Locale::German, ""));

        assert_eq!(texts.text(TextKey::ProjectsTitle), "projects.title");
    }

    #[test]
    fn replaces_placeholders() {
        let source = "[app]\nversion = \"Version {version} ({version})\"\n";
        let texts = Texts::resolve(
            &catalog(Locale::German, source),
            &catalog(Locale::German, ""),
        );

        let text = texts.text_with(TextKey::AppVersion, &[("version", "1.2.3")]);

        assert_eq!(text, "Version 1.2.3 (1.2.3)");
    }

    #[test]
    fn leaves_a_placeholder_without_a_value_as_it_is() {
        let source = "[app]\nversion = \"Version {version}\"\n";
        let texts = Texts::resolve(
            &catalog(Locale::German, source),
            &catalog(Locale::German, ""),
        );

        assert_eq!(
            texts.text_with(TextKey::AppVersion, &[]),
            "Version {version}"
        );
    }

    #[test]
    fn the_ui_gets_a_map_from_id_to_wording() {
        let texts = Texts::embedded(Locale::German).unwrap();

        let json = serde_json::to_value(&texts).unwrap();

        assert_eq!(json["app.name"], "Tower");
        assert_eq!(json.as_object().unwrap().len(), TextKey::ALL.len());
    }
}
