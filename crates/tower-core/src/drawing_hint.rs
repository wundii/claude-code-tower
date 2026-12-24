//! What Tower tells Claude about drawings (spec 0048): that it shows `svg` code blocks as
//! drawings, and in which colours they can be read there.

use crate::theme::{Color, ThemeColors};

/// The text Claude Code adds to its system prompt. The colours are those of the theme, so a
/// drawing fits what surrounds it.
pub fn drawing_hint(colors: &ThemeColors) -> String {
    let ground = colors.surface.ink.as_hex();
    let text = colors.text.normal.as_hex();
    let secondary = colors.text.muted.as_hex();
    let accents = [
        &colors.signal.working,
        &colors.feedback.error,
        &colors.signal.done,
        &colors.signal.your_turn,
    ]
    .map(Color::as_hex)
    .join(", ");

    format!(
        "This client renders fenced code blocks with the language `svg` as drawings inside \
         your answer. When the user asks for a sketch, floor plan or other free-form drawing, \
         put it in such a block instead of writing a file, unless they ask for a file. The \
         drawing is shown on a dark ground: begin with a background rectangle in {ground} that \
         covers the whole `viewBox`, and draw on it in light colours (lines and text {text}, \
         secondary lines {secondary}, accents {accents}). Use a `viewBox` in pixel-like units, \
         a `<title>` and generic font families. Use no scripts, external resources or \
         `foreignObject`. For flowcharts, sequence diagrams and the like, use `mermaid` blocks."
    )
}

#[cfg(test)]
mod tests {
    use super::drawing_hint;
    use crate::theme::default_theme;

    #[test]
    fn the_hint_names_the_block_and_the_colours_of_the_theme() {
        let colors = default_theme().unwrap().colors;

        let hint = drawing_hint(&colors);

        assert!(hint.contains("language `svg`"), "{hint}");
        assert!(
            hint.contains("background rectangle in #0e0717 that"),
            "{hint}"
        );
        assert!(hint.contains("lines and text #e9defa"), "{hint}");
        assert!(
            hint.contains("accents #29d3ff, #ff6f9f, #5cf2c8, #ffc94d"),
            "{hint}"
        );
    }
}
