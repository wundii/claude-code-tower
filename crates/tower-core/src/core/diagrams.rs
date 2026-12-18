//! Diagrams of answers that the user saves as SVG.

use std::fs;
use std::io;
use std::path::Path;

use super::Core;

/// What an SVG file begins with, unless the drawing has it already.
const XML_HEAD: &str = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n";

impl Core {
    /// Writes a drawn diagram as an SVG file.
    ///
    /// # Errors
    ///
    /// Fails if the file cannot be written.
    #[allow(clippy::unused_self)]
    pub fn save_diagram(&self, target: &Path, svg: &str) -> io::Result<()> {
        fs::write(target, svg_file(svg))
    }
}

/// The text of an SVG file with the drawing.
fn svg_file(svg: &str) -> String {
    if svg.trim_start().starts_with("<?xml") {
        svg.to_string()
    } else {
        format!("{XML_HEAD}{svg}\n")
    }
}

#[cfg(test)]
mod tests {
    use super::svg_file;

    #[test]
    fn an_svg_file_begins_with_the_xml_head_once() {
        assert_eq!(
            svg_file("<svg></svg>"),
            "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<svg></svg>\n"
        );
        assert_eq!(
            svg_file("<?xml version=\"1.0\"?><svg/>"),
            "<?xml version=\"1.0\"?><svg/>"
        );
    }
}
