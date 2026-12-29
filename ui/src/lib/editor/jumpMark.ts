// With Strg held, a name with a definition reads as a link, as in the viewer (spec 0035, S1):
// it is underlined, and the pointer is a hand over it.

import { StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, type DecorationSet } from '@codemirror/view';

/** Whether a click with Strg on a place, counted from the beginning of the text, leads
 *  somewhere. */
export type CanJump = (at: number) => Promise<boolean>;

interface Name {
  from: number;
  to: number;
}

const setLink = StateEffect.define<Name | null>();

const linkField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(link, transaction) {
    for (const effect of transaction.effects) {
      if (!effect.is(setLink)) continue;
      const name = effect.value;
      return name
        ? Decoration.set(Decoration.mark({ class: 'jump' }).range(name.from, name.to))
        : Decoration.none;
    }
    return transaction.docChanged ? Decoration.none : link;
  },
  provide: (own) => EditorView.decorations.from(own),
});

export function jumpMark(canJump: CanJump): Extension {
  const plugin = ViewPlugin.fromClass(
    class {
      readonly view: EditorView;
      /** Where the pointer is, or `null` while it is elsewhere. */
      #pointer: { x: number; y: number } | null = null;
      /** The name that was asked about last. */
      #name: Name | null = null;
      #asked = 0;
      readonly #onKey = (event: KeyboardEvent) => {
        if (event.key === 'Control') this.#look(event.type === 'keydown');
      };
      readonly #onBlur = () => this.#look(false);

      constructor(view: EditorView) {
        this.view = view;
        window.addEventListener('keydown', this.#onKey);
        window.addEventListener('keyup', this.#onKey);
        window.addEventListener('blur', this.#onBlur);
      }

      destroy() {
        this.#asked += 1;
        window.removeEventListener('keydown', this.#onKey);
        window.removeEventListener('keyup', this.#onKey);
        window.removeEventListener('blur', this.#onBlur);
      }

      update({ docChanged }: { docChanged: boolean }) {
        if (!docChanged) return;
        this.#name = null;
        this.#asked += 1;
      }

      moved(event: MouseEvent) {
        this.#pointer = { x: event.clientX, y: event.clientY };
        this.#look(event.ctrlKey);
      }

      left() {
        this.#pointer = null;
        this.#look(false);
      }

      #look(control: boolean) {
        const found = control ? this.#nameThere() : null;
        const same = found?.name.from === this.#name?.from && found?.name.to === this.#name?.to;
        if (same) return;

        const { view } = this;
        this.#name = found?.name ?? null;
        const asked = ++this.#asked;
        if (view.state.field(linkField).size > 0) view.dispatch({ effects: setLink.of(null) });
        if (!found) return;
        void canJump(found.at).then((can) => {
          if (can && asked === this.#asked) view.dispatch({ effects: setLink.of(found.name) });
        });
      }

      /** The name right under the pointer; none beside the end of a line. */
      #nameThere(): { name: Name; at: number } | null {
        const { view } = this;
        const at = this.#pointer && view.posAtCoords(this.#pointer);
        const word = at === null ? null : view.state.wordAt(at);
        const end = word && view.coordsAtPos(word.to, -1);
        if (at === null || !word || !end || !this.#pointer || this.#pointer.x > end.right) {
          return null;
        }
        return { name: { from: word.from, to: word.to }, at };
      }
    },
    {
      eventHandlers: {
        mousemove(event) {
          this.moved(event);
        },
        mouseleave() {
          this.left();
        },
      },
    },
  );
  return [linkField, plugin];
}
