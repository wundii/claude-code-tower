// The images the user sent along with a message, or that wait with one: the conversation
// shows them as small pictures and loads each once (spec 0005).

/** An image to look at: what it is called, and where its `data:` URL comes from. */
export interface LookedImage {
  name: string;
  load: () => Promise<string | null>;
}

/** The marks of the images at the end of a message, as the core writes them. */
const MARKS = /(?:^|\n)\[Image #1\](?: \[Image #\d+\])*$/;

/** The text of a message without the marks of its images, and how many marks there were. */
export function withoutImageMarks(message: string): { text: string; images: number } {
  const marks = MARKS.exec(message);
  if (marks === null) return { text: message, images: 0 };

  return { text: message.slice(0, marks.index), images: marks[0].split('#').length - 1 };
}

/** What was loaded of the images of one session's messages. */
export class MessageImagesState {
  #load: (id: string) => Promise<string | null>;
  #asked: Record<string, Promise<string | null>> = {};
  #loaded = $state.raw<Record<string, string | null>>({});

  constructor(load: (id: string) => Promise<string | null>) {
    this.#load = load;
  }

  /** The image as a `data:` URL, `null` if there is none, `undefined` while it is on its way. */
  of(id: string): string | null | undefined {
    return this.#loaded[id];
  }

  /** Loads the image, once. */
  load(id: string): Promise<string | null> {
    this.#asked[id] ??= this.#load(id)
      .catch(() => null)
      .then((url) => {
        this.#loaded = { ...this.#loaded, [id]: url };
        return url;
      });
    return this.#asked[id];
  }
}
