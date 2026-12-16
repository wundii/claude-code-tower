// The file the user is looking at. Its text, picture or pages come from the core; Tower only
// shows files. A file that lies in a PDF is shown in the PDF's place and leads back to it.

import type { Bridge, Existing, FileView, PdfError } from './bridge';
import type { Translate } from './i18n';
import type { LinePlace } from './linePlace';
import { fileAddress } from './links';

/** The PDF a shown file lies in, and which of its files it is. */
export interface PdfOrigin {
  /** The whole path of the PDF. */
  path: string;
  projectPath: string | null;
  index: number;
  name: string;
  program: boolean;
  /** The page that was shown. */
  page: number;
}

/** What is said about a file of a PDF: it was saved, or why something did not work. */
export type PdfNews = { saved: true } | { saved: false; error: unknown };

export class FileViewState {
  /** The path that was asked for, or `null` if no file is shown. */
  path = $state<string | null>(null);
  /** The project folder the file was asked for in, where relative paths start. */
  projectPath = $state<string | null>(null);
  /** What there is to see: `undefined` while it is on its way. */
  view = $state<FileView | undefined>(undefined);
  /** The lines to show first, or `null` to begin at the start. */
  place = $state<LinePlace | null>(null);
  /** A Markdown file is shown as its source instead of as the document it describes. */
  asSource = $state(false);
  /** The page of the PDF that is shown, counted from 1. */
  page = $state(1);
  /** The file of the PDF that is picked in its list, by its place there. */
  picked = $state<number | null>(null);
  /** The PDFs the shown file lies in, the innermost last. */
  origins = $state.raw<PdfOrigin[]>([]);

  readonly #bridge: Bridge;
  readonly #tell: (news: PdfNews) => void;

  constructor(bridge: Bridge, tell: (news: PdfNews) => void = () => {}) {
    this.#bridge = bridge;
    this.#tell = tell;
  }

  /** The file last asked for, so an answer that comes too late is dropped. */
  #asked: string | null = null;

  /** The PDF the shown file was taken from, or `null` if it is a file of its own. */
  get origin(): PdfOrigin | null {
    return this.origins.at(-1) ?? null;
  }

  /**
   * Shows the file. A relative path is taken from the project folder. While no file is
   * shown, the view only comes up once the file is there, so it slides in with what it shows.
   * With a place it begins at these lines.
   */
  async open(
    path: string,
    projectPath: string | null,
    place: LinePlace | null = null,
  ): Promise<void> {
    await this.#show(path, projectPath, place, { origins: [], page: 1, picked: null });
  }

  /** Goes to another place of the file, which is read only if it is not shown already. */
  async goTo(path: string, projectPath: string | null, place: LinePlace | null): Promise<void> {
    if (this.path !== path || this.#asked !== path || this.view?.kind !== 'text') {
      await this.open(path, projectPath, place);
      return;
    }

    this.place = place;
    this.asSource = place !== null;
  }

