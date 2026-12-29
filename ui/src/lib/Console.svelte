<script lang="ts">
  // The console of the selected session: its conversation and the field to write in
  // (spec 0001, K1 to K9).
  import Button from './Button.svelte';
  import ConversationSkeleton from './ConversationSkeleton.svelte';
  import type BoardingPass from './BoardingPass.svelte';
  import EmptyConversation from './EmptyConversation.svelte';
  import CompactedNotice from './CompactedNotice.svelte';
  import LoginNotice from './LoginNotice.svelte';
  import { onDestroy, tick, untrack, type ComponentProps, type Snippet } from 'svelte';
  import AnswerCopy from './AnswerCopy.svelte';
  import SentPastes from './SentPastes.svelte';
  import { commitTime } from './gitTime';
  import AnswerText from './AnswerText.svelte';
  import { MOTION_FAST, MOTION_MEDIUM, motionDuration, pop } from './motion';
  import { cubicOut } from 'svelte/easing';
  import { onContentResize } from './contentResize';
  import MarkedScrollbar from './MarkedScrollbar.svelte';
  import type { Entry, Locale, Notice, PermissionMode, Template } from './bridge';
  import { editOf, insertedAt, pasteLabel, withTemplate } from './composer.svelte';
  import ComposerAttachments from './ComposerAttachments.svelte';
  import ComposerDropTarget from './ComposerDropTarget.svelte';
  import FavoriteStar from './FavoriteStar.svelte';
  import type { FavoritesState } from './favorites.svelte';
  import { spaced, type DictationState } from './dictation.svelte';
  import DictationControl from './DictationControl.svelte';
  import DictationWave from './DictationWave.svelte';
  import type { Translate } from './i18n';
  import InputHistoryPopup from './InputHistoryPopup.svelte';
  import {
    endOfFirstLine,
    historyOf,
    isOnFirstLine,
    isOnLastLine,
    stepNewer,
    stepOlder,
    textOfWalk,
  } from './inputHistory';
  import type { HistoryWalk } from './inputHistory';
  import { modeName } from './permissionMode';
  import PermissionRequest from './PermissionRequest.svelte';
  import { QuestionDraft } from './questionDraft.svelte';
  import QuestionRequest from './QuestionRequest.svelte';
  import QuestionStage from './QuestionStage.svelte';
  import QueuedEditor from './QueuedEditor.svelte';
  import QueuedMessages from './QueuedMessages.svelte';
  import TurnActivity from './TurnActivity.svelte';
  import BackgroundCounter from './BackgroundCounter.svelte';
  import { clearMarks, firstMatchInView, firstPlace, markHits } from './searchMarks';
  import SessionDetailsBar from './SessionDetailsBar.svelte';
  import ContextDialog from './ContextDialog.svelte';
  import { ContextKept } from './contextKept.svelte';
  import { findMatches, matchWithExcerpt } from './sessionSearch';
  import { SessionSearchState } from './sessionSearch.svelte';
  import SlashCommandPopup from './SlashCommandPopup.svelte';
  import TemplatesPopup from './TemplatesPopup.svelte';
  import SkillName from './SkillName.svelte';
  import { placeInView } from './scrollPlace';
  import { commandOf, needsTerminal, splitCommand, towerCommand } from './slashCommands';
  import { SlashOffer } from './slashOffer.svelte';
  import type { TerminalsState } from './terminals.svelte';
  import TerminalView from './TerminalView.svelte';
  import BashChanges from './BashChanges.svelte';
  import type { LinePlace } from './linePlace';
  import type { OpenOptions } from './fileView.svelte';
  import ToolLine from './ToolLine.svelte';
  import WorkflowPanel from './WorkflowPanel.svelte';
  import WorktreeCard from './WorktreeCard.svelte';
  import { agentGroups } from './agentGroups';
  import ToolPictures from './ToolPictures.svelte';
  import PdfCard from './PdfCard.svelte';
  import { pdfsBelow, picturesBelow } from './picturesBelow';
  import { UndoHistory } from './undoHistory';
  import { DRAWN_EVENT } from './mermaid';
  import { ToolPicturesState } from './toolPicturesState.svelte';
  import MessageImageDialog from './MessageImageDialog.svelte';
  import MessageImages from './MessageImages.svelte';
  import { MessageImagesState, withoutImageMarks, type LookedImage } from './messageImages.svelte';
  import type { SessionsState } from './sessions.svelte';

  let {
    sessions,
    terminals,
    t,
    locale,
    modes = [],
    search = new SessionSearchState(),
    aside = false,
    dictation,
    favorites,
    bashChanges = true,
    pass,
    onOpenFile = () => {},
    over,
    covered = false,
  }: {
    sessions: SessionsState;
    terminals: TerminalsState;
    t: Translate;
    locale: Locale;
    /** The permission modes a session can change to. */
    modes?: PermissionMode[];
    /** The search in the conversation. Handed in if something else opens it, too. */
    search?: SessionSearchState;
    /** Another view of the session is shown in place of the conversation (spec 0019). */
    aside?: boolean;
    /** The answers the user kept. Without it no answer has a star. */
    favorites?: FavoritesState;
    /** The dictation into the message. Without it there is no microphone. */
    dictation?: DictationState;
    /** What a Bash command changed stands below its line. */
    bashChanges?: boolean;
    /** What the boarding pass of a new session says besides its details. */
    pass?: Omit<ComponentProps<typeof BoardingPass>, 't' | 'details'>;
    /** Shows a file of the session in the viewer. */
    /** `pdfFile` picks one of the files that lie in a PDF. */
    onOpenFile?: (
      path: string,
      place?: LinePlace | null,
      pdfFile?: number,
      options?: OpenOptions,
    ) => void;
    /** Lies over the conversation; the field for the message stays. */
    over?: Snippet;
    /** Something does lie over it: the conversation cannot be reached meanwhile. */
    covered?: boolean;
  } = $props();

  let scroller = $state<HTMLDivElement>();
  // The view follows new text as long as the user has not scrolled up.
  let following = $state(true);

  const session = $derived(sessions.selected);

  let field = $state<HTMLTextAreaElement>();
  let historySearch = $state<InputHistoryPopup>();
  // Where the arrow keys stand in the earlier inputs, or `null` while the user writes.
  let walk = $state<HistoryWalk | null>(null);

  /** The conversation is on its way; a skeleton stands in for it. */
  const awaited = $derived(sessions.conversation.length === 0 && sessions.loadingConversation);

  /** The dialog of what fills the context (spec 0040). Another session closes it. */
  let contextOpen = $state(false);
  /** What it shows and how it was left, so it comes back so from a file opened in it. */
  let contextKept = $state(new ContextKept());
  $effect(() => {
    void sessions.selectedId;
    contextOpen = false;
  });

  // The pictures Claude read or wrote. Another session has its own.
  const pictures = $derived.by(() => {
    void sessions.selectedId;
    return new ToolPicturesState((id) => sessions.loadToolPicture(id));
  });
  // The images the user sent along or that wait to go. Another session has its own.
  const messageImages = $derived.by(() => {
    void sessions.selectedId;
    return new MessageImagesState((id) => sessions.loadMessageImage(id));
  });
  /** The images that are shown large, and the one to start with. */
  let looked = $state<{ images: LookedImage[]; start: number } | null>(null);
  $effect(() => {
    void sessions.selectedId;
    looked = null;
  });

  /** What was picked so far, per request of Claude: it stays while the user looks elsewhere. */
  // Nothing is drawn from the map itself, only from the drafts in it.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const questionDrafts = new Map<string, QuestionDraft>();

  /** Claude's questions that wait for the user, the first set of them (spec 0047). */
  const asked = $derived.by(() => {
    for (const entry of sessions.conversation) {
      if (entry.kind !== 'question' || entry.answer.kind !== 'open') continue;

      let draft = questionDrafts.get(entry.requestId);
      if (!draft) {
        draft = new QuestionDraft(entry.questions);
        questionDrafts.set(entry.requestId, draft);
      }
      return { requestId: entry.requestId, draft };
    }
    return null;
  });

  /** They fill the view, unless the user reads or searches the conversation. */
  const staged = $derived(
    asked !== null &&
      !asked.draft.away &&
      !asked.draft.sending &&
      !search.shown &&
      !covered &&
      !awaited,
  );

  async function answerAsked() {
    if (asked === null) return;

    const { requestId, draft } = asked;
    draft.sending = true;
    following = true;
    const taken = await sessions.answerQuestions(requestId, draft.result);
    if (taken) questionDrafts.delete(requestId);
    else draft.sending = false;
    focusField();
  }

  function readConversation() {
    if (asked === null) return;

    asked.draft.away = true;
    focusField();
  }

  function backToAsked() {
    if (asked !== null) asked.draft.away = false;
    search.close();
  }

  /** The keyboard goes back to the message once the stage is gone. */
  function focusField() {
    void tick().then(() => {
      if (!staged && !aside) field?.focus();
    });
  }

  // A session that just began, fresh or after `/clear`, waits for its first message.
  $effect(() => {
    if (sessions.begunId === null || sessions.begunId !== sessions.selectedId) return;

    sessions.begunId = null;
    focusField();
  });

  const imageName = (index: number) => t('console.attachment.image', { number: `${index + 1}` });

  /** Shows an image of a message that was sent or waits. */
  function lookAtSent(ids: string[], start: number) {
    const images = messageImages;
    looked = {
      images: ids.map((id, index) => ({ name: imageName(index), load: () => images.load(id) })),
      start,
    };
  }

  /** Shows an image that hangs on a message the user is still writing. */
  function lookAtWritten(id: string, start: number) {
    looked = {
      images: sessions.composer
        .images(id)
        .map((image, index) => ({ name: imageName(index), load: async () => image.url })),
      start,
    };
  }

  const below = $derived(picturesBelow(sessions.conversation));
  const pdfs = $derived(pdfsBelow(sessions.conversation));

  const history = $derived(historyOf(sessions.conversation, session?.queued));

  /** The view glides to the end after a click on the jump; on its way it is not behind. */
  let jumping = false;

  /** Where the view stood at its last scroll. */
  let lastTop = 0;

  /** How long after a wheel, a key or a pointer a move of the view counts as the user's. */
  const BY_HAND_MILLISECONDS = 1000;
  /** How long the view may glide on after a finger swiped it and let go. */
  const SWIPE_GLIDE_MILLISECONDS = 3000;
  /** Until when a move of the view counts as the user's. */
  let handUntil = -Infinity;
  /** The pointer is down in the view, or a finger lies on it and whether it has moved. */
  let handDown = false;
  let fingerDown = false;
  let fingerMoved = false;

  function byHand(milliseconds = BY_HAND_MILLISECONDS) {
    handUntil = Math.max(handUntil, performance.now() + milliseconds);
  }

  /** Whether the user moves the view right now, and not a layout that changed under it. */
  function movedByHand(): boolean {
    return handDown || fingerDown || performance.now() < handUntil;
  }

  /** Whether the end of the conversation is in sight. */
  function atEnd(view: HTMLElement): boolean {
    return view.scrollHeight - view.scrollTop - view.clientHeight < 40;
  }

  function onScroll() {
    if (!scroller) return;
    const movedUp = scroller.scrollTop < lastTop;
    lastTop = scroller.scrollTop;

    if (atEnd(scroller)) {
      const glided = jumping;
      jumping = false;
      following = true;
      // Near the end is not at it: a layout that moved the view a little, less than what
      // counts as leaving, would hide the last lines until something else brings them back.
      const gap = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
      if (gap > 1 && !glided && !movedByHand() && arrived === null) {
        scroller.scrollTo({ top: scroller.scrollHeight });
      }
    } else if (movedUp && !jumping && movedByHand()) {
      // Only the user leaves the end. A layout that pushes the view up does not, even if
      // all is as high as before by now: the room around the conversation is drawn anew
      // whenever any session says something. A search or a favorite says so itself.
      following = false;
    } else if (following && !jumping && arrived === null) {
      // The end is farther away without that: the conversation has grown below the view, or
      // the layout pushed the view up. The view goes after it.
      scroller.scrollTo({ top: scroller.scrollHeight });
    }
  }

  /** How long the glide to the end takes. */
  const GLIDE_MILLISECONDS = MOTION_MEDIUM;
  /** The frame of the glide that comes next. */
  let glide = 0;

  /** Brings the user back to the end, from where the view follows new text again. It glides
   *  there frame by frame: the engine of the window may jump even when asked to scroll
   *  smoothly. The end is measured anew in each frame, so text that comes meanwhile counts. */
  function toEnd() {
    if (!scroller) return;
    const view = scroller;
    following = true;
    arrived = null;
    jumping = true;

    const duration = motionDuration(GLIDE_MILLISECONDS);
    const from = view.scrollTop;
    const started = performance.now();
    const step = (now: number) => {
      const progress = duration === 0 ? 1 : Math.min(1, (now - started) / duration);
      const end = view.scrollHeight - view.clientHeight;
      view.scrollTop = from + (end - from) * cubicOut(progress);
      if (progress < 1) {
        glide = requestAnimationFrame(step);
        return;
      }
      jumping = false;
      onScroll();
    };
    cancelAnimationFrame(glide);
    glide = requestAnimationFrame(step);
  }

  /** The user took the wheel: the glide stops, and the view is where it is. */
  function stopJumping() {
    if (!jumping) return;
    cancelAnimationFrame(glide);
    jumping = false;
    if (scroller) {
      lastTop = scroller.scrollTop;
      following = atEnd(scroller);
    }
  }

  $effect(() => {
    // Runs whenever the conversation or the waiting messages change.
    void sessions.conversation;
    void session?.queued;

    // While the view glides to the end, the glide takes it there.
    if (following && !jumping) {
      void tick().then(() => {
        // Meanwhile the view may have gone to a favorite.
        if (arrived === null) scroller?.scrollTo({ top: scroller.scrollHeight });
      });
    }
  });

  // A diagram is drawn after its answer is there, and makes it higher: the end stays in sight.
  // The same goes for all that gets its height late: an image, a waiting message, the room
  // the composer leaves.
  $effect(() => {
    const view = scroller;
    if (!view) return;
    const follow = () => {
      if (following && !jumping && arrived === null) view.scrollTo({ top: view.scrollHeight });
    };
    view.addEventListener(DRAWN_EVENT, follow);
    const stop = onContentResize(view, follow);

    // What tells a move of the user from one of the layout. The scroll bar lies beside the
    // view, in the room around it.
    const room = view.parentElement ?? view;
    const wheel = (event: WheelEvent) => {
      // Only a turn upwards leaves the end. One downwards goes to it: if the layout pushes
      // the view up right after, that is not the user's move.
      if (event.deltaY < 0) byHand();
      stopJumping();
    };
    const down = (event: PointerEvent) => {
      // Only the main button drags the view. Behind the menu of the right one the engine of
      // the window never tells that the button was let go.
      if (event.button !== 0) return;
      // In a field, as that of a waiting message, it moves the caret, as the keys do.
      if (event.target instanceof Element && event.target.closest('textarea, input, button')) {
        return;
      }
      handDown = true;
      byHand();
    };
    const up = () => {
      // A click elsewhere in the window, as on another session, does not move the view.
      if (!handDown) return;
      handDown = false;
      byHand();
    };
    // A finger: the pointer is taken away as soon as it scrolls, so the touch itself tells.
    const touch = () => {
      fingerDown = true;
      fingerMoved = false;
      stopJumping();
    };
    const swipe = () => (fingerMoved = true);
    const lift = (event: TouchEvent) => {
      if (event.touches.length > 0) return;
      fingerDown = false;
      // After a swipe the view glides on by itself; a tap moves nothing.
      byHand(fingerMoved ? SWIPE_GLIDE_MILLISECONDS : BY_HAND_MILLISECONDS);
    };
    view.addEventListener('wheel', wheel, { passive: true });
    view.addEventListener('touchstart', touch, { passive: true });
    view.addEventListener('touchmove', swipe, { passive: true });
    view.addEventListener('touchend', lift);
    view.addEventListener('touchcancel', lift);
    room.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      view.removeEventListener(DRAWN_EVENT, follow);
      view.removeEventListener('wheel', wheel);
      view.removeEventListener('touchstart', touch);
      view.removeEventListener('touchmove', swipe);
      view.removeEventListener('touchend', lift);
      view.removeEventListener('touchcancel', lift);
      room.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      stop();
    };
  });

  // What Bash commands changed comes or goes all over the conversation at once. What was in
  // sight stays there: the end, or the entry at the upper edge. The window's engine does not
  // see to that itself.
  let changesDrawn: boolean | null = null;
  $effect.pre(() => {
    const on = bashChanges;
    untrack(() => {
      const switched = changesDrawn !== null && changesDrawn !== on;
      changesDrawn = on;
      if (!switched || !scroller) return;

      const view = scroller;
      const toEnd = following;
      const edge = view.getBoundingClientRect().top;
      const entry = [...view.children].find((child) => child.getBoundingClientRect().bottom > edge);
      const top = entry?.getBoundingClientRect().top ?? 0;
      void tick().then(() => {
        if (toEnd) view.scrollTop = view.scrollHeight;
        else if (entry) view.scrollTop += entry.getBoundingClientRect().top - top;
      });
    });
  });

  /** The favorite the view has just gone to, marked for a moment. */
  let arrived = $state<number | null>(null);

  // Another session starts at its end.
  $effect(() => {
    void sessions.selectedId;
    following = true;
    arrived = null;
    lastTop = 0;
  });

  // The user wants to see a favorite where it was given.
  $effect(() => {
    const wanted = favorites?.wanted;
    const conversation = sessions.conversation;
    if (!favorites || !wanted || aside || !scroller) return;
    // The conversation is still on its way.
    if (wanted.sessionId !== sessions.selectedId || awaited) return;

    const place = favorites.placeIn(conversation);
    untrack(() => (favorites.wanted = null));
    if (place === -1) return;

    if (asked !== null) asked.draft.away = true;
    following = false;
    arrived = place;
    const entry = scroller.querySelectorAll(':scope > *')[place];
    // A long answer is shown from its beginning, not from its middle.
    entry?.scrollIntoView({ block: placeInView(entry.clientHeight, scroller.clientHeight) });
  });

  // Another session has its own earlier inputs.
  $effect(() => {
    void sessions.selectedId;
    walk = null;
    historySearch?.hide();
  });

  // The search in the conversation (umfang.md, "Suche in der Session").
  const searchable = $derived(session != null && session.state !== 'inTerminal' && !aside);
  /** The places of the entries that hold the text, while the search is open. */
  const matches = $derived(
    search.shown && searchable
      ? findMatches(
          sessions.conversation,
          search.query,
          search.lens,
          bashChanges ? (session?.projectPath ?? '') : null,
        )
      : [],
  );
  // The search the current hit was chosen for. Not shown, so no state.
  let chosenFor = '';
  // The hit the view was last moved to.
  let movedTo = '';

  // A new text, another lens or another session: the search starts at the first hit in view,
  // or at the hit the search over all sessions asked for. More text in the conversation
  // leaves the current hit where it is.
  $effect(() => {
    const found = matches;
    const wanted = search.wanted;
    const chosen = `${sessions.selectedId}\n${search.lens}\n${search.query}`;
    if (!search.shown) chosenFor = '';
    // Without a hit there is nothing to choose yet: the conversation may still be on its way.
    if (!search.shown || !scroller || found.length === 0) return;

    const conversation = scroller;
    untrack(() => {
      if (wanted !== null) {
        search.position =
          matchWithExcerpt(sessions.conversation, found, wanted) ?? found.length - 1;
        search.wanted = null;
      } else if (chosen !== chosenFor) {
        search.position = firstMatchInView(conversation, found);
      } else {
        search.position = Math.min(search.position, found.length - 1);
      }
      chosenFor = chosen;
    });
  });

  // Marks the hits and brings the current one into view.
  $effect(() => {
    const found = matches;
    const position = search.position;
    // An answer that is still being written is drawn anew: its marks have to follow.
    const conversation = sessions.conversation;
    const query = search.query;
    const hit = `${sessions.selectedId}\n${search.lens}\n${query}\n${found[position]}`;
    if (!scroller) return;
    if (!search.shown) {
      clearMarks(scroller);
      movedTo = '';
      return;
    }

    const drawn = scroller;
    const mark = () => {
      const current = markHits(drawn, found, position, query);
      if (!current || hit === movedTo) return;

      movedTo = hit;
      // In an entry higher than the view the text itself has to come into view.
      const place = current.clientHeight > drawn.clientHeight ? firstPlace(current, query) : null;
      // The user reads at the hit now; at the end of the conversation the view follows again.
      following = false;
      (place ?? current).scrollIntoView({ block: 'center' });
      following = atEnd(drawn);
      lastTop = drawn.scrollTop;
    };

    const entry = found[position] === undefined ? undefined : conversation[found[position]];
    if (entry?.kind !== 'question' && (entry?.kind !== 'tool' || !entry.changes)) {
      mark();
      return;
    }
    // The files that changed and the questions open for the search first.
    let outdated = false;
    void tick().then(() => {
      if (!outdated) mark();
    });
    return () => (outdated = true);
  });

  onDestroy(() => clearMarks(scroller));

  // The bar of the search stands in the head of the session, outside of the console: it gets
  // the number of hits from here, and the keyboard comes back to the field when it closes.
  $effect(() => {
    search.total = matches.length;
  });
  let searchWasShown = false;
  $effect(() => {
    const shown = search.shown;
    if (searchWasShown && !shown) field?.focus();
    searchWasShown = shown;
  });

  function closeSearch() {
    search.close();
    field?.focus();
  }

  /** Ctrl+F opens the search, unless a dialog lies above the console. */
  function onWindowKeydown(event: KeyboardEvent) {
    // These keys move the view up when it has the keyboard. In a field they move the caret.
    const inField = event.target instanceof HTMLElement && event.target.matches('textarea, input');
    const pageUp = event.key === ' ' && event.shiftKey;
    if (!inField && (pageUp || ['PageUp', 'ArrowUp', 'Home', 'Tab'].includes(event.key))) byHand();

    const onlyControl = event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey;
    if (!onlyControl || event.key.toLowerCase() !== 'f' || !searchable) return;
    if (document.querySelector('[aria-modal="true"]') !== null) return;

    event.preventDefault();
    search.open();
  }

  async function send() {
    if (dictation?.soon && spoken !== null) {
      sessions.draft = spoken.message;
      dictation.holdBack();
    }

    // The text with its images and with the large texts that were pasted into it.
    const composed = sessions.composer.compose(sessions.selectedId, sessions.draft);
    if (composed.text.trim() === '' && composed.images.length === 0) return;

    sessions.draft = '';
    if (sessions.selectedId !== null) undoHistory.forget(sessions.selectedId);
    walk = null;
    following = true;
    if (composed.images.length > 0 || composed.shown !== null) {
      await sessions.sendComposed(composed);
      return;
    }
    await run(composed.text);
  }

  // What Ctrl+Z takes back, whether it was typed, pasted or put there by Tower.
  const undoHistory = new UndoHistory();
  /** An accent or an input method is not done yet: what it shows meanwhile is no step. */
  let composing = false;

  function noteDraft(id: string | null, draft: string) {
    if (id !== null && !composing) undoHistory.note(id, draft);
  }

  $effect(() => noteDraft(sessions.selectedId, sessions.draft));

  function stepDraft(direction: 'undo' | 'redo') {
    const id = sessions.selectedId;
    if (id === null) return;

    noteDraft(id, sessions.draft);
    const step = direction === 'undo' ? undoHistory.undo(id) : undoHistory.redo(id);
    if (step === null) return;

    walk = null;
    offer.textChanged();
    sessions.draft = step.text;
    void tick().then(() => field?.setSelectionRange(step.caret, step.caret));
  }

  /** Ctrl+Z takes back, Ctrl+Shift+Z and Ctrl+Y bring again. Says whether it was one of them. */
  function onUndoKey(event: KeyboardEvent): boolean {
    if (!event.ctrlKey || event.altKey || event.metaKey) return false;

    const key = event.key.toLowerCase();
    const redo = (key === 'z' && event.shiftKey) || (key === 'y' && !event.shiftKey);
    if (key !== 'z' && !redo) return false;

    event.preventDefault();
    stepDraft(redo ? 'redo' : 'undo');
    return true;
  }

  /** The same from the menu of the right mouse button. */
  function onBeforeInput(event: InputEvent) {
    if (event.inputType !== 'historyUndo' && event.inputType !== 'historyRedo') return;

    event.preventDefault();
    stepDraft(event.inputType === 'historyUndo' ? 'undo' : 'redo');
  }

  /** Puts a text into the message where the caret stands, e.g. the mentions of dropped files. */
  function insertIntoDraft(added: string) {
    const draft = sessions.draft;
    const start = field?.selectionStart ?? draft.length;
    const end = field?.selectionEnd ?? draft.length;
    const text = insertedAt(draft, start, end, added);
    const caret = text.length - (draft.length - end);

    walk = null;
    sessions.draft = text;
    void tick().then(() => {
      field?.focus();
      field?.setSelectionRange(caret, caret);
    });
  }

  /** The field of the waiting message that is being edited, and whether it was used last. */
  let queuedEditor = $state<QueuedEditor>();
  let writesInEditor = false;

  /** Where the user writes: in the waiting message that is being edited, or in the next one. */
  function editorInUse(): QueuedEditor | null {
    return writesInEditor && sessions.editedIndex !== null ? (queuedEditor ?? null) : null;
  }

  function insertWhereWritten(added: string) {
    const editor = editorInUse();
    if (editor) editor.insert(added);
    else insertIntoDraft(added);
  }

  /**
   * A message that the spoken word sends in a moment: what stands in the field until then,
   * with the word, and what goes out. If the user stops it, the sentence is still whole.
   */
  let spoken: { sessionId: string; draft: string; message: string } | null = null;

  /**
   * Puts what was dictated where the caret stands, in the session it was spoken for, and
   * sends the message if that is wanted.
   */
  function insertDictated(text: string, sessionId: string, sendNow: boolean, told: string | null) {
    // On the stage of a question the keyboard is not in the message.
    if (!field || staged || sessionId !== sessions.selectedId) {
      sessions.addToDraft(sessionId, text);
      return;
    }
    // Speaking never takes over a waiting message: the user does that.
    const editor = editorInUse();
    if (editor) {
      editor.insert(text);
      return;
    }

    const { value, selectionStart, selectionEnd } = field;
    const before = value.slice(0, selectionStart);
    const after = value.slice(selectionEnd);
    // Nothing but the word that sends was said: the message goes out as it is.
    if (told !== '') {
      const added = spaced(text, before, after);
      field.focus();
      // As if it was typed, so the caret ends up behind it.
      const typed = document.execCommand?.('insertText', false, added) ?? false;
      if (!typed) insertIntoDraft(added);
    }
    if (sendNow) void send();
    if (told === null) return;

    const message = told === '' ? value : before + spaced(told, before, after) + after;
    spoken = { sessionId, draft: sessions.draft, message };
    dictation?.sendSoon(() => void send());
  }

  $effect(() => {
    const listening = dictation;
    if (!listening) return;

    listening.take = insertDictated;
    return () => (listening.take = null);
  });

  // What the user writes while speech is recognized, or before the message has gone out, keeps
  // it from being sent.
  $effect(() => {
    const { draft, selectedId } = sessions;
    dictation?.messageChanged();
    if (draft !== spoken?.draft || selectedId !== spoken.sessionId) dictation?.holdBack();
  });

  /** An image from the clipboard goes along with the message; a large text becomes a placeholder. */
  function onPaste(event: ClipboardEvent) {
    const pasted = sessions.composer.paste(
      sessions.selectedId,
      event.clipboardData,
      pasteLabel(t, locale),
    );
    if (pasted.handled) event.preventDefault();
    if (pasted.insert !== null) insertIntoDraft(pasted.insert);
  }

  // What Claude Code expects the user to write next. It stands in the empty field like a
  // placeholder, as in Claude Code's own terminal: Tab or the right arrow takes it over,
  // anything else that is typed takes its place.
  const suggestion = $derived(sessions.draft === '' ? (session?.suggestion ?? null) : null);

  /** Takes the suggestion over into the field. Says whether the key was meant for it. */
  function onSuggestionKey(event: KeyboardEvent): boolean {
    if (suggestion === null) return false;
    if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return false;
    if (event.key !== 'Tab' && event.key !== 'ArrowRight') return false;

    event.preventDefault();
    const text = suggestion;
    walk = null;
    sessions.draft = text;
    void tick().then(() => field?.setSelectionRange(text.length, text.length));
    return true;
  }

  function takeTemplate(template: Template) {
    walk = null;
    sessions.draft = withTemplate(sessions.draft, template);
    field?.focus();
  }

  /**
   * Hands a message to the session, or to its real terminal if it needs one. A command of
   * Tower's own goes to neither: Tower runs it.
   */
  async function run(text: string) {
    const own = towerCommand(text, sessions.commands);
    if (own) {
      await sessions.runTowerCommand(own);
      return;
    }

    // A command with a menu of its own runs in a real terminal.
    const session = sessions.selected;
    if (session && needsTerminal(text, sessions.commands)) {
      await terminals.open(session.id, text.trim());
      return;
    }

    await sessions.send(text);
  }

  const offer = new SlashOffer(
    () => sessions.draft,
    (text) => {
      sessions.draft = text;
      field?.focus();
    },
    () => sessions.commands,
  );

  // A process names its commands when it starts: read them anew each time a command begins.
  const naming = $derived(offer.typed !== null);
  $effect(() => {
    if (naming) void untrack(() => sessions.loadCommands());
  });

  /** The fixed choices of a command of the session, e.g. the models of `model`. */
  function argumentsOf(name: string): string[] {
    return sessions.commands.find((command) => command.name === name)?.arguments ?? [];
  }

  function onKeydown(event: KeyboardEvent) {
    // As in Claude Code's own terminal: Shift+Tab goes on to the next permission mode.
    const onlyShift = event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;
    if (event.key === 'Tab' && onlyShift && !event.isComposing) {
      event.preventDefault();
      void sessions.nextPermissionMode();
      return;
    }

    if (!event.isComposing && onSuggestionKey(event)) return;

    if (!event.isComposing && offer.onKey(event)) return;

    // Enter sends, Shift+Enter makes a new line. Not while a composition (e.g. an accent
    // or an input method) is still open.
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      void send();
      return;
    }

    if (event.isComposing) return;

    if (onUndoKey(event)) return;

    const onlyControl = event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey;
    // Ctrl+X stops the turn that is running. With text selected it stays "cut".
    const atWork = session?.state === 'working' || session?.state === 'needsYou';
    const nothingSelected = field?.selectionStart === field?.selectionEnd;
    if (onlyControl && event.key.toLowerCase() === 'x' && atWork && nothingSelected) {
      event.preventDefault();
      void sessions.stopTurn();
      return;
    }

    if (onlyControl && event.key.toLowerCase() === 'r') {
      event.preventDefault();
      historySearch?.show();
      return;
    }

    if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;

    if (event.key === 'ArrowUp') walkOlder(event);
    if (event.key === 'ArrowDown') walkNewer(event);
  }

  // Like a shell: the arrow keys leave the text only from its first or its last line, so the
  // caret still moves through a text of several lines.
  function walkOlder(event: KeyboardEvent) {
    if (!field || field.selectionStart !== field.selectionEnd) return;
    if (!isOnFirstLine(field.value, field.selectionStart)) return;

    const older = stepOlder(history, walk, sessions.draft);
    // Nothing older: the caret moves as usual.
    if (older === null || older === walk) return;

    event.preventDefault();
    const text = textOfWalk(history, older, sessions.draft);
    // The caret stays on the first line, so the next ArrowUp goes on.
    showWalk(older, text, endOfFirstLine(text));
  }

  function walkNewer(event: KeyboardEvent) {
    if (walk === null) return;
    if (!field || field.selectionStart !== field.selectionEnd) return;
    if (!isOnLastLine(field.value, field.selectionEnd)) return;

    event.preventDefault();
    const newer = stepNewer(walk);
    const text = textOfWalk(history, newer, walk.unsent);
    showWalk(newer, text, text.length);
  }

  function showWalk(next: HistoryWalk | null, text: string, caret: number) {
    walk = next;
    sessions.draft = text;
    void tick().then(() => field?.setSelectionRange(caret, caret));
  }

  function takeFromHistory(text: string) {
    walk = null;
    sessions.draft = text;
    field?.focus();
  }

  function noticeText(notice: Notice): string {
    switch (notice.kind) {
      case 'turnFailed':
        return t('console.notice.turn_failed', { reason: notice.reason });
      case 'loginNeeded':
        return t('console.notice.login_needed');
      case 'compacted':
        return t('console.notice.compacted');
      case 'turnStopped':
        return t('console.notice.turn_stopped');
      case 'processEnded':
        return t('console.notice.process_ended');
      case 'startFailed':
        return t('console.notice.start_failed', { reason: notice.reason });
      case 'modeRefused':
        return t('console.notice.mode_refused', {
          mode: modeName(notice.mode, t),
          reason: notice.reason,
        });
    }
  }

  /** What a message of the user said in full: its pasted texts in place of their placeholders. */
  /** What the message says: its images stand below it as pictures, not as marks. */
  function shownText(entry: Extract<Entry, { kind: 'user' }>): string {
    return entry.images?.length ? withoutImageMarks(entry.text).text : entry.text;
  }

  function sentText(entry: Extract<Entry, { kind: 'user' }>): string {
    return (entry.pastes ?? []).reduce(
      (text, paste) => text.replace(paste.placeholder, () => paste.text),
      entry.text,
    );
  }

  /** Subagents started together stand as one panel (spec 0032, WG1). */
  const groups = $derived(agentGroups(sessions.conversation));

  /** The places of the entries one element shows: `count` that follow each other. */
  function placesFrom(first: number, count = 1): string {
    return Array.from({ length: count }, (_, step) => first + step).join(' ');
  }

  function key(entry: Entry, index: number): string {
    if (entry.kind === 'tool') return entry.id;
    if (entry.kind === 'permission' || entry.kind === 'question') return entry.requestId;
    return `${index}`;
  }
