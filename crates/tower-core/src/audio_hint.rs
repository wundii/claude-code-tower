//! What Tower tells Claude about sounds (spec 0051): that it shows `audio` code blocks as a
//! player.

/// The text Claude Code adds to its system prompt.
pub const AUDIO_HINT: &str = "This client renders fenced code blocks with the language `audio` \
     as a small player inside your answer. When you made or found sound files the user may want \
     to hear, name them in one such block. It holds only JSON: a list of sounds like \
     [{\"title\": \"Door creaks\", \"file\": \"/absolute/path/creak.wav\"}]. The files must \
     exist, each at most 20 MB; prefer WAV. Put variants to compare into the same block.";
