// The file in the editor over the conversation (spec 0045). The core holds what is true of it:
// the text on the disk, when it is saved, whether Claude writes (spec 0044). Here lives what
// the user sees of it: the text they type, the cursor, the marks and the way they came.

import type {
  Bridge,
  CodeName,
  CodePlace,
  CodeSupport,
  EditDecision,
  EditedFile,
  EditStatus,
  Locked,
  MergePart,
  MergeSide,
  RenameError,
} from '../bridge';
import { FileSearchState } from '../fileSearch.svelte';
import { editedLines, findPlace, type LinePlace } from '../linePlace';
import { CodeBuffer, type Lines, type Passage, type Place, type ProblemHere } from './codeBuffer';
import { indentOf } from './indent';
import { movedPath, renameErrorOf, RenamingState, type Move } from './renaming.svelte';

/** What the editor cannot do itself. */
export interface EditorHelp {
  /** The file cannot be edited, or there is none: something else has to show it. */
  onOnlyToSee: (
    path: string,
    projectPath: string | null,
    place: LinePlace | null,
    reason: Locked | 'missing',
  ) => void;
  /** Something with the file did not work. */
  onFailure: () => void;
  /** What the text of a file is called for screen readers. */
  label: (path: string) => string;
  /** Draws Markdown into an element and answers how to take it away again. */
  draw: (target: HTMLElement, text: string) => () => void;
  /** There is no name to rename at the cursor, or `error` says why nobody knows. */
  onNoName: (error: RenameError | null) => void;
  /** The user wants something only a language server can do, and none is ready. */
  onNoServer: (why: Exclude<CodeSupport, 'ready'>) => void;
  /** Something was renamed; `undo` takes it back. */
  onRenamed: (old: string, now: string, undo: () => void) => void;
  /** Taking a rename back worked, or it did not. */
  onRenameUndone: (error: RenameError | null) => void;
  /** The user wants to tell Claude about a passage. */
  onToClaude: (passage: PassageForClaude, origin: EditorOrigin) => void;
}

/** Where the editor was opened, and what it lies over. */
export type EditorOrigin = 'conversation' | 'files' | 'gitLog';

/** A place in a file, to go back or forward to. */
interface Stop extends Place {
  path: string;
  projectPath: string | null;
}

/** How long the text rests before the language server is asked for its names again. */
const NAMES_AFTER_MS = 400;
/** The same for what is wrong in it: half a word is no mistake yet. */
const PROBLEMS_AFTER_MS = 600;

/** A passage of the file that Claude is to see. */
export interface PassageForClaude extends Passage {
  path: string;
  language: string;
}

export class FileEditorState {
  /** The editor is open. What it shows stays while it slides out. */
  shown = $state(false);
  origin = $state<EditorOrigin>('conversation');
  path = $state('');
  projectPath = $state<string | null>(null);
  language = $state('');
  status = $state<EditStatus>({ kind: 'saved' });
  /** The last decision in a conflict can be taken back. */
  canTakeBack = $state(false);
  /** The text with its cursor, as the view puts it into the window. */
  buffer = $state.raw<CodeBuffer | null>(null);
  cursor = $state.raw<Place>({ line: 0, column: 0 });
  /** How many characters are selected. */
  selected = $state(0);
  /** The lines Claude changed, where they are now. */
  changes = $state.raw<Lines[]>([]);
  /** Which of the changes the user looks at, from 0. */
  change = $state(0);
  /** Markdown as the document it describes, or `null` while its source is shown. */
  document = $state<string | null>(null);
  /** The places of a conflict that need a choice, while the user picks. */
  overlaps = $state.raw<Extract<MergePart, { kind: 'overlap' }>[] | null>(null);
  /** What is picked for each of them. */
  choices = $state<(MergeSide | null)[]>([]);
  /** Several definitions of a name to choose from, at a place of the window. */
  targets = $state.raw<{ places: CodePlace[]; x: number; y: number } | null>(null);
  /** The places Strg+Klick came from; the last one last. */
  backs = $state.raw<Stop[]>([]);
  forwards = $state.raw<Stop[]>([]);
  /** What is wrong in the text, from the top down. */
  problems = $state.raw<ProblemHere[]>([]);
  /** The problem the cursor stands at. */
  problem = $state.raw<ProblemHere | null>(null);
  /** The lines the search found something in. */
  hitLines = $state.raw<number[]>([]);
  readonly search = new FileSearchState();
  readonly renaming: RenamingState;

