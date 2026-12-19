//! What a message can carry besides the text the user typed: images from the clipboard, and
//! mentions of files that were dragged onto the console.

use std::fmt::Write as _;
use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha1::{Digest, Sha1};
use specta::Type;

use crate::session::SessionError;

/// The largest image a message takes, in bytes. Written as base64 it stays below the five
/// megabytes the API takes for one image.
pub const MOST_IMAGE_BYTES: u32 = 3_700_000;
/// The most images one message takes.
pub const MOST_IMAGES: u32 = 10;
/// The kinds of images Claude Code takes.
const IMAGE_TYPES: [&str; 4] = ["image/png", "image/jpeg", "image/gif", "image/webp"];

/// An image that goes along with a message.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ImageAttachment {
    /// E.g. `image/png`.
    pub media_type: String,
    /// The bytes of the image as base64.
    pub data: String,
}

/// An image that went along with a message, kept so the user can look at it again. The UI
/// gets only its `id` and asks for the picture when it shows it: a conversation with many
/// images stays light.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct MessageImage {
    /// The same for the same picture, so a message that is sent keeps the id it had while it
    /// waited.
    pub id: String,
    /// Only the core holds the picture itself.
    #[serde(skip)]
    pub image: ImageAttachment,
}

impl MessageImage {
    pub fn of(image: &ImageAttachment) -> Self {
        let digest = Sha1::new()
            .chain_update(image.media_type.as_bytes())
            .chain_update(image.data.as_bytes())
            .finalize();
        let id = digest.iter().take(8).fold(String::new(), |mut id, byte| {
            let _ = write!(id, "{byte:02x}");
            id
        });

        Self {
            id,
            image: image.clone(),
        }
    }

    /// The picture as a `data:` URL the UI can draw.
    pub fn data_url(&self) -> String {
        format!("data:{};base64,{}", self.image.media_type, self.image.data)
    }

    /// The name of a file that holds the picture: its id and the ending of its kind.
    pub fn file_name(&self) -> String {
        let ending = match self.image.media_type.as_str() {
            "image/jpeg" => "jpg",
            "image/gif" => "gif",
            "image/webp" => "webp",
            _ => "png",
        };
        format!("{}.{ending}", self.id)
    }

    /// The bytes of the picture, or `None` if its data is no base64.
    pub fn bytes(&self) -> Option<Vec<u8>> {
        decoded(&self.image.data)
    }
}

/// Why an image cannot go along with a message.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum AttachmentError {
    /// Claude Code takes no images of this kind.
    NotAnImage,
    /// The image has more than `most_bytes` bytes.
    TooLarge {
        #[serde(rename = "mostBytes")]
        most_bytes: u32,
    },
    /// The message already has `most` images.
    TooMany { most: u32 },
    /// The data is no base64.
    Broken,
}

/// Why a message of the composer was not sent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum SendError {
    /// One of the images cannot go along.
    Attachment { error: AttachmentError },
    /// The session did not take the message.
    Session { error: SessionError },
}

/// Says whether an image of this kind and size can be added to a message that already has
/// `already` images. The UI asks before it reads a pasted image in.
///
/// # Errors
///
/// Fails with the reason the image cannot go along.
pub fn check_image(media_type: &str, bytes: u32, already: u32) -> Result<(), AttachmentError> {
    if !IMAGE_TYPES.contains(&media_type) {
        return Err(AttachmentError::NotAnImage);
    }
    if bytes > MOST_IMAGE_BYTES {
        return Err(AttachmentError::TooLarge {
            most_bytes: MOST_IMAGE_BYTES,
        });
    }
    if already >= MOST_IMAGES {
        return Err(AttachmentError::TooMany { most: MOST_IMAGES });
    }

    Ok(())
}

/// Checks the images of a message as they arrive from the UI.
///
/// # Errors
///
/// Fails with the reason for the first image that cannot go along.
pub fn check_images(images: &[ImageAttachment]) -> Result<(), AttachmentError> {
    for (position, image) in images.iter().enumerate() {
        let bytes = decoded_bytes(&image.data).ok_or(AttachmentError::Broken)?;
        let already = u32::try_from(position).unwrap_or(u32::MAX);

        check_image(&image.media_type, bytes, already)?;
    }

    Ok(())
}

/// How many bytes the base64 text stands for, or `None` if it is no base64.
fn decoded_bytes(data: &str) -> Option<u32> {
    let unpadded = data.trim_end_matches('=');
    let padding = data.len() - unpadded.len();
    let well_formed = !unpadded.is_empty()
        && padding <= 2
        && data.len().is_multiple_of(4)
        && unpadded
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'+' || byte == b'/');
    if !well_formed {
        return None;
    }

    u32::try_from(data.len() / 4 * 3 - padding).ok()
}

