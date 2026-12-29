//! The picture a tool call read or wrote, for looking at it right in the conversation
//! (spec 0003, BW1 to BW10).
//!
//! An SVG is text, so the transcript has it as the call left it, and often as it was before.
//! Every other picture is shown as it is on the disk now.

use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;

use crate::file_system::FileSystem;
use crate::file_view::{self, FileView};
use crate::pdf;

/// The picture a tool call is about, as the line of the call knows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct PictureFile {
    /// The whole path of the file.
    pub path: String,
    /// The call wrote the picture. Otherwise it only read it.
    pub written: bool,
}

/// What there is to see of the picture of a tool call.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ToolPicture {
    Image {
        /// The picture as a `data:` URL the UI can draw.
        data: String,
        /// The kind of picture as people name it, like `PNG`.
        format: String,
    },
    /// The call changed the picture, and both versions are known.
    Changed {
        before: String,
        after: String,
        format: String,
    },
    /// There is no such file (any more).
    Missing,
    /// The file is there, but Tower cannot show it: it is too big or cannot be read.
    NotShown,
}

/// What a tool call handed over and what Claude Code recorded about it, as the transcript
/// has it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RecordedCall {
    pub input: Value,
    /// The text of the file before the call, if it was recorded.
    pub original: Option<String>,
}

/// The picture a tool call is about: the file of `Read`, `Write`, `Edit` or `MultiEdit`, if
/// its name says it is a picture or a PDF. The UI shows a PDF as a card (spec 0026).
pub(crate) fn of_call(tool: &str, input: &Value) -> Option<PictureFile> {
    let written = match tool {
        "Read" => false,
        "Write" | "Edit" | "MultiEdit" => true,
        _ => return None,
    };
    let path = input["file_path"].as_str()?;
    let whole = path.starts_with('/') && !path.chars().any(char::is_control);

    let file = Path::new(path);

    (whole && (file_view::is_picture(file) || pdf::is_pdf(file))).then(|| PictureFile {
        path: path.to_string(),
        written,
    })
}

/// The picture to show for a call. `recorded` is asked only for calls that wrote an SVG.
pub fn load(
    file_system: &dyn FileSystem,
    file: &PictureFile,
    recorded: impl FnOnce() -> Option<RecordedCall>,
) -> ToolPicture {
    if file.written
        && file_view::is_svg(Path::new(&file.path))
        && let Some(call) = recorded()
        && let Some(picture) = written_svg(file_system, &file.path, &call)
    {
        return picture;
    }

    match file_view::view(file_system, None, &file.path) {
        FileView::Image { data, format, .. } => ToolPicture::Image { data, format },
        FileView::Missing => ToolPicture::Missing,
        FileView::Text { .. }
        | FileView::Pdf { .. }
        | FileView::Audio { .. }
        | FileView::NotText => ToolPicture::NotShown,
    }
}

/// An SVG as the call left it, beside the version before if there was one. `None` if the
/// transcript does not say enough about it.
fn written_svg(
    file_system: &dyn FileSystem,
    path: &str,
    call: &RecordedCall,
) -> Option<ToolPicture> {
    let (before, after) = versions(call, || {
        file_system.read_text(Path::new(path)).ok().flatten()
    })?;
    let after = file_view::svg_url(&after);

    Some(match before {
        Some(before) if !before.trim().is_empty() => ToolPicture::Changed {
            before: file_view::svg_url(&before),
            after,
            format: "SVG".to_string(),
        },
        _ => ToolPicture::Image {
            data: after,
            format: "SVG".to_string(),
        },
    })
}

/// The text before the call, if there was one, and the text after it. Without a recorded
/// original the edits are taken back from the file as it is now, which works as long as
/// nothing else changed these places since.
fn versions(
    call: &RecordedCall,
    now: impl FnOnce() -> Option<String>,
) -> Option<(Option<String>, String)> {
    if let Some(content) = call.input["content"].as_str() {
        return Some((call.original.clone(), content.to_string()));
    }

    let edits = edits(&call.input)?;
    if let Some(original) = &call.original {
        let after = edits
            .iter()
            .try_fold(original.clone(), |text, edit| edit.apply(&text))?;

        return Some((Some(original.clone()), after));
    }

    let after = now()?;
    let before = edits
        .iter()
        .rev()
        .try_fold(after.clone(), |text, edit| edit.take_back(&text))?;

    Some((Some(before), after))
}

/// One replacement of `Edit` or `MultiEdit`.
struct Replacement<'a> {
    old: &'a str,
    new: &'a str,
    everywhere: bool,
}

impl<'a> Replacement<'a> {
    fn read(value: &'a Value) -> Option<Self> {
        Some(Self {
            old: value["old_string"].as_str()?,
            new: value["new_string"].as_str()?,
            everywhere: value["replace_all"] == true,
        })
    }

    fn apply(&self, text: &str) -> Option<String> {
        if self.old.is_empty() || !text.contains(self.old) {
            return None;
        }

        Some(if self.everywhere {
            text.replace(self.old, self.new)
        } else {
            text.replacen(self.old, self.new, 1)
        })
    }

    /// The text before the replacement, only if there is no doubt where it happened.
    fn take_back(&self, text: &str) -> Option<String> {
        let certain =
            !self.everywhere && !self.new.is_empty() && text.matches(self.new).count() == 1;

        certain.then(|| text.replacen(self.new, self.old, 1))
    }
}