  readonly #bridge: Bridge;
  readonly #help: EditorHelp;
  /** Which text of the core the editor shows. */
  #generation = 0;
  /** Counts on with each change the user makes. */
  #revision = 0;
  /** Counts on with each change of the text, to tell whether an answer is still about it. */
  #version = 0;
  /** What the user typed is on its way until this is done. */
  #sent: Promise<unknown> = Promise.resolve();
  /** Files are opened and closed one after the other, in the order the user asked. */
  #turn: Promise<unknown> = Promise.resolve();
  /** What the core said about files that were just being opened. */
  #early: Record<string, EditedFile> = {};
  /** How many files are on their way. */
  #opening = 0;
  /** A language server knows the file. */
  #hasServer = false;
  #naming: ReturnType<typeof setTimeout> | undefined;
  #checking: ReturnType<typeof setTimeout> | undefined;
  /** The language server looks for problems right now, and whether to ask again after that. */
  #isChecking = false;
  #checkAgain = false;

  constructor(bridge: Bridge, help: EditorHelp) {
    this.#bridge = bridge;
    this.#help = help;
    this.renaming = new RenamingState(bridge);
    bridge.onEditedFileChanged((file) => {
      if (this.shown && file.path === this.path) this.#take(file);
      else if (this.#opening > 0) this.#keepEarly(file);
    });
  }

  get isMarkdown(): boolean {
    return this.language === 'markdown';
  }

  /** Opens a file, at the lines someone changed if they are given. */
  async open(
    path: string,
    projectPath: string | null,
    place: LinePlace | null,
    origin: EditorOrigin = 'conversation',
  ): Promise<void> {
    this.backs = [];
    this.forwards = [];
    await this.#show(path, projectPath, place, origin);
  }

  /** Resolves once all files that were opened and closed so far are, and are saved. */
  async atRest(): Promise<void> {
    await this.#turn;
  }

  /** Closes the editor. The file is saved once this is done. */
  async close(): Promise<void> {
    if (!this.shown && this.#opening === 0) return;
    this.shown = false;
    this.targets = null;
    this.search.close();
    this.renaming.cancel();
    await this.#inTurn(async () => {
      this.shown = false;
      const { path } = this;
      this.path = '';
      await this.#leave(path);
    });
  }

  /** Strg+S */
  async save(): Promise<void> {
    await this.#sent;
    await this.#try(() => this.#bridge.saveEditedFile(this.path));
  }

  /** Shows Markdown as the document or as its source. */
  showDocument(on: boolean): void {
    this.document = on && this.isMarkdown ? (this.buffer?.text ?? '') : null;
    if (on) this.search.close();
  }

  /** To the next change after the cursor (`1`) or the one before it (`-1`), round at the ends. */
  stepChange(by: 1 | -1): void {
    const line = this.cursor.line + 1;
    const last = this.changes.length - 1;
    if (by === 1) {
      const next = this.changes.findIndex(({ from }) => from > line);
      this.showChange(next === -1 ? 0 : next);
    } else {
      const above = this.changes.filter(({ from }) => from < line).length;
      this.showChange(above === 0 ? last : above - 1);
    }
  }

  showChange(index: number): void {
    const lines = this.changes[index];
    if (!lines) return;
    this.change = index;
    this.goToLine(lines.from);
  }