/// The bytes the base64 text stands for, or `None` if it is no base64.
fn decoded(data: &str) -> Option<Vec<u8>> {
    decoded_bytes(data)?;

    let value = |byte: u8| -> u32 {
        match byte {
            b'A'..=b'Z' => u32::from(byte - b'A'),
            b'a'..=b'z' => u32::from(byte - b'a') + 26,
            b'0'..=b'9' => u32::from(byte - b'0') + 52,
            b'+' => 62,
            _ => 63,
        }
    };
    let unpadded = data.trim_end_matches('=').as_bytes();
    let mut bytes = Vec::with_capacity(unpadded.len() / 4 * 3 + 2);
    for chunk in unpadded.chunks(4) {
        let joined = chunk
            .iter()
            .enumerate()
            .fold(0, |joined, (position, &byte)| {
                joined | value(byte) << (18 - 6 * position)
            });
        // Two characters hold one byte, three two, four three.
        let held = chunk.len() - 1;
        for position in 0..held {
            bytes.push(joined.to_be_bytes()[1 + position]);
        }
    }

    Some(bytes)
}

/// A large text that was pasted into a message. Claude Code gets it in full; the placeholder
/// stands for it where the user writes and reads.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct PastedPart {
    /// Tells the pasted texts of one message apart.
    pub number: u32,
    pub placeholder: String,
    pub text: String,
}

/// A message on its way to Claude Code: the text and the images that go along. The composer
/// hands it over like this, and gets it back like this if the user edits it while it waits.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Outgoing {
    pub text: String,
    /// What the conversation shows in place of the text, if that differs: a large pasted
    /// text goes to Claude Code in full but is shown as a short placeholder.
    pub shown_text: Option<String>,
    pub images: Vec<ImageAttachment>,
    /// The pasted texts whose placeholders stand in `shown_text`.
    pub pastes: Vec<PastedPart>,
}

impl Outgoing {
    /// A message that is only text.
    pub fn text(text: &str) -> Self {
        Self {
            text: text.to_string(),
            shown_text: None,
            images: Vec::new(),
            pastes: Vec::new(),
        }
    }

    /// A text with the images that go along.
    pub fn with_images(text: &str, images: Vec<ImageAttachment>) -> Self {
        Self {
            images,
            ..Self::text(text)
        }
    }

    /// Neither text nor an image: nothing to send.
    pub fn is_empty(&self) -> bool {
        self.text.trim().is_empty() && self.images.is_empty()
    }

    /// The images, kept to be looked at again.
    pub fn kept_images(&self) -> Vec<MessageImage> {
        self.images.iter().map(MessageImage::of).collect()
    }

    /// The message as the conversation shows it: the text and a mark for each image.
    pub fn shown(&self) -> String {
        let text = self
            .shown_text
            .as_deref()
            .filter(|shown| !shown.trim().is_empty())
            .unwrap_or(&self.text);

        shown_with_images(text, self.images.len())
    }

    /// The line that hands the message to Claude Code. Without images the content is the
    /// plain text; with images it is a list of blocks, the text first.
    pub fn line(&self) -> String {
        let content = if self.images.is_empty() {
            Value::String(self.text.clone())
        } else {
            let mut blocks = Vec::new();
            if !self.text.trim().is_empty() {
                blocks.push(json!({"type": "text", "text": self.text}));
            }
            blocks.extend(self.images.iter().map(image_block));
            Value::Array(blocks)
        };

        json!({"type": "user", "message": {"role": "user", "content": content}}).to_string()
    }
}

fn image_block(image: &ImageAttachment) -> Value {
    json!({
        "type": "image",
        "source": {"type": "base64", "media_type": image.media_type, "data": image.data},
    })
}

/// A message with images as the conversation shows it: the text, then a mark for each image
/// the way Claude Code's own terminal writes it (`[Image #1]`). The images themselves go
/// along as [`MessageImage`]s. Without images the text stays as it is.
pub fn shown_with_images(text: &str, images: usize) -> String {
    let marks: Vec<String> = (1..=images)
        .map(|number| format!("[Image #{number}]"))
        .collect();
    let trimmed = text.trim_end();

    match (trimmed.is_empty(), marks.is_empty()) {
        (_, true) => text.to_string(),
        (true, false) => marks.join(" "),
        (false, false) => format!("{trimmed}\n{}", marks.join(" ")),
    }
}