  /** Reads the shown file again, as it may have changed. It stays in sight meanwhile. */
  async reload(): Promise<void> {
    const path = this.path;
    if (path === null || this.origin !== null) return;

    const view = await this.#bridge.loadFile(path, this.projectPath);
    if (this.path !== path || this.#asked !== path || this.origin !== null) return;
    // The same content is not drawn anew: a PDF would begin at its first page.
    if (JSON.stringify(view) !== JSON.stringify(this.view)) this.view = view;
  }

  /** Shows no file any more, also not the PDF the last one lay in. */
  clear(): void {
    this.origins = [];
    this.path = null;
    this.view = undefined;
    this.#asked = null;
  }

  /** Shows a PDF with one of its files picked in the list. */
  async openWithFile(path: string, projectPath: string | null, picked: number): Promise<void> {
    await this.#show(path, projectPath, null, { origins: [], page: 1, picked });
  }

  async #show(
    path: string,
    projectPath: string | null,
    place: LinePlace | null,
    pdf: { origins: PdfOrigin[]; page: number; picked: number | null },
  ): Promise<void> {
    const opening = this.path === null;
    // Leafing through the pictures of a folder keeps the shown one until the next is there.
    const leafing = this.view?.kind === 'image' && this.view.siblings.includes(path);
    this.#asked = path;
    if (!opening) {
      this.path = path;
      this.projectPath = projectPath;
      this.place = null;
      this.origins = pdf.origins;
      if (!leafing) this.view = undefined;
    }

    const view = await this.#bridge.loadFile(path, projectPath);
    // The user may have closed the view or opened another file in the meantime.
    if (this.#asked !== path || (!opening && this.path !== path)) return;

    this.path = path;
    this.projectPath = projectPath;
    this.place = place;
    // Only the source has lines.
    this.asSource = place !== null;
    this.origins = pdf.origins;
    this.page = pdf.page;
    this.picked = pdf.picked;
    this.view = view;
  }

  /**
   * A picture the shown document names, as a URL the UI can draw. `null` if there is none
   * to show. A relative path is taken from the folder the document lies in.
   */
  async loadImage(source: string): Promise<string | null> {
    const document = this.view?.kind === 'text' ? this.view.path : null;

    return this.#bridge.loadFileImage(source, document);
  }

  /** A picture by its whole path, as a URL the UI can draw. `null` if it cannot be shown. */
  async loadPicture(path: string): Promise<string | null> {
    return this.#bridge.loadFileImage(path, null);
  }

  /** What the shown PDF holds, as base64. `null` if it is gone. */
  async loadPdf(path: string): Promise<string | null> {
    return this.#bridge.loadPdf(path);
  }

  /** Shows a file of the shown PDF in its place. */
  async viewPdfFile(index: number): Promise<void> {
    const pdf = this.view;
    const file = pdf?.kind === 'pdf' ? pdf.files[index] : undefined;
    if (pdf?.kind !== 'pdf' || !file) return;

    const origin: PdfOrigin = {
      path: pdf.path,
      projectPath: this.projectPath,
      index,
      name: file.name,
      program: file.program,
      page: this.page,
    };
    const origins = [...this.origins, origin];
    await this.#try(async () => {
      const path = await this.#bridge.viewPdfFile(pdf.path, index, file.name);
      // The user may have gone on while the file was unpacked.
      if (this.view !== pdf) return;

      await this.#show(path, null, null, { origins, page: 1, picked: null });
    });
  }

  /** Opens a file of a PDF in the program the desktop has for it. */
  async openPdfFile(path: string, index: number, name: string): Promise<void> {
    await this.#try(() => this.#bridge.openPdfFile(path, index, name));
  }

  /** Saves a file of a PDF where the user wants it. */
  async savePdfFile(path: string, index: number, name: string): Promise<void> {
    await this.#try(async () => {
      if (await this.#bridge.savePdfFile(path, index, name)) this.#tell({ saved: true });
    });
  }

  /** Saves a copy of the PDF where the user wants it. */
  async savePdf(path: string): Promise<void> {
    await this.#try(async () => {
      if (await this.#bridge.savePdf(path)) this.#tell({ saved: true });
    });
  }

  /** Lets the user pick the folder for all files of a PDF. `null` if they cancel. */
  async chooseFolder(): Promise<string | null> {
    return this.#bridge.chooseFolder();
  }

  /**
   * Saves all files of a PDF into the folder. If that was to be asked and some are there
   * already, nothing is saved and their names are the answer.
   */
  async savePdfFiles(path: string, folder: string, existing: Existing): Promise<string[]> {
    let taken: string[] = [];
    await this.#try(async () => {
      taken = await this.#bridge.savePdfFiles(path, folder, existing);
      if (taken.length === 0) this.#tell({ saved: true });
    });
    return taken;
  }

  /** Opens a whole PDF in the program the desktop has for it. */
  async openPdfOutside(path: string): Promise<void> {
    if (!(await this.#bridge.openLink(fileAddress(path)))) {
      this.#tell({ saved: false, error: { kind: 'notOpened' } satisfies PdfError });
    }
  }

  async #try(work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.#tell({ saved: false, error });
    }
  }

  /** Closes the file. One that lies in a PDF leads back to the PDF, with the file picked. */
  close(): void {
    const origin = this.origin;
    if (origin !== null) {
      void this.#show(origin.path, origin.projectPath, null, {
        origins: this.origins.slice(0, -1),
        page: origin.page,
        picked: origin.index,
      });
      return;
    }

    this.path = null;
    this.#asked = null;
  }
}

/** What to tell the user if something with a file of a PDF did not work. */
export function pdfErrorText(t: Translate, error: unknown): string {
  switch ((error as PdfError | null)?.kind) {
    case 'notThere':
      return t('pdf.error.not_there');
    case 'notWritten':
      return t('pdf.error.not_written');
    case 'notOpened':
      return t('pdf.error.not_opened');
    case 'program':
      return t('pdf.file_program');
    default:
      return t('console.request.error');
  }
}
