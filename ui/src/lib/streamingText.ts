// Cuts a text that is still being written into its words, so that each can fade in by itself.

/** The words of a text, each with the white space after it. Joined, they are the text again. */
export function words(text: string): string[] {
  return text.match(/\S+\s*|\s+/g) ?? [];
}