fn edits(input: &Value) -> Option<Vec<Replacement<'_>>> {
    match input["edits"].as_array() {
        Some(edits) => edits.iter().map(Replacement::read).collect(),
        None => Some(vec![Replacement::read(input)?]),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::file_system::MemoryFileSystem;

    const LOGO: &str = "/work/logo.svg";

    fn written(path: &str) -> PictureFile {
        PictureFile {
            path: path.to_string(),
            written: true,
        }
    }

    fn call(input: Value, original: Option<&str>) -> RecordedCall {
        RecordedCall {
            input,
            original: original.map(str::to_string),
        }
    }

    fn files(svg: &str) -> MemoryFileSystem {
        let files = MemoryFileSystem::new();
        files.add_file(LOGO, svg);

        files
    }

    fn changed(before: &str, after: &str) -> ToolPicture {
        ToolPicture::Changed {
            before: file_view::svg_url(before),
            after: file_view::svg_url(after),
            format: "SVG".to_string(),
        }
    }

    fn drawn(svg: &str) -> ToolPicture {
        ToolPicture::Image {
            data: file_view::svg_url(svg),
            format: "SVG".to_string(),
        }
    }

    #[test]
    fn reading_and_writing_a_picture_names_it() {
        let input = json!({ "file_path": "/work/Bild.PNG" });

        let read = of_call("Read", &input);
        let wrote = of_call("Edit", &input);

        assert_eq!(
            read,
            Some(PictureFile {
                path: "/work/Bild.PNG".to_string(),
                written: false
            })
        );
        assert_eq!(wrote, Some(written("/work/Bild.PNG")));
    }

    #[test]
    fn other_tools_files_and_relative_paths_name_none() {
        assert_eq!(of_call("Bash", &json!({ "file_path": "/a.png" })), None);
        assert_eq!(of_call("Read", &json!({ "file_path": "/a.rs" })), None);
        assert_eq!(of_call("Read", &json!({ "file_path": "a.png" })), None);
        assert_eq!(of_call("Read", &json!({})), None);
    }

    #[test]
    fn a_picture_that_was_read_is_shown_from_the_disk() {
        let file = PictureFile {
            path: LOGO.to_string(),
            written: false,
        };

        let picture = load(&files("<svg>now</svg>"), &file, || {
            unreachable!("a read asks for no record")
        });

        assert_eq!(picture, drawn("<svg>now</svg>"));
    }

    #[test]
    fn an_edit_shows_before_and_after_from_the_recorded_original() {
        let edit = json!({ "file_path": LOGO, "old_string": "red", "new_string": "blue" });

        let picture = load(&files("<svg>later</svg>"), &written(LOGO), || {
            Some(call(edit, Some("<svg>red</svg>")))
        });

        assert_eq!(picture, changed("<svg>red</svg>", "<svg>blue</svg>"));
    }

    #[test]
    fn several_edits_are_applied_in_their_order() {
        let edit = json!({ "file_path": LOGO, "edits": [
            { "old_string": "red", "new_string": "blue" },
            { "old_string": "blue", "new_string": "green", "replace_all": true },
        ]});

        let picture = load(&files(""), &written(LOGO), || {
            Some(call(edit, Some("<svg>red blue</svg>")))
        });

        assert_eq!(
            picture,
            changed("<svg>red blue</svg>", "<svg>green green</svg>")
        );
    }

    #[test]
    fn without_an_original_the_edit_is_taken_back_from_the_file() {
        let edit = json!({ "file_path": LOGO, "old_string": "red", "new_string": "blue" });

        let picture = load(&files("<svg>blue</svg>"), &written(LOGO), || {
            Some(call(edit, None))
        });

        assert_eq!(picture, changed("<svg>red</svg>", "<svg>blue</svg>"));
    }

    #[test]
    fn an_edit_that_cannot_be_taken_back_shows_the_file_alone() {
        let edit = json!({ "file_path": LOGO, "old_string": "red", "new_string": "blue" });

        let picture = load(&files("<svg>blue blue</svg>"), &written(LOGO), || {
            Some(call(edit, None))
        });

        assert_eq!(picture, drawn("<svg>blue blue</svg>"));
    }

    #[test]
    fn a_new_svg_is_shown_as_it_was_written() {
        let write = json!({ "file_path": LOGO, "content": "<svg>new</svg>" });

        let picture = load(&MemoryFileSystem::new(), &written(LOGO), || {
            Some(call(write, None))
        });

        assert_eq!(picture, drawn("<svg>new</svg>"));
    }

    #[test]
    fn an_overwritten_svg_shows_what_was_there_before() {
        let write = json!({ "file_path": LOGO, "content": "<svg>new</svg>" });

        let picture = load(&MemoryFileSystem::new(), &written(LOGO), || {
            Some(call(write, Some("<svg>old</svg>")))
        });

        assert_eq!(picture, changed("<svg>old</svg>", "<svg>new</svg>"));
    }

    #[test]
    fn a_picture_that_is_gone_is_missing() {
        let picture = load(&MemoryFileSystem::new(), &written("/work/gone.png"), || {
            None
        });

        assert_eq!(picture, ToolPicture::Missing);
    }
}