/// The mentions of the files, as they go into a message: `@path` each, with a blank after
/// every one, so the user can go on writing.
pub fn mentions(project: &Path, paths: &[String]) -> String {
    paths
        .iter()
        .filter(|path| !path.trim().is_empty())
        .map(|path| mention(project, path) + " ")
        .collect()
}

/// One file as Claude Code takes it in a message: `@` and the path, relative to the project
/// folder if the file lies in it. A path with blanks is put in quotes, as Claude Code's own
/// terminal does.
fn mention(project: &Path, path: &str) -> String {
    let inside = Path::new(path)
        .strip_prefix(project)
        .ok()
        .and_then(Path::to_str)
        .filter(|relative| !relative.is_empty());
    let named = inside.unwrap_or(path);

    if named.contains(char::is_whitespace) {
        format!("@\"{named}\"")
    } else {
        format!("@{named}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PIXEL: &str = "iVBORw0KGgo=";

    fn image(media_type: &str, data: &str) -> ImageAttachment {
        ImageAttachment {
            media_type: media_type.to_string(),
            data: data.to_string(),
        }
    }

    #[test]
    fn a_small_png_can_go_along() {
        assert_eq!(check_image("image/png", 20_000, 0), Ok(()));
    }

    #[test]
    fn something_that_is_no_image_is_refused() {
        assert_eq!(
            check_image("application/pdf", 20_000, 0),
            Err(AttachmentError::NotAnImage)
        );
    }

    #[test]
    fn an_image_above_the_limit_is_refused_with_the_limit() {
        assert_eq!(check_image("image/png", MOST_IMAGE_BYTES, 0), Ok(()));
        assert_eq!(
            check_image("image/png", MOST_IMAGE_BYTES + 1, 0),
            Err(AttachmentError::TooLarge {
                most_bytes: MOST_IMAGE_BYTES
            })
        );
    }

    #[test]
    fn one_image_more_than_a_message_takes_is_refused() {
        assert_eq!(check_image("image/png", 1, MOST_IMAGES - 1), Ok(()));
        assert_eq!(
            check_image("image/png", 1, MOST_IMAGES),
            Err(AttachmentError::TooMany { most: MOST_IMAGES })
        );
    }

    #[test]
    fn the_size_of_an_image_is_told_from_its_base64() {
        assert_eq!(decoded_bytes("QUJD"), Some(3));
        assert_eq!(decoded_bytes("QUI="), Some(2));
        assert_eq!(decoded_bytes("QQ=="), Some(1));
    }

    #[test]
    fn data_that_is_no_base64_is_refused() {
        for broken in ["", "QUJ", "QU JD", "Q===", "data:image/png;base64,QUJD"] {
            assert_eq!(
                check_images(&[image("image/png", broken)]),
                Err(AttachmentError::Broken),
                "{broken}"
            );
        }
    }

    #[test]
    fn the_images_of_a_message_are_checked_one_by_one() {
        let good = image("image/png", PIXEL);

        assert_eq!(check_images(&[good.clone(), good.clone()]), Ok(()));
        assert_eq!(
            check_images(&[good.clone(), image("text/plain", PIXEL)]),
            Err(AttachmentError::NotAnImage)
        );
        assert_eq!(
            check_images(&vec![good; MOST_IMAGES as usize + 1]),
            Err(AttachmentError::TooMany { most: MOST_IMAGES })
        );
    }

    #[test]
    fn a_message_without_images_goes_as_plain_text() {
        let line: Value = serde_json::from_str(&Outgoing::text("Hello").line()).unwrap();

        assert_eq!(
            line,
            json!({"type": "user", "message": {"role": "user", "content": "Hello"}})
        );
    }

    #[test]
    fn a_message_with_an_image_goes_as_blocks_the_text_first() {
        let message = Outgoing::with_images("Which colour?", vec![image("image/png", PIXEL)]);

        let line: Value = serde_json::from_str(&message.line()).unwrap();

        assert_eq!(
            line["message"]["content"],
            json!([
                {"type": "text", "text": "Which colour?"},
                {"type": "image", "source": {
                    "type": "base64", "media_type": "image/png", "data": PIXEL}},
            ])
        );
    }

    #[test]
    fn an_image_without_text_goes_alone() {
        let message = Outgoing::with_images("  ", vec![image("image/jpeg", PIXEL)]);

        let line: Value = serde_json::from_str(&message.line()).unwrap();

        assert_eq!(line["message"]["content"].as_array().unwrap().len(), 1);
        assert_eq!(line["message"]["content"][0]["type"], "image");
        assert!(!message.is_empty());
    }

    #[test]
    fn the_conversation_shows_a_mark_for_each_image() {
        let both = vec![image("image/png", PIXEL), image("image/png", PIXEL)];

        let with_text = Outgoing::with_images("Look at these\n", both.clone());
        let alone = Outgoing::with_images("", both);

        assert_eq!(with_text.shown(), "Look at these\n[Image #1] [Image #2]");
        assert_eq!(alone.shown(), "[Image #1] [Image #2]");
        assert_eq!(Outgoing::text("Just text ").shown(), "Just text ");
    }

    #[test]
    fn a_large_pasted_text_goes_in_full_but_is_shown_as_its_placeholder() {
        let message = Outgoing {
            shown_text: Some("Read this: [Pasted text #1]".to_string()),
            ..Outgoing::with_images(
                "Read this: line one\nline two",
                vec![image("image/png", PIXEL)],
            )
        };

        let line: Value = serde_json::from_str(&message.line()).unwrap();

        assert_eq!(
            line["message"]["content"][0]["text"],
            "Read this: line one\nline two"
        );
        assert_eq!(message.shown(), "Read this: [Pasted text #1]\n[Image #1]");
    }

    #[test]
    fn a_blank_text_to_show_counts_as_none() {
        let message = Outgoing {
            shown_text: Some("  ".to_string()),
            ..Outgoing::text("Hello")
        };

        assert_eq!(message.shown(), "Hello");
    }

    #[test]
    fn a_message_with_neither_text_nor_image_is_empty() {
        assert!(Outgoing::text(" \n").is_empty());
        assert!(!Outgoing::text("x").is_empty());
    }

    #[test]
    fn a_file_in_the_project_is_mentioned_relative_to_it() {
        let text = mentions(
            Path::new("/work/tower"),
            &["/work/tower/src/main.rs".to_string()],
        );

        assert_eq!(text, "@src/main.rs ");
    }

    #[test]
    fn a_file_outside_of_the_project_keeps_its_whole_path() {
        let project = Path::new("/work/tower");

        assert_eq!(
            mentions(project, &["/home/me/shot.png".to_string()]),
            "@/home/me/shot.png "
        );
        // A folder whose name only begins like the project's is not inside it.
        assert_eq!(
            mentions(project, &["/work/tower-old/a.rs".to_string()]),
            "@/work/tower-old/a.rs "
        );
        assert_eq!(
            mentions(project, &["/work/tower".to_string()]),
            "@/work/tower "
        );
    }

    #[test]
    fn a_path_with_blanks_is_put_in_quotes() {
        let text = mentions(
            Path::new("/work/tower"),
            &["/work/tower/my notes/to do.md".to_string()],
        );

        assert_eq!(text, "@\"my notes/to do.md\" ");
    }

    #[test]
    fn several_files_follow_each_other_and_blank_paths_are_left_out() {
        let paths = [
            "/work/tower/a.rs".to_string(),
            " ".to_string(),
            "/tmp/b.png".to_string(),
        ];

        assert_eq!(
            mentions(Path::new("/work/tower"), &paths),
            "@a.rs @/tmp/b.png "
        );
        assert_eq!(mentions(Path::new("/work/tower"), &[]), "");
    }

    #[test]
    fn a_kept_image_gives_back_its_bytes() {
        let kept = MessageImage::of(&image("image/png", PIXEL));
        let two = MessageImage::of(&image("image/png", "AAE="));
        let one = MessageImage::of(&image("image/png", "/w=="));

        assert_eq!(
            kept.bytes(),
            Some(vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a])
        );
        assert_eq!(two.bytes(), Some(vec![0, 1]));
        assert_eq!(one.bytes(), Some(vec![0xff]));
        assert_eq!(MessageImage::of(&image("image/png", "no!")).bytes(), None);
    }

    #[test]
    fn the_same_picture_keeps_its_id_and_its_file_ends_after_its_kind() {
        let kept = MessageImage::of(&image("image/jpeg", PIXEL));

        assert_eq!(kept.id, MessageImage::of(&image("image/jpeg", PIXEL)).id);
        assert_ne!(kept.id, MessageImage::of(&image("image/png", PIXEL)).id);
        assert_eq!(kept.id.len(), 16);
        assert_eq!(kept.file_name(), format!("{}.jpg", kept.id));
        assert_eq!(kept.data_url(), format!("data:image/jpeg;base64,{PIXEL}"));
    }
}