</script>

<svelte:window onkeydown={onWindowKeydown} />

{#if looked}
  <MessageImageDialog
    images={looked.images}
    start={looked.start}
    {locale}
    {t}
    onClose={() => (looked = null)}
  />
{/if}

{#if contextOpen && session}
  <ContextDialog
    load={() => sessions.loadContext()}
    {locale}
    {t}
    onClose={() => (contextOpen = false)}
    kept={contextKept}
    onOpenFile={(path) => {
      contextOpen = false;
      // "Zurück" in the viewer brings the dialog back as it was (KF3).
      const sessionId = session.id;
      onOpenFile(path, null, undefined, {
        onBack: () => (contextOpen = sessions.selectedId === sessionId),
      });
    }}
    skillFile={(name) => sessions.commands.find((command) => command.name === name)?.file ?? null}
  />
{/if}

<div class="console">
  {#if session?.state === 'inTerminal'}
    <TerminalView {terminals} sessionId={session.id} {t} />
  {:else}
    <!-- The conversation steps aside while another view of the session is shown. -->
    <div class="talk" class:aside inert={aside}>
      <!-- The scroll bar lies over the conversation's right edge. -->
      <div class="scroll-room">
        <!-- Another session gets a new element, so its conversation fades in. -->
        {#key sessions.selectedId}
          <div
            class="conversation"
            class:searching={search.shown}
            inert={covered || staged}
            bind:this={scroller}
            onscroll={onScroll}
          >
            {#if awaited}
              <ConversationSkeleton {t} />
            {/if}
            <!-- A block of its own: the board leaves with a transition when the first message
               comes, and that plays only if its own block goes. -->
            {#if sessions.conversation.length === 0 && !sessions.loadingConversation}
              <EmptyConversation {t} pass={{ project: '', ...pass, details: session?.details }} />
            {/if}
            {#each sessions.conversation as entry, index (key(entry, index))}
              {#if entry.kind === 'user'}
                {@const command = splitCommand(entry.text)}
                <div class="sent" data-entry={index}>
                  {#if command}
                    {@const known = commandOf(entry.text, sessions.commands)}
                    <!-- Without a blank between them, so the text stays as it was typed. -->
                    <div class="entry user">
                      <SkillName
                        name={command.name}
                        skill={known?.skill ?? false}
                        slash
                        title={known?.description ?? undefined}
                      />{command.rest}
                    </div>
                  {:else}
                    <!-- Without blanks around the text, so it stays as it was typed. -->
                    <!-- prettier-ignore -->
                    <div class="entry user">{#if entry.pastes?.length}<SentPastes text={shownText(entry)} pastes={entry.pastes} {t} />{:else}{shownText(entry)}{/if}{#if entry.images?.length}<MessageImages ids={entry.images.map((image) => image.id)} pictures={messageImages} {t} onLook={(at) => lookAtSent(entry.images?.map((image) => image.id) ?? [], at)} />{/if}</div>
                  {/if}
                  <div class="sent-by">
                    <AnswerCopy text={sentText(entry)} {t} label={t('console.user.copy')} inline />
                    {#if entry.sentSeconds != null}
                      <time datetime={new Date(entry.sentSeconds * 1000).toISOString()}>
                        {commitTime(entry.sentSeconds, locale)}
                      </time>
                    {/if}
                  </div>
                </div>
              {:else if entry.kind === 'assistant'}
                <div
                  data-entry={index}
                  class="entry assistant"
                  class:streaming={entry.streaming}
                  class:arrived={index === arrived}
                  onanimationend={(event) => {
                    if (event.target === event.currentTarget) arrived = null;
                  }}
                >
                  {#if favorites && session && !entry.streaming}
                    <FavoriteStar
                      kept={favorites.has(session.id, entry.text)}
                      {t}
                      onToggle={() => void favorites.toggle(session.id, entry.text)}
                    />
                  {/if}
                  {#if !entry.streaming}
                    <AnswerCopy text={entry.text} {t} />
                  {/if}
                  <AnswerText text={entry.text} streaming={entry.streaming} {t} />
                </div>
              {:else if entry.kind === 'tool' && groups.inside.has(entry.id)}
                <!-- It stands in the panel of the first agent started with it. -->
              {:else if entry.kind === 'tool'}
                {@const shown = below.get(entry.id)}
                {@const group = groups.byFirst.get(entry.id)}
                {@const pdf = pdfs.get(entry.id)}
                <div class="call" data-entry={placesFrom(index, group?.ids.length)}>
                  {#if group}
                    <WorkflowPanel
                      name={group.ids.length === 1 ? entry.name : t('workflow.agents')}
                      workflow={group.workflow}
                      mode="conversation"
                      {locale}
                      {t}
                      onOpen={() => sessions.showToolCall(entry.id)}
                      onAgent={(id) => sessions.showToolCall(id)}
                    />
                  {:else if entry.workflow}
                    <WorkflowPanel
                      name={entry.name}
                      workflow={entry.workflow}
                      mode="conversation"
                      {locale}
                      {t}
                      onOpen={() => sessions.showToolCall(entry.id)}
                      onAgent={(agent) => sessions.showToolCall(entry.id, agent)}
                    />
                  {:else}
                    <ToolLine
                      name={entry.name}
                      summary={entry.summary}
                      outcome={entry.outcome}
                      steps={entry.steps}
                      page={entry.page}
                      {t}
                      onOpen={() => sessions.showToolCall(entry.id)}
                    />
                  {/if}
                  {#if shown}
                    <ToolPictures
                      calls={shown}
                      {pictures}
                      {t}
                      onOpen={(path) =>
                        onOpenFile(path, null, undefined, {
                          group: shown.map((call) => call.path),
                        })}
                    />
                  {/if}
                  {#if pdf}
                    <PdfCard
                      path={pdf}
                      loadFacts={(path) => sessions.loadPdfFacts(path)}
                      loadData={(path) => sessions.loadPdf(path)}
                      {locale}
                      {t}
                      onOpen={(path, file) => onOpenFile(path, null, file)}
                    />
                  {/if}
                  {#if bashChanges && entry.changes}
                    <BashChanges
                      changes={entry.changes}
                      projectPath={session?.projectPath ?? ''}
                      query={matches[search.position] === index ? search.query : ''}
                      {t}
                      {onOpenFile}
                    />
                  {/if}
                  {#if entry.worktree}
                    <WorktreeCard
                      worktree={entry.worktree}
                      {locale}
                      query={matches[search.position] === index ? search.query : ''}
                      {t}
                      {onOpenFile}
                    />
                  {/if}
                </div>
              {:else if entry.kind === 'permission'}
                <PermissionRequest
                  place={index}
                  tool={entry.tool}
                  summary={entry.summary}
                  decision={entry.decision}
                  {t}
                  onDecide={(allow) => void sessions.decidePermission(entry.requestId, allow)}
                />
              {:else if entry.kind === 'question'}
                <QuestionRequest
                  place={index}
                  questions={entry.questions}
                  answer={entry.answer}
                  query={matches[search.position] === index ? search.query : ''}
                  {t}
                  onBack={backToAsked}
                />
              {:else if entry.notice.kind === 'loginNeeded'}
                <div class="entry" data-entry={index}>
                  <LoginNotice reason={entry.notice.reason} command={entry.notice.command} {t} />
                </div>
              {:else if entry.notice.kind === 'compacted'}
                <div class="entry" data-entry={index}>
                  <CompactedNotice summary={entry.notice.summary} {t} />
                </div>
              {:else}
                <div class="entry notice" role="status" data-entry={index}>
                  {noticeText(entry.notice)}
                </div>
              {/if}
            {/each}

            <!-- They come with the conversation they belong to, not before it. -->
            {#if session && session.queued.length > 0 && !awaited}
              <QueuedMessages
                messages={session.queued}
                imageIds={session.queuedImages}
                pictures={messageImages}
                onLook={lookAtSent}
                {t}
                onWithdraw={(index, text) => void sessions.withdrawQueued(index, text)}
                onMove={(index, text, to) => sessions.moveQueued(index, text, to)}
                edited={sessions.editedIndex}
                onEdit={(index, text) => void sessions.editQueued(index, text)}
              >
                {#snippet editor()}
                  <QueuedEditor
                    bind:this={queuedEditor}
                    composer={sessions.composer}
                    id={editOf(session.id)}
                    bind:text={sessions.editedText}
                    commands={sessions.commands}
                    onCommands={() => void sessions.loadCommands()}
                    {locale}
                    {t}
                    onSave={() => {
                      field?.focus();
                      void sessions.saveQueued();
                    }}
                    onLeave={() => {
                      field?.focus();
                      void sessions.leaveQueued();
                    }}
                    onFocus={() => (writesInEditor = true)}
                    onLook={(at) => lookAtWritten(editOf(session.id), at)}
                  />
                {/snippet}
              </QueuedMessages>
            {/if}
          </div>
        {/key}
        <MarkedScrollbar view={scroller} changes={sessions.conversation} onGrab={stopJumping} />
        {@render over?.()}
      </div>

      {#if session}
        <ComposerDropTarget
          composer={sessions.composer}
          projectPath={session.projectPath}
          {t}
          onInsert={insertWhereWritten}
        />
      {/if}

      <form
        class="composer"
        inert={staged}
        onsubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        {#if !following && !awaited && sessions.conversation.length > 0}
          <button
            type="button"
            class="to-end"
            aria-label={t('console.to_end')}
            title={t('console.to_end')}
            onclick={toEnd}
            transition:pop={{ duration: MOTION_FAST }}
          >
            <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path d="M6 1.5v8M2 6l4 4 4-4" stroke="currentColor" stroke-width="1.6" />
            </svg>
          </button>
        {/if}
        {#if session?.state === 'working' || (session && session.background.length > 0)}
          <!-- Left what Claude does in the turn, right the work beside it (spec 0033). -->
          <div class="at-work">
            {#if session.state === 'working'}
              <TurnActivity
                conversation={sessions.conversation}
                tokens={session.turnTokens}
                {locale}
                {t}
              />
            {:else}
              <!-- The turn is over, the work beside it goes on (spec 0033, HZ6). -->
              <TurnActivity conversation={sessions.conversation} background {locale} {t} />
            {/if}
            {#if session.background.length > 0}
              <BackgroundCounter
                tasks={session.background}
                conversation={sessions.conversation}
                {t}
                {locale}
                since={(task) => sessions.taskSince(session.id, task.id)}
                onShow={(id) => sessions.showToolCall(id)}
                onStop={(id) => void sessions.stopTask(id)}
              />
            {/if}
          </div>
        {/if}
        <div
          class="card"
          class:dictating={dictation?.phase === 'listening'}
          style:--level={dictation?.phase === 'listening' ? dictation.level : 0}
        >
          {#if session}
            <ComposerAttachments
              composer={sessions.composer}
              sessionId={session.id}
              draft={sessions.draft}
              {t}
              {locale}
              onDraft={(text) => (sessions.draft = text)}
              onLook={(at) => lookAtWritten(session.id, at)}
            />
          {/if}
          <textarea
            rows="3"
            placeholder={suggestion ?? t('console.composer.placeholder')}
            aria-label={t('console.composer.placeholder')}
            bind:this={field}
            bind:value={sessions.draft}
            oninput={() => {
              walk = null;
              offer.textChanged();
            }}
            onbeforeinput={onBeforeInput}
            oncompositionstart={() => (composing = true)}
            oncompositionend={() => {
              composing = false;
              noteDraft(sessions.selectedId, sessions.draft);
            }}
            onpaste={onPaste}
            onfocus={() => (writesInEditor = false)}
            onkeydown={onKeydown}></textarea>
          {#if session && dictation && !aside}
            <DictationWave {dictation} {t} />
          {/if}
          <div class="toolbar">
            {#if session}
              <SessionDetailsBar
                details={session.details}
                {locale}
                {t}
                models={argumentsOf('model')}
                efforts={argumentsOf('effort')}
                {modes}
                onCommand={(command) => void run(command)}
                onMode={(mode) => void sessions.setPermissionMode(mode)}
                onContext={() => {
                  contextKept = new ContextKept();
                  contextOpen = true;
                  // The files of the skills come with the session's commands.
                  void sessions.loadCommands();
                }}
              />
            {/if}
            <div class="actions">
              {#if session && dictation && !aside}
                <DictationControl {dictation} sessionId={session.id} {t} />
              {/if}
              {#if session}
                <Button
                  icon
                  label={t('terminal.open_label')}
                  onclick={() => void terminals.open(session.id)}
                >
                  <svg aria-hidden="true" width="15" height="13" viewBox="0 0 15 13" fill="none">
                    <rect
                      x="0.7"
                      y="0.7"
                      width="13.6"
                      height="11.6"
                      rx="2"
                      stroke="currentColor"
                      stroke-width="1.3"
                    />
                    <path
                      d="M3.5 4.5l2.2 2-2.2 2M7.5 8.7h3.5"
                      stroke="currentColor"
                      stroke-width="1.3"
                    />
                  </svg>
                </Button>
              {/if}
              <Button
                icon
                label={t('search.session.open')}
                pressed={search.shown}
                onclick={() => (search.shown ? closeSearch() : search.open())}
              >
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
                  <circle cx="6" cy="6" r="4.2" stroke="currentColor" stroke-width="1.4" />
                  <path d="M9.2 9.2L13 13" stroke="currentColor" stroke-width="1.4" />
                </svg>
              </Button>
              <TemplatesPopup
                composer={sessions.composer}
                draft={sessions.draft}
                {t}
                onPick={takeTemplate}
                onClose={() => field?.focus()}
              />
              <InputHistoryPopup
                bind:this={historySearch}
                {history}
                {t}
                {locale}
                onPick={takeFromHistory}
                onClose={() => field?.focus()}
              />
              {#if session?.state === 'working' || session?.state === 'needsYou'}
                <Button
                  variant="danger"
                  aria-label={t('console.composer.stop_label')}
                  title={t('console.composer.stop_label')}
                  onclick={() => void sessions.stopTurn()}
                >
                  <span class="square" aria-hidden="true"></span>
                  {t('console.composer.stop')}
                </Button>
              {/if}
              <Button
                variant="primary"
                type="submit"
                disabled={sessions.draft.trim() === '' &&
                  sessions.composer.images(sessions.selectedId).length === 0}
              >
                {t('console.composer.send')}
              </Button>
            </div>
          </div>
        </div>
        {#if offer.shown.length > 0}
          <SlashCommandPopup
            commands={offer.shown}
            active={offer.marked}
            {t}
            onPick={(command) => offer.pick(command)}
          />
        {/if}
      </form>

      {#if staged && asked}
        {#key asked.requestId}
          <QuestionStage
            draft={asked.draft}
            {t}
            active={!aside}
            onAnswer={() => void answerAsked()}
            onRead={readConversation}
          />
        {/key}
      {/if}
    </div>
  {/if}
</div>

<style>
  .console {
    position: relative;
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }

  .talk {
    /* The stage of Claude's questions lies over all of it. */
    position: relative;
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    transition:
      transform var(--motion-medium) var(--ease),
      visibility var(--motion-medium) var(--ease);
  }

  /* The conversation is the first view: it leaves to the left and comes back from there. */
  .talk.aside {
    visibility: hidden;
    transform: translateX(-100%);
  }

  .scroll-room {
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .conversation {
    /* The board of an empty conversation lies behind it. */
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
    min-height: 0;
    padding: var(--space-24) var(--space-24) var(--space-20);
    overflow-y: auto;
    /* Tables in an answer measure their width against the conversation. */
    container-type: inline-size;
    /* Text can be marked and copied (K4). */
    user-select: text;
    animation: swap var(--motion-medium) var(--ease) both;
    /* Tower draws the bar itself, with the user's messages marked in it. */
    scrollbar-width: none;
  }

  .conversation::-webkit-scrollbar {
    display: none;
  }

  @keyframes swap {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
  }

  /* Room for the search bar, so it does not lie on the first entries. */
  .conversation.searching {
    padding-top: 108px;
  }

  /* The entry of the current hit of the search. */
  .conversation > :global([data-search-hit]) {
    outline: 2px solid var(--color-brand-highlight);
    outline-offset: 4px;
    border-radius: var(--radius-md);
    box-shadow: var(--glow-lg)
      color-mix(in srgb, var(--color-brand-highlight) var(--tint-selected), transparent);
  }

  /* The found text itself, in every hit and in the current one. */
  :global(::highlight(tower-search)) {
    color: var(--color-text-strong);
    background-color: color-mix(
      in srgb,
      var(--color-brand-highlight) var(--tint-line),
      transparent
    );
  }

  :global(::highlight(tower-search-current)) {
    color: var(--color-surface-ink);
    background-color: var(--color-brand-highlight);
  }

  .entry {
    max-width: var(--conversation-width);
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  /* Its star stands in the margin. A blank between the two must not become a line. */
  .entry.assistant {
    position: relative;
    /* Air above an answer the view has gone to, when it starts at the top. */
    scroll-margin-top: var(--space-16);
    white-space: normal;
  }

  .entry.arrived {
    border-radius: var(--radius-md);
    outline: 2px solid transparent;
    outline-offset: 4px;
    animation: arrived var(--motion-breath) var(--ease);
  }

  @keyframes arrived {
    0%,
    60% {
      outline-color: var(--color-brand-highlight);
    }
  }

  /* The line of a tool call and the pictures or changed files below it. */
  .call {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    width: 100%;
    max-width: var(--conversation-width);
  }

  /* A message of the user: on the right, a fine outline that runs into an edge of Tower's
     colours, and below the text a button to copy it and when it was sent. */
  .sent {
    position: relative;
    display: flex;
    flex-direction: column;
    align-self: flex-end;
    /* Its text is as wide as an answer may be, so a line of Claude Code fits here as well:
       the room and the outline around it come on top. */
    max-width: calc(var(--conversation-width) + 2 * var(--space-16) + 1px);
    padding: var(--space-8) var(--space-16) var(--space-6) var(--space-16);
    background:
      linear-gradient(
        270deg,
        color-mix(in srgb, var(--color-brand-primary) var(--tint-hover), transparent),
        transparent 70%
      ),
      color-mix(in srgb, var(--color-surface-hover) var(--tint-line), transparent);
    border: 1px solid var(--color-surface-line-strong);
    border-right: 0;
    border-radius: var(--radius-lg) 0 0 var(--radius-lg);
  }

  .sent::after {
    position: absolute;
    top: -1px;
    right: 0;
    bottom: -1px;
    width: 3px;
    content: '';
    background: linear-gradient(var(--color-brand-primary), var(--color-brand-primary-end));
    border-radius: var(--radius-xs);
  }

  /* As large as the answers and as what the user types. */
  .user {
    font-size: var(--font-size-lg);
    color: var(--color-text-strong);
  }

  .user :global(.images) {
    margin-top: var(--space-8);
  }

  .sent-by {
    display: flex;
    gap: var(--space-4);
    align-items: center;
    justify-content: flex-end;
    min-height: 20px;
    margin-top: var(--space-2);
    font-size: var(--font-size-sm);
  }

  .sent-by time {
    font-family: var(--font-code);
    color: var(--color-text-faint);
  }

  /* An answer is as wide as its text, or as its widest table (up to 85 % of the
     conversation), so the frame of a search hit encloses the table as well. */
  .assistant {
    align-self: flex-start;
    max-width: 85cqw;
    font-size: var(--font-size-lg);
    line-height: 1.6;
    color: var(--color-text-normal);
  }

  .notice {
    padding: var(--space-10) var(--space-16);
    color: var(--color-text-muted);
    border: 1px dashed var(--color-feedback-error);
    border-radius: var(--radius-md);
  }

  .composer {
    /* The search in the earlier inputs and the commands lie above it. */
    position: relative;
    padding: var(--space-12) var(--space-24) var(--space-16);
    border-top: 1px solid var(--color-surface-line);
  }

  /* The jump to the end: small and quiet in the corner above the field, while the user reads
     further up. Popups of the field come later and lie above it. */
  .to-end {
    position: absolute;
    right: 28px;
    bottom: calc(100% + 12px);
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    color: var(--color-text-muted);
    background: color-mix(in srgb, var(--color-surface-raised) var(--tint-strong), transparent);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-full);
    box-shadow: var(--shadow-menu);
    cursor: pointer;
  }

  .to-end:hover,
  .to-end:focus-visible {
    color: var(--color-text-strong);
    border-color: var(--color-brand-secondary);
  }

  /* One frame for the text and all that belongs to it: what the session is, and what can
     be done with the text. */
  .card {
    display: flex;
    flex-direction: column;
    background: var(--color-surface-panel);
    border: 1px solid var(--color-surface-line-strong);
    border-radius: var(--radius-lg);
    transition:
      border-color var(--motion-fast) var(--ease),
      box-shadow var(--motion-fast) var(--ease);
  }

  .card:focus-within {
    border-color: var(--color-brand-secondary-end);
    box-shadow: var(--ring)
      color-mix(in srgb, var(--color-brand-secondary-end) var(--tint-line), transparent);
  }

  /* The field records: its frame runs from pink to yellow and glows as loud as the voice. */
  .card.dictating {
    background:
      linear-gradient(var(--color-surface-panel), var(--color-surface-panel)) padding-box,
      linear-gradient(
          90deg,
          var(--color-brand-primary),
          var(--color-brand-primary-end),
          var(--color-brand-highlight)
        )
        border-box;
    border-color: transparent;
    box-shadow: 0 0 calc(6px + 22px * var(--level)) calc(2px * var(--level))
      color-mix(in srgb, var(--color-brand-primary) var(--tint-line), transparent);
    transition: box-shadow var(--motion-fast) linear;
  }

  textarea {
    min-width: 0;
    padding: var(--space-12) var(--space-16) var(--space-8);
    font-size: var(--font-size-lg);
    line-height: 1.5;
    color: var(--color-text-strong);
    resize: none;
    background: none;
    border: 0;
    outline: none;
  }

  textarea::placeholder {
    color: var(--color-text-faint);
  }

  .at-work {
    display: flex;
    gap: var(--space-12);
    align-items: center;
    min-height: 28px;
    margin: 0 0 var(--space-8);
  }

  /* The sign of the button that stops the turn. */
  .square {
    width: 9px;
    height: 9px;
    background: currentColor;
    border-radius: var(--radius-xs);
  }

  .toolbar {
    display: flex;
    align-items: center;
    gap: var(--space-12);
    min-height: 44px;
    padding: var(--space-6) var(--space-8) var(--space-6) var(--space-16);
    border-top: 1px solid var(--color-surface-line);
  }

  .actions {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--space-8);
    margin-left: auto;
  }
</style>
