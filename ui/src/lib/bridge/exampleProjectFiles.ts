// The files of the first example project for the bridge without a core: the tree and the texts
// come from the core; the search is a plain one over both, enough to try the UI.

import type { FileView, ProjectTree, TextPart } from './generated/bindings';
import example from './generated/example-project-files.json';
import type { Bridge } from '.';

/** The folder of the project all example sessions with files are in. */
const FOLDER = '/home/beispiel/Projekte/claude-code-tower/';

const views = example.views as Record<string, FileView>;

/** A file of the example project as the viewer gets it, or `null` if its text is not known. */
export function exampleProjectView(path: string): FileView | null {
  return path.startsWith(FOLDER) ? (views[path.slice(FOLDER.length)] ?? null) : null;
}

/** The text cut where one of the words stands. */
function parts(text: string, words: string[]): TextPart[] {
  const result: TextPart[] = [];
  const lower = text.toLowerCase();
  let at = 0;
  while (at < text.length) {
    const word = words.find((candidate) => lower.startsWith(candidate, at));
    const length = word?.length ?? 1;
    const found = word !== undefined;
    const last = result.at(-1);
    if (last?.found === found) last.text += text.slice(at, at + length);
    else result.push({ text: text.slice(at, at + length), found });
    at += length;
  }

  return result;
}

type ProjectFiles = Pick<
  Bridge,
  'loadProjectTree' | 'findProjectFiles' | 'findProjectText' | 'cancelProjectSearch'
>;

/** `touchedBy` names the files a session touched, the last one first. */
export function exampleProjectFiles(touchedBy: (sessionId: string) => string[]): ProjectFiles {
  const whole = (withIgnored: boolean) =>
    (withIgnored ? example.all : example.plain) as ProjectTree;

  /** All files in the order of the tree. */
  function filesIn(tree: ProjectTree, folder = ''): { path: string; git: string }[] {
    const entries = tree.folders.find(({ path }) => path === folder)?.entries ?? [];

    return entries.flatMap((entry) =>
      entry.kind === 'folder' ? filesIn(tree, entry.path) : [entry],
    );
  }

  return {
    loadProjectTree: async (_sessionId, paths, withIgnored) => {
      const tree = whole(withIgnored);

      return { ...tree, folders: tree.folders.filter(({ path }) => paths.includes(path)) };
    },

    findProjectFiles: async (sessionId, text, withIgnored) => {
      const words = text.toLowerCase().split(/\s+/).filter(Boolean);
      const files = filesIn(whole(withIgnored));
      const touched = touchedBy(sessionId);
      const found =
        words.length === 0
          ? touched.flatMap((path) => files.filter((file) => file.path === path))
          : files.filter(({ path }) => words.every((word) => path.toLowerCase().includes(word)));

      return {
        files: found.map(({ path, git }) => {
          const cut = path.lastIndexOf('/');

          return {
            path,
            name: parts(path.slice(cut + 1), words),
            folder: parts(path.slice(0, Math.max(cut, 0)), words),
            git: git as ProjectTree['folders'][number]['entries'][number]['git'],
          };
        }),
        more: false,
      };
    },

    findProjectText: async (_sessionId, text, withIgnored) => {
      const wanted = text.trim().toLowerCase();
      if (wanted.length < 2) return { lines: [], files: 0, more: false, tooShort: true };

      const lines = filesIn(whole(withIgnored)).flatMap(({ path }) => {
        const view = views[path];

        return view?.kind !== 'text'
          ? []
          : view.text
              .split('\n')
              .flatMap((line, index) =>
                line.toLowerCase().includes(wanted)
                  ? [{ path, line: index + 1, text: parts(line.trimStart(), [wanted]) }]
                  : [],
              );
      });

      return {
        lines,
        files: new Set(lines.map(({ path }) => path)).size,
        more: false,
        tooShort: false,
      };
    },

    cancelProjectSearch: async () => {},
  };
}
