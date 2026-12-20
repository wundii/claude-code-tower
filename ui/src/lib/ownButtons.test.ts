import { describe, expect, it } from 'vitest';

// A button is drawn by Button.svelte. What still writes its own `<button>` is counted here:
// rows of lists, tabs, cards that are clickable as a whole, the insides of other building
// blocks (design patterns, "Was kein Knopf ist"). The numbers only go down. A component that
// needs a button takes `Button`; one that really needs another kind of thing asks first.
const OWN: Record<string, number> = {
  'App.svelte': 2,
  'lib/BackgroundCounter.svelte': 2,
  'lib/Badge.svelte': 1,
  'lib/BashChanges.svelte': 3,
  'lib/ChipMenu.svelte': 3,
  'lib/CodeBlock.svelte': 1,
  'lib/CommandsView.svelte': 1,
  'lib/ComposerAttachments.svelte': 1,
  'lib/Console.svelte': 1,
  'lib/ContextDialog.svelte': 5,
  'lib/DiagramViewer.svelte': 3,
  'lib/DictationControl.svelte': 1,
  'lib/DiffView.svelte': 3,
  'lib/EmojiField.svelte': 1,
  'lib/FavoriteStar.svelte': 1,
  'lib/FavoritesList.svelte': 1,
  'lib/FileViewer.svelte': 2,
  'lib/GitBranchTree.svelte': 3,
  'lib/GitCommitFiles.svelte': 2,
  'lib/GitDiff.svelte': 2,
  'lib/GitFilterBar.svelte': 1,
  'lib/GitPushDialog.svelte': 1,
  'lib/GlobalSearchDialog.svelte': 1,
  'lib/ImageView.svelte': 2,
  'lib/InputHistoryPopup.svelte': 1,
  'lib/JumpTargets.svelte': 1,
  'lib/MarkdownInline.svelte': 1,
  'lib/MergeRequests.svelte': 2,
  'lib/MermaidDiagram.svelte': 2,
  'lib/MrChanges.svelte': 1,
  'lib/MrDiscussion.svelte': 1,
  'lib/MrReview.svelte': 4,
  'lib/NewSessionDialog.svelte': 2,
  'lib/PdfCard.svelte': 1,
  'lib/PdfView.svelte': 5,
  'lib/PopupMenu.svelte': 2,
  'lib/ProjectList.svelte': 2,
  'lib/ProjectOverview.svelte': 2,
  'lib/ProjectSearchDialog.svelte': 3,
  'lib/QuestionRequest.svelte': 1,
  'lib/QueuedMessages.svelte': 1,
  'lib/RailFilter.svelte': 3,
  'lib/Segments.svelte': 1,
  'lib/SelectMenu.svelte': 2,
  'lib/SentPastes.svelte': 1,
  'lib/SessionDetailsBar.svelte': 2,
  'lib/SessionFilesView.svelte': 3,
  'lib/SessionSourcesView.svelte': 5,
  'lib/SessionTimelineView.svelte': 1,
  'lib/SettingsDialog.svelte': 1,
  'lib/SettingsDictation.svelte': 1,
  'lib/SidebarRail.svelte': 3,
  'lib/Splitter.svelte': 1,
  'lib/StashDialog.svelte': 1,
  'lib/TemplatesPopup.svelte': 1,
  'lib/TextField.svelte': 1,
  'lib/TimelineDialog.svelte': 1,
  'lib/ToolLine.svelte': 1,
  'lib/ToolPictures.svelte': 2,
  'lib/UpdateNotice.svelte': 1,
  'lib/UsagePanel.svelte': 2,
  'lib/WindowControls.svelte': 3,
  'lib/WorkflowPanel.svelte': 2,
};

/** Every component by its path below `src`, such as `lib/Console.svelte`. */
const sources = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../**/*.svelte', { query: '?raw', import: 'default', eager: true }),
  ).map(([path, source]) => [path.replace(/^\.\.\//, '').replace(/^\.\//, 'lib/'), source]),
);

describe('buttons outside of Button.svelte', () => {
  it('are no more than the ones that are known', () => {
    const more: string[] = [];

    for (const [file, source] of Object.entries(sources)) {
      if (file === 'lib/Button.svelte') continue;

      const count = source.match(/<button\b/g)?.length ?? 0;
      const known = OWN[file] ?? 0;
      if (count > known) more.push(`${file}: ${count} instead of ${known}`);
    }

    expect(more).toEqual([]);
  });

  it('are counted exactly, so that the list shrinks with them', () => {
    const fewer = Object.entries(OWN)
      .map(([file, known]) => {
        const count = sources[file]?.match(/<button\b/g)?.length ?? 0;

        return count < known ? `${file}: ${count}, the list says ${known}` : null;
      })
      .filter((line) => line !== null);

    expect(fewer).toEqual([]);
  });
});