  /** Puts the cursor to where the text of a line begins; counted from 1. */
  goToLine(line: number): void {
    this.showDocument(false);
    this.buffer?.goTo({ line: line - 1, column: this.#indentAt(line) });
  }

  /** Searches a text; the first hit after the cursor is the one shown. */
  find(query: string): void {
    const { buffer } = this;
    if (!buffer) return;
    this.search.found(buffer.find(query));
    this.hitLines = buffer.hitLines;
    if (this.search.total === 0) return;
    this.search.position = buffer.nextHit;
    buffer.showHit(this.search.position);
  }

  /** F2: to the next problem after the cursor (`1`) or the one before (`-1`), round at the
   * ends. What nobody uses is passed over as long as there is something that matters more. */
  stepProblem(by: 1 | -1): void {
    const { buffer } = this;
    if (!buffer) return;
    this.showDocument(false);
    const serious = this.problems.filter(({ kind }) => kind === 'error' || kind === 'warning');
    const all = serious.length > 0 ? serious : this.problems;
    const { offset } = buffer;
    const next =
      by === 1
        ? (all.find(({ from }) => from > offset) ?? all[0])
        : (all.filter(({ from }) => from < offset).at(-1) ?? all.at(-1));
    if (next) buffer.goToProblem(next);
  }

  /** Strg+Umschalt+L: what is marked, or the line of the cursor, goes into the message. */
  giveToClaude(): void {
    const { buffer, path, language, origin } = this;
    if (!buffer || this.document !== null) return;
    this.#help.onToClaude({ ...buffer.passage, path, language }, origin);
  }

  // Strg+Klick

  /** Goes to where the name at a place is defined, or lets the user pick one of several. */
  async jump(place: Place, x: number, y: number): Promise<void> {
    const { path } = this;
    // The language server reads the file.
    await this.save();
    const version = this.#version;
    const places = await this.#bridge
      .codeDefinitions(path, place.line, place.column)
      .catch(() => []);
    if (path !== this.path || version !== this.#version) return;

    const [only] = places;
    if (places.length === 1 && only) await this.jumpTo(only, place);
    else if (places.length > 1) this.targets = { places, x, y };
  }

  /** Whether a click with Strg leads somewhere. Only asked while the file is as the language
   * server reads it. */
  async #canJump(path: string, place: Place): Promise<boolean> {
    if (this.status.kind !== 'saved') return false;
    const places = await this.#bridge
      .codeDefinitions(path, place.line, place.column)
      .catch(() => []);
    return places.length > 0;
  }

  async jumpTo(target: CodePlace, from: Place = this.cursor): Promise<void> {
    this.targets = null;
    const here = { ...this.#here(), ...from };
    if (!(await this.#goTo({ ...target, projectPath: this.projectPath }))) return;
    this.backs = [...this.backs, here];
    this.forwards = [];
  }

  async goBack(): Promise<void> {
    const last = this.backs.at(-1);
    const here = this.#here();
    if (!last || !(await this.#goTo(last))) return;
    this.backs = this.backs.slice(0, -1);
    this.forwards = [...this.forwards, here];
  }

  async goForward(): Promise<void> {
    const next = this.forwards.at(-1);
    const here = this.#here();
    if (!next || !(await this.#goTo(next))) return;
    this.forwards = this.forwards.slice(0, -1);
    this.backs = [...this.backs, here];
  }

  // Renaming (spec 0045, U1 to U5)

  /** Shows what could stand at the cursor, or says why nobody knows. */
  async suggest(): Promise<void> {
    if (await this.#isServed()) this.buffer?.suggest();
  }

  /** Whether a language server is there for the file. If not, the user is told why. */
  async #isServed(): Promise<boolean> {
    const { path } = this;
    // Without an answer the question itself will tell.
    const support = await this.#bridge.codeSupport(path).catch(() => 'ready' as const);
    if (path !== this.path || !this.shown) return false;
    if (support !== 'ready') this.#help.onNoServer(support);

    return support === 'ready';
  }

  /** Asks for a new name for the one at the cursor. */
  async startRename(): Promise<void> {
    const { buffer, path } = this;
    if (!buffer || this.document !== null || !(await this.#isServed())) return;
    // The language server finds the places in the files.
    await this.save();
    const { place, text } = buffer;
    let found: CodeName | null = null;
    let error: RenameError | null = null;
    try {
      found = await this.#bridge.codeName(path, text, place.line, place.column);
    } catch (reason) {
      error = renameErrorOf(reason);
    }
    if (path !== this.path || !this.shown) return;

    if (found === null) this.#help.onNoName(error);
    else this.renaming.start({ path, ...place, name: found.name });
  }

  async rename(newName: string): Promise<void> {
    const old = this.renaming.named?.name;
    const moves = await this.renaming.run();
    if (old === undefined || moves === null) return;
    await this.#follow(moves);
    this.#help.onRenamed(old, newName.trim(), () => void this.#undoRename(moves));
  }

  async #undoRename(moves: Move[]): Promise<void> {
    // Typed after the rename: then the files are others, and the core says so.
    await this.#sent;
    try {
      await this.#bridge.undoRename();
    } catch (error) {
      this.#help.onRenameUndone(renameErrorOf(error));
      return;
    }
    await this.#follow(moves.map(({ from, to }) => ({ from: to, to: from })));
    this.#help.onRenameUndone(null);
  }

  /** The file lies somewhere else now, with the name of its class or its folder: it is
   * opened there. */
  async #follow(moves: Move[]): Promise<void> {
    const moved = (path: string) => movedPath(moves, path);
    const stay = (stop: Stop) => ({ ...stop, path: moved(stop.path) });
    this.backs = this.backs.map(stay);
    this.forwards = this.forwards.map(stay);
    if (!this.shown || moved(this.path) === this.path) return;

    const { changes, cursor } = this;
    if (!(await this.#show(moved(this.path), this.projectPath, null))) return;
    this.showDocument(false);
    this.buffer?.markChanges(changes);
    this.changes = this.buffer?.changes ?? [];
    this.buffer?.goTo(cursor);
  }

  // Conflicts (spec 0044, K1 to K8)

  async decide(decision: EditDecision): Promise<void> {
    const { status } = this;
    if (status.kind !== 'conflict') return;
    // The core has to know all of the user's text before it takes one of the two.
    await this.#sent;
    await this.#try(() => this.#bridge.decideEditConflict(this.path, status.number, decision));
  }

  /** Brings both together, or shows the places first that need a choice. */
  async bringTogether(): Promise<void> {
    const { status } = this;
    if (status.kind !== 'conflict') return;
    await this.#sent;
    await this.#try(async () => {
      const parts = await this.#bridge.loadEditConflict(this.path, status.number);
      // There is another conflict by now: the bar shows it.
      if (parts === null || !this.#isAt(status.number)) return;
      const overlaps = parts.filter((part) => part.kind === 'overlap');
      if (overlaps.length === 0) {
        await this.decide({ kind: 'together', choices: [] });
        return;
      }
      this.choices = overlaps.map(() => null);
      this.overlaps = overlaps;
    });
  }

  /** Brings both together with what the user picked. */
  async applyChoices(): Promise<void> {
    const choices = this.choices.filter((choice) => choice !== null);
    if (this.overlaps === null || choices.length !== this.overlaps.length) return;
    await this.decide({ kind: 'together', choices });
  }

  async takeBack(): Promise<void> {
    await this.#sent;
    await this.#try(() => this.#bridge.takeBackEditDecision(this.path));
  }

  // The file

  /** `false` if the file cannot be edited; then something else shows it. */
  async #show(
    path: string,
    projectPath: string | null,
    place: LinePlace | null,
    origin: EditorOrigin = this.origin,
  ): Promise<boolean> {
    this.#opening += 1;
    return this.#inTurn(async () => {
      try {
        const opened = await this.#bridge.openForEditing(path, projectPath);
        if (opened.kind !== 'text') {
          const reason = opened.kind === 'locked' ? opened.reason : 'missing';
          this.#help.onOnlyToSee(path, projectPath, place, reason);
          return false;
        }
        this.origin = origin;
        // The same file by another name keeps what the user types in it.
        if (!this.shown || opened.file.path !== this.path) {
          const former = this.path;
          this.#enter(opened.file, opened.language, projectPath, place === null);
          if (place !== null) this.#markPlace(place);
          await this.#leave(former);
        } else if (place !== null) {
          this.#markPlace(place);
        }
        return true;
      } catch {
        this.#help.onFailure();
        return false;
      } finally {
        this.#opening -= 1;
        if (this.#opening === 0) this.#early = {};
      }
    });
  }

  #enter(
    file: EditedFile,
    language: string,
    projectPath: string | null,
    asDocument: boolean,
  ): void {
    const text = file.text ?? '';
    this.buffer?.destroy();
    this.buffer = new CodeBuffer({
      text,
      language,
      indent: indentOf(text),
      label: this.#help.label(file.path),
      completions: {
        ready: () => this.#hasServer,
        completions: (now, line, column) =>
          this.#bridge.codeCompletions(file.path, now, line, column),
        info: (raw) => this.#bridge.codeCompletionInfo(file.path, raw),
        draw: this.#help.draw,
      },
      onSuggest: () => void this.suggest(),
      onTyped: (typed) => this.#typed(typed),
      onMoved: () => this.#moved(),
      onJump: (place, x, y) => void this.jump(place, x, y),
      canJump: (place) => this.#canJump(file.path, place),
    });
    this.path = file.path;
    this.projectPath = projectPath;
    this.language = language;
    this.#generation = file.generation;
    this.#version += 1;
    this.changes = [];
    this.change = 0;
    this.search.close();
    this.hitLines = [];
    this.targets = null;
    this.renaming.cancel();
    this.#hasServer = false;
    this.problems = [];
    this.problem = null;
    this.overlaps = null;
    this.status = file.status;
    this.canTakeBack = file.canTakeBack;
    this.showDocument(asDocument);
    this.shown = true;
    this.#moved();

    const early = this.#early[file.path];
    if (early) this.#take(early);
    this.#askNames(0);
    this.#askProblems(0);
  }

  /** A file that is no longer shown is closed in the core once all that was typed is there. */
  async #leave(path: string): Promise<void> {
    if (path === '') return;
    await this.#sent;
    await this.#try(() => this.#bridge.closeEditedFile(path));
  }

  #keepEarly(file: EditedFile): void {
    const before = this.#early[file.path];
    const kept = file.text === null && before?.generation === file.generation ? before : file;
    const { text, changes, byOthers } = kept;
    this.#early[file.path] = { ...file, text, changes, byOthers };
  }

  /** The core says how the file stands, with a text if there is a new one. */
  #take(file: EditedFile): void {
    if (file.generation < this.#generation) return;

    if (file.text != null && file.generation !== this.#generation) {
      this.#generation = file.generation;
      this.buffer?.replace(file.text, file.changes);
      // Lines that only went away leave nothing to mark.
      const come = file.byOthers ? file.changes.filter((one) => one.newTo > one.newFrom) : [];
      if (come.length > 0) {
        this.buffer?.addChanges(come.map((one) => ({ from: one.newFrom + 1, to: one.newTo })));
      }
      this.#changed();
    }
    const number = file.status.kind === 'conflict' ? file.status.number : null;
    if (number === null || !this.#isAt(number)) this.overlaps = null;
    this.status = file.status;
    this.canTakeBack = file.canTakeBack;
  }

  #isAt(number: number): boolean {
    return this.status.kind === 'conflict' && this.status.number === number;
  }

  #typed(text: string): void {
    this.#changed();
    if (!this.shown) return;
    this.#revision += 1;
    const sent = this.#bridge.editFile(this.path, this.#generation, this.#revision, text);
    this.#sent = Promise.all([this.#sent, sent.catch(() => this.#help.onFailure())]);
  }

  /** The text is another one, whoever changed it. */
  #changed(): void {
    const { buffer } = this;
    if (!buffer) return;
    this.#version += 1;
    this.changes = buffer.changes;
    this.change = Math.max(0, Math.min(this.change, this.changes.length - 1));
    if (this.document !== null) this.document = buffer.text;
    if (this.search.shown) {
      this.search.found(buffer.find(this.search.query));
      this.hitLines = buffer.hitLines;
    }
    this.problems = buffer.problems;
    this.#askNames(NAMES_AFTER_MS);
    this.#askProblems(PROBLEMS_AFTER_MS);
  }

  #moved(): void {
    const { buffer } = this;
    if (!buffer) return;
    this.cursor = buffer.place;
    this.selected = buffer.selected;
    this.#seeProblem();
  }

  #markPlace(place: LinePlace): void {
    const { buffer } = this;
    if (!buffer) return;
    const { text } = buffer;
    const start =
      editedLines(text, place)[0]?.from ?? findPlace(text, place).from + (place.edits?.first ?? 0);
    const lines = [place, ...(place.others ?? [])]
      .flatMap((one) => editedLines(text, one))
      .sort((one, other) => one.from - other.from)
      .filter((one, index, all) => one.from > (all[index - 1]?.to ?? 0));
    buffer.markChanges(lines);
    this.changes = buffer.changes;
    const at = this.changes.findIndex(({ from, to }) => from <= start && start <= to);
    if (at !== -1) this.showChange(at);
    else this.goToLine(start);
  }

  /** Asks the language server for the colours of the names, once the text rests on the disk. */
  #askNames(after: number): void {
    clearTimeout(this.#naming);
    this.#naming = setTimeout(() => {
      const { path } = this;
      const version = this.#version;
      if (this.status.kind !== 'saved') {
        if (this.status.kind === 'unsaved') this.#askNames(NAMES_AFTER_MS);
        return;
      }
      void this.#bridge
        .codeTokens(path)
        .then((tokens) => {
          // It may have been switched on or off since.
          if (path === this.path) this.#hasServer = tokens !== null;
          if (tokens && path === this.path && version === this.#version) {
            this.buffer?.setTokens(tokens);
          }
        })
        .catch(() => {});
    }, after);
  }

  /** Which problem the cursor stands at; the worst one if there are several. */
  #seeProblem(): void {
    const offset = this.buffer?.offset ?? -1;
    const here = this.problems.filter(({ from, to }) => from <= offset && offset <= to);
    this.problem = here.find(({ kind }) => kind === 'error') ?? here[0] ?? null;
  }

  /** Asks the language server what is wrong in the text, saved or not, one question at a time:
   * in a large file it takes seconds. */
  #askProblems(after: number): void {
    clearTimeout(this.#checking);
    this.#checking = setTimeout(() => void this.#check(), after);
  }

  async #check(): Promise<void> {
    const { buffer, path } = this;
    if (!buffer || !this.shown) return;
    if (this.#isChecking) {
      this.#checkAgain = true;
      return;
    }

    this.#isChecking = true;
    const version = this.#version;
    const found = await this.#bridge.codeProblems(path, buffer.text).catch(() => null);
    this.#isChecking = false;
    if (this.#checkAgain) {
      this.#checkAgain = false;
      this.#askProblems(0);
    }
    // The text went on meanwhile: the next answer is about it.
    if (buffer !== this.buffer || version !== this.#version) return;

    buffer.setProblems(found ?? []);
    this.problems = buffer.problems;
    this.#seeProblem();
  }

  #here(): Stop {
    return { path: this.path, projectPath: this.projectPath, ...this.cursor };
  }

  async #goTo(stop: Stop): Promise<boolean> {
    const { path, projectPath, line, column } = stop;
    if (path !== this.path) {
      if (!(await this.#show(path, projectPath, null))) return false;
      this.showDocument(line === 0);
    }
    this.buffer?.goTo({ line, column });
    return true;
  }

  #indentAt(line: number): number {
    return (this.buffer?.text.split('\n')[line - 1] ?? '').search(/\S|$/);
  }

  #inTurn<T>(work: () => Promise<T>): Promise<T> {
    const done = this.#turn.then(work);
    this.#turn = done.catch(() => {});
    return done;
  }

  async #try(work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch {
      this.#help.onFailure();
    }
  }
}
