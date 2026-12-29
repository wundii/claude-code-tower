// A bridge without a core: it answers with example data generated from the core and keeps
// changes in memory. For the browser, tests and screenshots (ADR 0008).

import type {
  CodeCompletion,
  CodeProblem,
  EditedFile,
  LanguageServerState,
  DictationSetup,
  LinkSetup,
  DiscardError,
  FileDiff,
  RecentSession,
  SessionActivity,
  SessionConflict,
  SessionFiles,
  SessionSources,
  Account,
  AccountError,
  ForgeError,
  ForgeLogin,
  FileView,
  Outgoing,
  PdfError,
  TimelineEntry,
  AccountUsage,
  UsageError,
  ContextError,
  ContextUsage,
  Stash,
  PluginCheck,
  HookTool,
  UpdateState,
  ClaudeUpdateState,
  StashContent,
  AppShell,
  BackgroundTask,
  ConversationChange,
  Entry,
  PastedPart,
  PermissionMode,
  Project,
  ToolCall,
  Step,
  ProjectError,
  ResumableSession,
  Session,
  SlashCommand,
  SearchResult,
  Favorite,
  Template,
  TemplateError,
} from './generated/bindings';
import exampleAppShell from './generated/example-app-shell.json';
import exampleProjects from './generated/example-projects.json';
import exampleResumableSessions from './generated/example-resumable-sessions.json';
import exampleFile from './generated/example-file.json';
import examplePdf from './generated/example-pdf.json';
import examplePictures from './generated/example-pictures.json';
import exampleSessions from './generated/example-sessions.json';
import exampleStashes from './generated/example-stashes.json';
import exampleSearch from './generated/example-search.json';
import exampleSessionFiles from './generated/example-session-files.json';
import exampleSessionSources from './generated/example-session-sources.json';
import exampleWorkflow from './generated/example-workflow.json';
import { exampleGitLog } from './exampleGitLog';
import { exampleMergeRequests } from './exampleMergeRequests';
import { exampleProjectFiles, exampleProjectView } from './exampleProjectFiles';
import type { Bridge, FileDrag } from '.';

/** The only example project that has earlier sessions. */
export const EXAMPLE_PROJECT_WITH_SESSIONS = '/home/beispiel/Projekte/claude-code-tower';

/** The one text the example's search over all sessions finds something for. */
export const EXAMPLE_SEARCH_TEXT = exampleSearch.text;

/** What the example answers to every message. */
export const EXAMPLE_ANSWER = 'Das ist eine Beispielantwort. Hier läuft kein Claude Code.';

/** A message after which Claude reads and changes pictures in the example. */
export const EXAMPLE_PICTURE_REQUEST = 'Zeig mir die Bilder';

const EXAMPLE_PICTURE_FOLDER = '/home/beispiel/Projekte/claude-code-tower/assets';

/** Like the core: the conversation shows the placeholders and a mark for each image. */
function shownOf({ text, shownText, images }: Outgoing): string {
  const marks = images.map((_, index) => `[Image #${index + 1}]`).join(' ');

  return [(shownText ?? text).trimEnd(), marks].filter(Boolean).join('\n');
}

function pictureAt(path: string): FileView | undefined {
  return (examplePictures as Record<string, FileView>)[path];
}

/** The drawing as it was before Claude gave it its colours. */
function withoutColours(data: string): string {
  const [kind = '', drawing = ''] = data.split(',');
  const grey = atob(drawing).replace('#fb923c', '#8f7fae').replace('#f472b6', '#b9a8d6');

  return `${kind},${btoa(grey)}`;
}

/** Two pictures that are read in a row, one that is changed and one that is gone. */
function examplePictureCalls(): Entry[] {
  return [
    ['Read', 'ablauf.svg'],
    ['Read', 'skizze.svg'],
    ['Edit', 'zeichen.svg'],
    ['Read', 'fehlt.png'],
  ].map(([name = '', file = '']) => ({
    kind: 'tool',
    id: `bild-${file}`,
    name,
    summary: `${EXAMPLE_PICTURE_FOLDER}/${file}`,
    outcome: 'succeeded',
    steps: [],
    task: null,
    picture: { path: `${EXAMPLE_PICTURE_FOLDER}/${file}`, written: name === 'Edit' },
  }));
}

/** The PDF of the example project, with two pages and three files in it. */
export const EXAMPLE_PDF = examplePdf.view.path;

/** A message after which Claude reads a PDF and one that is gone in the example. */
export const EXAMPLE_PDF_REQUEST = 'Prüf die Rechnung';

/** Where the example "unpacks" the files of its PDF. */
const EXAMPLE_UNPACKED = '/home/beispiel/.config/tower/unpacked/1';

/** The text of the price list among the sources of the first session. */
const EXAMPLE_PRICES = `Preisliste 2026

Tarif      Fenster    Wochenlimit
Pro        5 Stunden  40 Stunden
Max        5 Stunden  240 Stunden
`;

const EXAMPLE_INVOICE = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<rsm:CrossIndustryInvoice>',
  '  <rsm:ExchangedDocument>',
  '    <ram:ID>2026-0815</ram:ID>',
  '    <ram:TypeCode>380</ram:TypeCode>',
  '  </rsm:ExchangedDocument>',
  '</rsm:CrossIndustryInvoice>',
  '',
].join('\n');

function examplePdfCalls(): Entry[] {
  return [EXAMPLE_PDF, EXAMPLE_PDF.replace('rechnung', 'fehlt')].map((path) => ({
    kind: 'tool',
    id: `pdf-${path}`,
    name: 'Read',
    summary: path,
    outcome: 'succeeded',
    steps: [],
    task: null,
    picture: { path, written: false },
  }));
}

/** A message after which Claude starts a workflow in the example, which keeps running. */
export const EXAMPLE_WORKFLOW_REQUEST = 'Prüf die Specs mit einem Workflow';

/** A message after which the example shows a workflow that is over. */
export const EXAMPLE_WORKFLOW_DONE_REQUEST = 'Zeig den fertigen Workflow';

/** What Claude wrote and the call of `Workflow`, while it runs or once it is over. */
export function exampleWorkflowEntries(over: boolean): Entry[] {
  return (over ? exampleWorkflow.finished : exampleWorkflow.running) as Entry[];
}

/** Like the core: a workflow that is stopped ends, and so do its agents that still work. */
function stoppedWorkflow(entry: Entry, taskId: string): Entry {
  const workflow = entry.kind === 'tool' ? entry.workflow : null;
  if (entry.kind !== 'tool' || !workflow || workflow.taskId !== taskId) return entry;
  if (workflow.status !== 'running') return entry;

  const agents = workflow.agents.map((agent) =>
    agent.state === 'running' || agent.state === 'waiting'
      ? { ...agent, state: 'stopped' as const }
      : agent,
  );
  return {
    ...entry,
    workflow: { ...workflow, status: 'stopped', agents, finished: agents.length },
  };
}

/** A message after which Claude starts three subagents at once in the example. */
export const EXAMPLE_AGENTS_REQUEST = 'Lass drei Agenten suchen';

/** Three subagents started together: one done, one at work, one that failed. */
function exampleAgentCalls(from: number): Entry[] {
  const call = (
    id: string,
    summary: string,
    outcome: 'running' | 'succeeded' | 'failed',
    steps: [string, string][],
    tokens: number,
  ): Entry => ({
    kind: 'tool',
    id: `agenten-${from}-${id}`,
    name: 'Agent',
    summary,
    outcome,
    steps: steps.map(([name, text], index) => ({
      id: `${id}-${index}`,
      name,
      summary: text,
      outcome: outcome === 'running' && index === steps.length - 1 ? 'running' : 'succeeded',
    })),
    task: null,
    tokens,
  });

  return [
    call(
      'tests',
      'Tests der Seitenleiste finden',
      'succeeded',
      [
        ['Glob', 'ui/src/lib/*.test.ts'],
        ['Read', 'ui/src/lib/ProjectList.test.ts'],
      ],
      18_420,
    ),
    call(
      'texte',
      'Texte ohne Übersetzung suchen',
      'running',
      [
        ['Read', 'crates/tower-core/locales/de.toml'],
        ['Grep', 'TextKey:: crates/tower-core/src'],
      ],
      9_870,
    ),
    call('icons', 'Ungenutzte Icons aufspüren', 'failed', [['Bash', 'rg -l icon- ui/src']], 3_150),
  ];
}

/** What fills the context of a session in the example (spec 0040), shortened from a real one. */
const EXAMPLE_CONTEXT: ContextUsage = {
  model: 'claude-opus-5-5',
  tokens: 78_300,
  limit: 400_000,
  categories: [
    { name: 'System prompt', tokens: 2_700, permille: 7 },
    { name: 'System tools', tokens: 11_200, permille: 28 },
    { name: 'System tools (deferred)', tokens: 13_800, permille: 34 },
    { name: 'MCP tools (deferred)', tokens: 684, permille: 2 },
    { name: 'MCP server instructions', tokens: 2_200, permille: 5 },
    { name: 'Memory files', tokens: 2_100, permille: 5 },
    { name: 'Skills', tokens: 10_000, permille: 25 },
    { name: 'Messages', tokens: 49_400, permille: 124 },
    { name: 'Free space', tokens: 274_900, permille: 688 },
    { name: 'Autocompact buffer', tokens: 33_000, permille: 83 },
  ],
  tools: [
    ...['Agent', 'Bash', 'Edit', 'Glob', 'Grep', 'Read', 'Skill', 'ToolSearch', 'WebFetch'],
    ...['WebSearch', 'Write', 'CronCreate', 'Monitor', 'NotebookEdit', 'TaskStop'],
    ...['mcp__atlassian__search', 'mcp__atlassian__getJiraIssue'],
  ],
  sections: [
    {
      title: 'MCP Tools',
      columns: ['Tool', 'Server', 'Tokens'],
      rows: [
        ['mcp__atlassian__search', 'atlassian', '507'],
        ['mcp__atlassian__getJiraIssue', 'atlassian', '2300'],
        ['mcp__claude_ai_Google_Drive__search_files', 'claude_ai_Google_Drive', '2300'],
        ['mcp__claude_ai_Google_Drive__read_file_content', 'claude_ai_Google_Drive', '993'],
        ['mcp__atlassian__editJiraIssue', 'atlassian', '2900'],
      ],
    },
    {
      title: 'Memory Files',
      columns: ['Type', 'Path', 'Tokens'],
      rows: [
        ['User', '/home/beispiel/.claude/CLAUDE.md', '280'],
        ['Project', '/home/beispiel/Projekte/claude-code-tower/CLAUDE.md', '1200'],
      ],
    },
    {
      title: 'Skills',
      columns: ['Skill', 'Source', 'Tokens'],
      rows: [
        ['review-pr', 'User', '~90'],
        ['esdb:ping', 'Plugin (esdb)', '~50'],
        ['pdf', 'claude.ai sync', '~150'],
      ],
    },
  ],
};

/** A message after which much goes on in the background in the example (spec 0033). */
export const EXAMPLE_BACKGROUND_REQUEST = 'Lass einiges im Hintergrund laufen';

/** Two shells, two subagents and the workflow, all at work beside the turn. */
function exampleBackgroundWork(from: number): { entries: Entry[]; tasks: BackgroundTask[] } {
  const id = (name: string) => `hintergrund-${from}-${name}`;
  const shell = (name: string, command: string): Entry => ({
    kind: 'tool',
    id: id(name),
    name: 'Bash',
    summary: command,
    outcome: 'succeeded',
    steps: [],
    task: null,
  });
  const agent = (name: string, summary: string, steps: [string, string][]): Entry => ({
    kind: 'tool',
    id: id(name),
    name: 'Agent',
    summary,
    outcome: 'running',
    steps: steps.map(([tool, text], index) => ({
      id: `${id(name)}-${index}`,
      name: tool,
      summary: text,
      outcome: index === steps.length - 1 ? 'running' : 'succeeded',
    })),
    task: `${id(name)}-task`,
    tokens: 24_600,
  });
  const task = (name: string, kind: string, description: string): BackgroundTask => ({
    id: kind === 'local_agent' ? `${id(name)}-task` : `${id(name)}-shell`,
    description,
    kind,
    backgrounded: true,
    toolUseId: id(name),
  });

  return {
    entries: [
      shell('tests', 'make test'),
      shell('dev', 'pnpm dev --port 5173'),
      agent('texte', 'Texte ohne Übersetzung suchen', [
        ['Read', 'crates/tower-core/locales/de.toml'],
        ['Grep', 'TextKey:: crates/tower-core/src'],
      ]),
      agent('icons', 'Ungenutzte Icons aufspüren', [['Bash', 'rg -l icon- ui/src']]),
      ...exampleWorkflowEntries(false),
    ],
    tasks: [
      task('tests', 'local_bash', 'make test'),
      task('dev', 'local_bash', 'pnpm dev --port 5173'),
      task('texte', 'local_agent', 'Texte ohne Übersetzung suchen'),
      task('icons', 'local_agent', 'Ungenutzte Icons aufspüren'),
      exampleWorkflow.task as BackgroundTask,
    ],
  };
}

/** A message after which Claude changes files with a Bash command in the example. */
export const EXAMPLE_CHANGES_REQUEST = 'Räum die Skripte auf';

/** A message Claude answers with diffs in the example, one with and one without its place. */
export const EXAMPLE_DIFF_REQUEST = 'Zeig mir den Unterschied';
const EXAMPLE_DIFF_ANSWER = [
  'So sieht die Änderung aus:',
  '```diff',
  '--- a/src/Rechnung.php',
  '+++ b/src/Rechnung.php',
  '@@ -12,4 +12,4 @@ final class Rechnung',
  '     {',
  '-        $betrag = $this->netto($ubl, $satz);',
  '+        $betrag = $this->brutto($ubl);',
  '         return $betrag;',
  '     }',
  '```',
  'Und in der Konfiguration:',
  '```diff',
  '-limit: 80',
  '+limit: 95',
  '```',
].join('\n');

/** A message Claude answers with a Mermaid diagram in the example. */
export const EXAMPLE_DIAGRAM_REQUEST = 'Zeichne den Ablauf';
const EXAMPLE_DIAGRAM_ANSWER = [
  'So läuft eine Rechnung durch:',
  '```mermaid',
  'flowchart LR',
  '  A[XML lesen] --> B{Gültig?}',
  '  B -- ja --> C[Rechnung anlegen]',
  '  B -- nein --> D[Fehler melden]',
  '  C --> E[(Datenbank)]',
  '```',
].join('\n');

/** A message Claude answers with a drawing in the example, and one with a hostile drawing. */
export const EXAMPLE_DRAWING_REQUEST = 'Zeichne den Grundriss';
const EXAMPLE_DRAWING_ANSWER = [
  'So teilt die Wand den Dachboden:',
  '```svg',
  '<svg viewBox="0 0 760 520" font-family="sans-serif">',
  '  <title>Grundriss Dachboden</title>',
  '  <rect width="760" height="520" fill="#0e0717"/>',
  '  <rect x="70" y="60" width="603" height="392" fill="none" stroke="#e9defa" stroke-width="4"/>',
  '  <rect x="358" y="60" width="5" height="392" fill="#29d3ff"/>',
  '  <g fill="#e9defa" font-size="18" text-anchor="middle">',
  '    <text x="214" y="262">Raum 1</text>',
  '    <text x="518" y="262">Raum 2</text>',
  '    <text x="214" y="40" font-size="14">3,20 m</text>',
  '    <text x="371" y="490" font-size="14">6,70 m</text>',
  '  </g>',
  '</svg>',
  '```',
].join('\n');
export const EXAMPLE_HOSTILE_DRAWING_REQUEST = 'Zeichne etwas Böses';
const EXAMPLE_HOSTILE_DRAWING_ANSWER = [
  '```svg',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200">',
  '  <title>Böse Zeichnung</title>',
  '  <style>body{display:none}</style>',
  '  <script>window.drawingRan = true; parent.drawingRan = true;</script>',
  '  <image href="http://drawing.invalid/spy.png" width="40" height="40"/>',
  '  <a href="http://drawing.invalid/away"><rect width="400" height="200"/></a>',
  '</svg>',
  '```',
].join('\n');

/** A message Claude answers with sounds in the example; the last file is missing. */
export const EXAMPLE_SOUND_REQUEST = 'Bau mir drei Klänge';
const EXAMPLE_SOUND_ANSWER = [
  'Hör sie dir an:',
  '```audio',
  '[{"title": "Glocke", "file": "/work/sounds/bell.wav"},',
  ' {"title": "Glocke, tiefer", "file": "/work/sounds/bell-low.wav"},',
  ' {"title": "Holz knarzt", "file": "/work/sounds/missing.wav"}]',
  '```',
].join('\n');

/** Three strokes of a bell as a WAV file in base64: two seconds, 8 bits, 8 kHz. */
function exampleBell(frequency: number): string {
  const rate = 8000;
  const length = 2 * rate;
  const stroke = 0.65 * rate;
  const header = new DataView(new ArrayBuffer(44));
  const write = (at: number, text: string) =>
    [...text].forEach((letter, index) => header.setUint8(at + index, letter.charCodeAt(0)));
  write(0, 'RIFF');
  header.setUint32(4, 36 + length, true);
  write(8, 'WAVEfmt ');
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, rate, true);
  header.setUint32(28, rate, true);
  header.setUint16(32, 1, true);
  header.setUint16(34, 8, true);
  write(36, 'data');
  header.setUint32(40, length, true);
  let bytes = String.fromCharCode(...new Uint8Array(header.buffer));
  for (let index = 0; index < length; index += 1) {
    const loud = 100 * Math.exp(-(index % stroke) / (0.15 * rate));
    bytes += String.fromCharCode(
      128 + Math.round(loud * Math.sin((2 * Math.PI * frequency * index) / rate)),
    );
  }

  return btoa(bytes);
}

/** A message that runs a skill, after which Claude uses another one in the example. */
export const EXAMPLE_SKILL_REQUEST = '/release-notes 0.7.0';

/** A call of a skill that came with a plugin. */
function exampleSkillCall(id: string): Entry {
  return {
    kind: 'tool',
    id,
    name: 'Skill',
    summary: 'esdb:ping http://localhost:3000',
    outcome: 'succeeded',
    steps: [],
    task: null,
  };
}

/** A Bash call that edited one file, wrote a long one, deleted one and changed a picture. */
function exampleChangesCall(projectPath: string, id: string): Entry {
  const written = Array.from({ length: 24 }, (_, index) => `+echo "Schritt ${index + 1}"`);

  return {
    kind: 'tool',
    id,
    name: 'Bash',
    summary: "sed -i 's/latest/1.4/' compose.yaml; scripts/neu.sh; rm alt.sh",
    outcome: 'succeeded',
    steps: [],
    task: null,
    changes: {
      files: [
        {
          path: `${projectPath}/compose.yaml`,
          change: 'edited',
          language: 'yaml',
          diff: '@@ -3,4 +3,4 @@\n services:\n   tools:\n-    image: tower:latest\n+    image: tower:1.4\n     init: true\n',
          added: 1,
          removed: 1,
        },
        {
          path: `${projectPath}/scripts/schritte.sh`,
          change: 'created',
          language: 'bash',
          diff: `@@ -0,0 +1,24 @@\n${written.join('\n')}\n`,
          added: 24,
          removed: 0,
        },
        {
          path: `${projectPath}/scripts/alt.sh`,
          change: 'deleted',
          language: 'bash',
          diff: '@@ -1,2 +0,0 @@\n-#!/bin/sh\n-echo alt\n',
          added: 0,
          removed: 2,
        },
        {
          path: `${projectPath}/assets/logo.png`,
          change: 'edited',
          language: '',
          diff: null,
          added: 0,
          removed: 0,
        },
      ],
      more: 0,
    },
  };
}

/** A message after which Claude makes a worktree and changes two files in it (spec 0034). */
export const EXAMPLE_WORKTREE_REQUEST = 'Korrigier die Stellen in einem Worktree';

/** The call that made the worktree, with its card, and the call that changed the files. */
function exampleWorktreeCalls(id: string): Entry[] {
  const folder = '/tmp/wt-kb-fix';
  const base = `${folder}/docs/knowledge-base`;

  return [
    {
      kind: 'tool',
      id: `${id}-anlegen`,
      name: 'Bash',
      summary: 'git worktree add --detach /tmp/wt-kb-fix origin/docs-bmf-schlussrechnung-bt113',
      outcome: 'succeeded',
      steps: [],
      task: null,
      worktree: {
        folder,
        start: 'origin/docs-bmf-schlussrechnung-bt113',
        changes: {
          files: [
            {
              path: `${base}/100-xrechnung-4.0.md`,
              change: 'edited',
              language: 'markdown',
              diff: [
                '@@ -48,4 +48,3 @@ ## Abschläge und Schlussrechnung',
                ' Die Vorversion grenzt BT-113 ein (S. 37):',
                '-Eigene Ableitung: Abschläge als Position mit negativer Menge per BG-39.',
                '-Das widerspricht der Übergangslösung des BMF ein zweites Mal.',
                '+Wie der Betrag abgesetzt wird, regelt die Vorversion nicht.',
                ' ',
                '',
              ].join('\n'),
              added: 1,
              removed: 2,
            },
            {
              path: `${base}/bmf-2026-10-15-schlussrechnung-bt113.md`,
              change: 'edited',
              language: 'markdown',
              diff: [
                '@@ -40,1 +40,4 @@',
                '-## Was KoSIT/FeRD empfehlen',
                '+## Zuordnungstabelle von KoSIT und FeRD (Rn. 8–9)',
                '+',
                '+Rn. 8 nennt die Tabelle eine „Hilfestellung“; empfohlen wird sie vom BMF.',
                '+Ihr Inhalt ist nicht gegen die aktuelle Fassung geprüft.',
                '',
              ].join('\n'),
              added: 4,
              removed: 1,
            },
          ],
          more: 0,
        },
        added: 5,
        removed: 3,
        readSeconds: Math.floor(Date.now() / 1000),
        gone: false,
      },
    },
    {
      kind: 'tool',
      id: `${id}-korrigieren`,
      name: 'Bash',
      summary: 'python3 /tmp/kbfix-scripts/fix.py /tmp/wt-kb-fix',
      outcome: 'succeeded',
      steps: [],
      task: null,
    },
  ];
}

/** A session nothing is known about yet. */
const NO_DETAILS = {
  model: null,
  permissionMode: null,
  contextTokens: null,
  contextWindow: null,
  costMilliUsd: null,
};

/** What the example's terminal shows first. */
export const EXAMPLE_TERMINAL_GREETING =
  'Claude Code (Beispiel) – hier liefe das echte Terminal der Session.';

/** What the example says Tower uses of the memory. */
export const EXAMPLE_MEMORY_MEGABYTES = 184;

/** The folder the example's folder dialog "picks". */
export const EXAMPLE_NEW_FOLDER = '/home/beispiel/Projekte/neues-projekt';

/** The account of the example's "Claude Code". */
const EXAMPLE_MAIN_ACCOUNT: Account = {
  name: 'main',
  folder: '/home/beispiel/.claude',
  main: true,
};

/** The largest image the example lets go along with a message, as the core does. */
export const EXAMPLE_MOST_IMAGE_BYTES = 3_700_000;

/** The name of the window event that plays files dragged over the example's window. */
export const EXAMPLE_DRAG_EVENT = 'tower-example-drag';

/** What the example understands, whatever is said. */
export const EXAMPLE_DICTATED = 'Schau dir bitte noch die Tests an.';

/** How loud the example's microphone is. */
/** How loud the example voice is, step by step: words with short pauses between them. */
const EXAMPLE_LEVELS = [
  0.05, 0.3, 0.62, 0.85, 0.7, 0.92, 0.55, 0.4, 0.75, 0.6, 0.2, 0.06, 0.05, 0.45, 0.8, 0.95, 0.65,
  0.5, 0.82, 0.38, 0.12, 0.05, 0.35, 0.7, 0.58, 0.88, 0.47, 0.25, 0.06,
];
/** How often the example microphone tells its level, in milliseconds. */
const EXAMPLE_LEVEL_MS = 70;

/** The templates the example starts with. */
export const EXAMPLE_TEMPLATES: Template[] = [
  {
    name: 'Review',
    text: 'Sieh dir den Diff an und sag mir, was fehlt oder riskant ist. Ändere nichts.',
  },
  {
    name: 'Tests ergänzen',
    text: 'Schreib Tests für das, was du gerade geändert hast, und lass sie laufen.',
  },
];

function folderName(path: string): string {
  return path.split('/').filter(Boolean).pop() ?? path;
}

/** A newer Tower, as the check finds it, for tests and screenshots. */
export const EXAMPLE_UPDATE: Extract<UpdateState, { kind: 'available' }> = {
  kind: 'available',
  version: '0.6.0',
  url: 'https://github.com/wundii/claude-code-tower/releases/tag/v0.6.0',
  install: {
    kind: 'deb',
    file: 'Tower_0.6.0_amd64.deb',
    command: 'sudo apt install ./Tower_0.6.0_amd64.deb',
    download:
      'https://github.com/wundii/claude-code-tower/releases/download/v0.6.0/Tower_0.6.0_amd64.deb',
  },
  notes: [
    { kind: 'feat', text: 'Der Datei-Betrachter zeigt Bilder mit Zoom und Filmstreifen' },
    { kind: 'feat', text: 'Antworten auf Rückfragen stehen hervorgehoben in der Unterhaltung' },
    { kind: 'fix', text: 'Kästchen einer Rückfrage sind auch ohne Haken klar zu sehen' },
  ],
  moreNotes: false,
};

/** A newer Claude Code, as the check finds it, for tests and screenshots. */
export const EXAMPLE_CLAUDE_UPDATE: Extract<ClaudeUpdateState, { kind: 'available' }> = {
  kind: 'available',
  installed: '2.1.354',
  latest: '2.1.360',
};

/** The tools in the hooks of Claude Code, for tests and screenshots. */
export const EXAMPLE_HOOK_TOOLS: HookTool[] = [
  {
    name: 'check.sh',
    path: '/home/beispiel/.claude/hooks/check.sh',
    version: null,
    uses: [{ event: 'Stop', matcher: null }],
    source: null,
    sourcePage: null,
    releasePage: null,
    state: { kind: 'unknown' },
  },
  {
    name: 'guard',
    path: '/home/beispiel/.cargo/bin/guard',
    version: '0.4.2',
    uses: [{ event: 'PostToolUse', matcher: 'Edit|Write' }],
    source: { kind: 'crate', name: 'claude-guard' },
    sourcePage: 'https://crates.io/crates/claude-guard',
    releasePage: 'https://crates.io/crates/claude-guard/versions',
    state: { kind: 'current' },
  },
  {
    name: 'rtk',
    path: '/home/beispiel/.local/bin/rtk',
    version: '1.2.1',
    uses: [{ event: 'PreToolUse', matcher: 'Bash' }],
    source: { kind: 'repository', name: 'rtk-ai/rtk' },
    sourcePage: 'https://github.com/rtk-ai/rtk',
    releasePage: 'https://github.com/rtk-ai/rtk/releases/latest',
    state: { kind: 'available', version: '1.3.0' },
  },
];

/** The plugins of Claude Code as the check finds them, for tests and screenshots. */
export const EXAMPLE_PLUGINS: PluginCheck = {
  unreachable: [],
  plugins: [
    {
      id: 'phoenix-framework@fastbill-internal',
      name: 'phoenix-framework',
      marketplace: 'fastbill-internal',
      version: '3.6.0',
      state: {
        kind: 'available',
        version: '3.7.0',
        command: 'claude plugin update phoenix-framework@fastbill-internal',
      },
    },
    {
      id: 'esdb@thenativeweb',
      name: 'esdb',
      marketplace: 'thenativeweb',
      version: '1.0.0',
      state: { kind: 'current' },
    },
    {
      id: 'frontend-design@claude-plugins-official',
      name: 'frontend-design',
      marketplace: 'claude-plugins-official',
      version: '1.1.1',
      state: { kind: 'current' },
    },
  ],
};

/** The file as the Bash command of the example left it. */
const EXAMPLE_COMPOSE = `# Alles läuft im Container.

services:
  tools:
    image: tower:1.4
    init: true
    working_dir: /workspace
    volumes:
      - .:/workspace
      - cargo-registry:/home/dev/.cargo/registry

  ui:
    image: tower:1.4
    command: pnpm ui:dev
    ports:
      - "127.0.0.1:5173:5173"

volumes:
  cargo-registry:
`;

/** Who types one of these words gets a problem there. */
const EXAMPLE_PROBLEMS = [
  { word: 'Fehler', kind: 'error', text: 'Undefined variable $fehler' },
  { word: 'Warnung', kind: 'warning', text: 'Class App\\Warnung not found' },
  { word: 'Unbenutzt', kind: 'unused', text: 'Unused import App\\Unbenutzt' },
] as const;

function exampleProblems(text: string): CodeProblem[] {
  return text.split('\n').flatMap((line, number) =>
    EXAMPLE_PROBLEMS.flatMap(({ word, kind, text }) => {
      const at = line.indexOf(word);
      const range = {
        fromLine: number,
        fromColumn: at,
        toLine: number,
        toColumn: at + word.length,
      };
      return at === -1 ? [] : [{ range, kind, text }];
    }),
  );
}

function exampleCompletion(label: string, detail: string, kind: CodeCompletion['kind']) {
  return {
    label,
    filter: label,
    detail,
    kind,
    insert: label,
    snippet: false,
    range: null,
    edits: [],
    raw: '',
  };
}

export function createExampleBridge(
  options: {
    empty?: boolean;
    folder?: string;
    update?: boolean;
    claudeUpdate?: boolean;
    pluginsChecking?: boolean;
  } = {},
): Bridge {
  let tellEdited: (file: EditedFile) => void = () => {};
  let projects: Project[] = options.empty ? [] : (exampleProjects as Project[]);

  let gameState: string | null = null;
  let sessions: Session[] = options.empty ? [] : (exampleSessions.sessions as Session[]);
  const conversations = new Map<string, Entry[]>(
    Object.entries(exampleSessions.conversations as Record<string, Entry[]>),
  );
  const sessionListeners: ((session: Session) => void)[] = [];
  const closedListeners: ((sessionId: string) => void)[] = [];
  const renewedListeners: ((formerId: string, session: Session) => void)[] = [];
  const conversationListeners: ((change: ConversationChange) => void)[] = [];
  const terminalListeners: ((sessionId: string, bytes: Uint8Array) => void)[] = [];
  let languageServers: LanguageServerState[] = [
    {
      kind: 'php',
      name: 'PHPantom',
      version: '1.1.0',
      megabytes: 23,
      enabled: false,
      installed: false,
      problem: null,
      missing: null,
    },
    {
      kind: 'rust',
      name: 'rust-analyzer',
      version: '2026-12-14',
      megabytes: 16,
      enabled: false,
      installed: false,
      problem: null,
      missing: 'cargo',
    },
  ];
  let dictationSetup: DictationSetup = {
    install: null,
    notOffered: [],
    models: [
      {
        model: 'turboQ5',
        name: 'Whisper large-v3-turbo (q5_0)',
        megabytes: 574,
        there: false,
        chosen: true,
      },
      {
        model: 'turboQ8',
        name: 'Whisper large-v3-turbo (q8_0)',
        megabytes: 874,
        there: false,
        chosen: false,
      },
    ],
    device: null,
    npuUnused: false,
    release: 'never',
    language: 'de',
    sendWord: 'senden',
  };
  let linkSetup: LinkSetup = {
    browsers: [
      {
        id: 'chrome',
        name: 'Google Chrome',
        profiles: [
          { id: 'Default', name: 'Arbeit' },
          { id: 'Profile 1', name: 'Privat' },
        ],
      },
      { id: 'firefox', name: 'Firefox', profiles: [{ id: 'default', name: 'default' }] },
    ],
    settings: { browser: null, profile: null, domains: [] },
  };
  /** What went along with the messages that were sent, by what is shown of them. */
  const waitingMessages = new Map<string, Outgoing>();
  /** The images of the messages, as `data:` URLs by their id. */
  const messageImages = new Map<string, string>();
  const dictationListeners: (() => void)[] = [];
  const levelListeners: ((level: number) => void)[] = [];
  let speaking: ReturnType<typeof setInterval> | undefined;
  let offset: ReturnType<typeof setTimeout> | undefined;
  let newSessions = 0;
  // The files of the example sessions and their diffs; discarding a change alters them.
  const sessionFiles = new Map<string, SessionFiles>(
    Object.entries(exampleSessionFiles.files as Record<string, SessionFiles>),
  );
  const fileDiffs = new Map<string, FileDiff>(
    Object.entries(exampleSessionFiles.diffs as Record<string, FileDiff>),
  );
  let accounts: Account[] = [EXAMPLE_MAIN_ACCOUNT];
  // A GitLab of one's own where Tower signed in over SSH, and GitHub without a sign-in, where
  // `gh` is missing and a token has to be pasted (spec 0027, Z1 to Z6).
  let forgeLogins: ForgeLogin[] = [
    {
      instance: { kind: 'gitLab', host: 'gitlab.beispiel.de' },
      signedIn: { user: 'beispiel', name: 'Erika Beispiel', way: 'ssh', kept: true },
    },
    { instance: { kind: 'gitHub', host: 'github.com' }, signedIn: null },
  ];
  const forgeLogin = (host: string): ForgeLogin => {
    const login = forgeLogins.find((known) => known.instance.host === host);
    if (!login) throw { kind: 'unknown', host } satisfies ForgeError;
    return login;
  };
  const changeForgeLogin = (host: string, signedIn: ForgeLogin['signedIn']): ForgeLogin => {
    const changed = { ...forgeLogin(host), signedIn };
    forgeLogins = forgeLogins.map((known) => (known.instance.host === host ? changed : known));
    return changed;
  };
  /** The account of each session that does not run on the main one, by session id. */
  const sessionAccounts = new Map<string, string>();

  function onAccount(session: Session, account: string | null | undefined): Session {
    if (account != null && account !== EXAMPLE_MAIN_ACCOUNT.name) {
      sessionAccounts.set(session.id, account);
    }
    return session;
  }

  // Answers a request of the example: the entry changes and the session "works" on.
  function settle(sessionId: string, change: (entry: Entry) => Entry): void {
    const entries = (conversations.get(sessionId) ?? []).map(change);
    conversations.set(sessionId, entries);
    conversationListeners.forEach((listener) => listener({ sessionId, from: 0, entries }));

    const session = sessions.find((candidate) => candidate.id === sessionId);
    if (!session) return;
    const changed: Session = { ...session, state: 'working' };
    sessions = sessions.map((candidate) => (candidate.id === sessionId ? changed : candidate));
    sessionListeners.forEach((listener) => listener(changed));
  }

  function inState(session: Session, state: Session['state']): Session {
    const changed: Session = { ...session, state };
    sessions = sessions.map((candidate) => (candidate.id === session.id ? changed : candidate));
    sessionListeners.forEach((listener) => listener(changed));
    return changed;
  }

  function open(session: Session): Session {
    sessions = [...sessions, session];
    conversations.set(session.id, []);
    sessionListeners.forEach((listener) => listener(session));
    return session;
  }

  // Pins or mutes a session of the example, or takes that back.
  function mark(sessionId: string, marks: Partial<Pick<Session, 'pinned' | 'muted'>>): Session {
    const session = sessions.find((candidate) => candidate.id === sessionId);
    if (!session) throw { kind: 'unknownSession' };

    const changed: Session = { ...session, ...marks };
    sessions = sessions.map((candidate) => (candidate.id === sessionId ? changed : candidate));
    sessionListeners.forEach((listener) => listener(changed));
    return changed;
  }

  // The example has no process to ask: the session is in the mode at once.
  function inMode(sessionId: string, mode: PermissionMode): Session {
    const session = sessions.find((candidate) => candidate.id === sessionId);
    if (!session) throw { kind: 'unknownSession' };

    const details = { ...session.details, permissionMode: mode };
    const changed: Session = { ...session, details };
    sessions = sessions.map((candidate) => (candidate.id === sessionId ? changed : candidate));
    sessionListeners.forEach((listener) => listener(changed));
    return changed;
  }

  let favorites: Favorite[] = [];

  let templates: Template[] = options.empty ? [] : [...EXAMPLE_TEMPLATES];

  // Like the core: a template needs a name nobody else has, whatever its case.
  function templateNamed(name: string, except?: Template): Template | undefined {
    const wanted = name.trim().toLowerCase();
    return templates.find(
      (template) => template !== except && template.name.toLowerCase() === wanted,
    );
  }

  function refuseTemplate(error: TemplateError): never {
    throw error;
  }

  // The example answers at once, with a fixed text.
  // Like Claude Code with `/clear`: the session goes on with an empty conversation under a
  // new id, in its place.
  function clear(session: Session): void {
    const renewed: Session = {
      ...session,
      id: `${session.id}-neu`,
      title: null,
      state: 'yourTurn',
    };
    sessions = sessions.map((candidate) => (candidate.id === session.id ? renewed : candidate));
    conversations.delete(session.id);
    conversations.set(renewed.id, []);
    renewedListeners.forEach((listener) => listener(session.id, renewed));
    conversationListeners.forEach((listener) =>
      listener({ sessionId: renewed.id, from: 0, entries: [] }),
    );
  }

  function change(changed: Session): void {
    sessions = sessions.map((candidate) => (candidate.id === changed.id ? changed : candidate));
    sessionListeners.forEach((listener) => listener(changed));
  }

  function answer(
    sessionId: string,
    text: string,
    pastes: PastedPart[] = [],
    images: string[] = [],
  ): void {
    const session = sessions.find((candidate) => candidate.id === sessionId);
    const conversation = conversations.get(sessionId);
    if (!session || !conversation) throw { kind: 'unknownSession' };
    if (text.trim() === '/clear') {
      clear(session);
      return;
    }

    // Like the core: while Claude works, a message waits.
    if (session.state === 'working') {
      const waiting: Session = {
        ...session,
        queued: [...session.queued, text],
        queuedImages: [...session.queuedImages, images],
      };
      sessions = sessions.map((candidate) => (candidate.id === sessionId ? waiting : candidate));
      sessionListeners.forEach((listener) => listener(waiting));
      return;
    }

    const work =
      text === EXAMPLE_BACKGROUND_REQUEST ? exampleBackgroundWork(conversation.length) : null;
    const added: Entry[] = [
      {
        kind: 'user',
        text,
        sentSeconds: Math.floor(Date.now() / 1000),
        ...(pastes.length > 0 ? { pastes } : {}),
        ...(images.length > 0 ? { images: images.map((id) => ({ id })) } : {}),
      },
      ...(text === EXAMPLE_PICTURE_REQUEST ? examplePictureCalls() : []),
      ...(text === EXAMPLE_PDF_REQUEST ? examplePdfCalls() : []),
      ...(text === EXAMPLE_SKILL_REQUEST ? [exampleSkillCall(`skill-${conversation.length}`)] : []),
      ...(text === EXAMPLE_AGENTS_REQUEST ? exampleAgentCalls(conversation.length) : []),
      ...(text === EXAMPLE_WORKFLOW_REQUEST ? exampleWorkflowEntries(false) : []),
      ...(text === EXAMPLE_WORKFLOW_DONE_REQUEST ? exampleWorkflowEntries(true) : []),
      ...(work?.entries ?? []),
      ...(text === EXAMPLE_CHANGES_REQUEST
        ? [exampleChangesCall(session.projectPath, `skripte-${conversation.length}`)]
        : []),
      ...(text === EXAMPLE_WORKTREE_REQUEST
        ? exampleWorktreeCalls(`worktree-${conversation.length}`)
        : []),
      {
        kind: 'assistant',
        text:
          text === EXAMPLE_DIFF_REQUEST
            ? EXAMPLE_DIFF_ANSWER
            : text === EXAMPLE_DIAGRAM_REQUEST
              ? EXAMPLE_DIAGRAM_ANSWER
              : text === EXAMPLE_DRAWING_REQUEST
                ? EXAMPLE_DRAWING_ANSWER
                : text === EXAMPLE_HOSTILE_DRAWING_REQUEST
                  ? EXAMPLE_HOSTILE_DRAWING_ANSWER
                  : text === EXAMPLE_SOUND_REQUEST
                    ? EXAMPLE_SOUND_ANSWER
                    : EXAMPLE_ANSWER,
        streaming: false,
      },
    ];
    const from = conversation.length;
    conversations.set(sessionId, [...conversation, ...added]);
    conversationListeners.forEach((listener) => listener({ sessionId, from, entries: added }));

    // The workflow and the work of the background example go on after the turn.
    const background =
      text === EXAMPLE_WORKFLOW_REQUEST
        ? [...session.background, exampleWorkflow.task as BackgroundTask]
        : [...session.background, ...(work?.tasks ?? [])];
    const changed: Session = {
      ...session,
      title: session.title ?? text,
      state: 'yourTurn',
      background,
    };
    sessions = sessions.map((candidate) => (candidate.id === sessionId ? changed : candidate));
    sessionListeners.forEach((listener) => listener(changed));
  }

  return {
    loadAppShell: async () => exampleAppShell as AppShell,

    listProjects: async () => [...projects],

    chooseFolder: async () => options.folder ?? EXAMPLE_NEW_FOLDER,

    addProject: async (path) => {
      if (!path.startsWith('/')) {
        const error: ProjectError = { kind: 'notAFolder', path };
        throw error;
      }

      const known = projects.find((project) => project.path === path);
      if (known) return known;

      const project: Project = {
        path,
        name: folderName(path),
        folderMissing: false,
        branch: null,
        stashes: 0,
      };
      projects = [...projects, project];
      return project;
    },

    moveProject: async (path, position) => {
      const moved = projects.find((project) => project.path === path);
      if (moved === undefined) return;

      const others = projects.filter((project) => project !== moved);
      others.splice(Math.min(position, others.length), 0, moved);
      projects = others;
    },

    removeProject: async (path) => {
      if (sessions.some((session) => session.projectPath === path)) {
        const error: ProjectError = { kind: 'hasSessions' };
        throw error;
      }

      projects = projects.filter((project) => project.path !== path);
    },

    // Only the main account has earlier sessions.
    listResumableSessions: async (projectPath, account) =>
      projectPath === EXAMPLE_PROJECT_WITH_SESSIONS &&
      (account == null || account === EXAMPLE_MAIN_ACCOUNT.name)
        ? (exampleResumableSessions as ResumableSession[])
        : [],

    // Like the core: the pinned ones first, each group in the order it was opened.
    listSessions: async () => [
      ...sessions.filter((session) => session.pinned),
      ...sessions.filter((session) => !session.pinned),
    ],

    listAccounts: async () => [...accounts],

    addAccount: async (name, path) => {
      const fail = (error: AccountError): never => {
        throw error;
      };
      const trimmed = name.trim();
      if (trimmed === '') fail({ kind: 'blankName' });
      const lower = trimmed.toLowerCase();
      if (accounts.some((account) => account.name.toLowerCase() === lower)) {
        fail({ kind: 'nameTaken' });
      }
      if (!path.startsWith('/')) fail({ kind: 'notAFolder', path });
      if (accounts.some((account) => account.folder === path)) fail({ kind: 'folderTaken' });

      const account: Account = { name: trimmed, folder: path, main: false };
      accounts = [...accounts, account];
      return account;
    },

    removeAccount: async (name) => {
      const account = accounts.find((candidate) => candidate.name === name);
      let error: AccountError | null = null;
      if (!account) error = { kind: 'unknown' };
      else if (account.main) error = { kind: 'main' };
      else if ([...sessionAccounts.values()].includes(name)) error = { kind: 'inUse' };
      if (error) throw error;

      accounts = accounts.filter((candidate) => candidate.name !== name);
    },

    listForgeLogins: async () => [...forgeLogins],

    forgeSignIn: async (host) => {
      const login = forgeLogin(host);
      if (login.instance.kind === 'gitLab') {
        return changeForgeLogin(host, {
          user: 'beispiel',
          name: 'Erika Beispiel',
          way: 'ssh',
          kept: true,
        });
      }
      throw {
        kind: 'needsToken',
        host,
        page: 'https://github.com/settings/tokens/new?description=Tower&scopes=repo,read:org',
      } satisfies ForgeError;
    },

    // Every token but `falsch` is taken.
    forgeSignInWithToken: async (host, token) => {
      forgeLogin(host);
      if (token.trim() === '' || token.trim() === 'falsch') {
        throw { kind: 'rejected', host } satisfies ForgeError;
      }
      return changeForgeLogin(host, { user: 'beispiel', name: null, way: 'manual', kept: true });
    },

    forgeSignOut: async (host) => changeForgeLogin(host, null),

    openForgeTokenPage: async (host) => {
      forgeLogin(host);
    },

    startFreshSession: async (projectPath, account, model) =>
      onAccount(
        open({
          id: `beispiel-neu-${++newSessions}`,
          projectPath,
          title: null,
          state: 'resting',
          queued: [],
          queuedImages: [],
          edited: null,
          details: { ...NO_DETAILS, model: model ?? null },
          background: [],
          turnTokens: 0,
          pinned: false,
          muted: false,
          suggestion: null,
        }),
        account,
      ),

    resumeSession: async (projectPath, sessionId, title, account) =>
      sessions.find((session) => session.id === sessionId) ??
      onAccount(
        open({
          id: sessionId,
          projectPath,
          title,
          state: 'resting',
          queued: [],
          queuedImages: [],
          edited: null,
          details: NO_DETAILS,
          background: [],
          turnTokens: 0,
          pinned: false,
          muted: false,
          suggestion: null,
        }),
        account,
      ),

    renameSession: async (sessionId, name) => {
      const session = sessions.find((candidate) => candidate.id === sessionId);
      if (!session) throw { kind: 'unknownSession' };

      // The example knows no title of Claude Code to go back to.
      const changed: Session = { ...session, title: name.trim() || session.title };
      sessions = sessions.map((candidate) => (candidate.id === sessionId ? changed : candidate));
      sessionListeners.forEach((listener) => listener(changed));
      return changed;
    },

    pinSession: async (sessionId, pinned) => mark(sessionId, { pinned }),

    muteSession: async (sessionId, muted) => mark(sessionId, { muted }),

    // The example has no Claude Code to run: its terminal greets and shows what is typed.
    openTerminal: async (sessionId, command) => {
      const session = sessions.find((candidate) => candidate.id === sessionId);
      if (!session) throw { kind: 'unknownSession' };
      if (session.state === 'working' || session.state === 'needsYou') throw { kind: 'atWork' };

      const changed = inState(session, 'inTerminal');
      const greeting = `${EXAMPLE_TERMINAL_GREETING}\r\n\r\n> ${command ?? ''}`;
      terminalListeners.forEach((listener) =>
        listener(sessionId, new TextEncoder().encode(greeting)),
      );
      return changed;
    },

    writeTerminal: async (sessionId, input) => {
      const shown = input.replaceAll('\r', '\r\n> ');
      terminalListeners.forEach((listener) => listener(sessionId, new TextEncoder().encode(shown)));
    },

    resizeTerminal: async () => {},

    closeTerminal: async (sessionId) => {
      const session = sessions.find((candidate) => candidate.id === sessionId);
      if (!session) throw { kind: 'unknownSession' };

      return inState(session, 'resting');
    },

    onTerminalOutput: (listener) => {
      terminalListeners.push(listener);
    },

    loadConversation: async (sessionId) => conversations.get(sessionId) ?? null,

    // Every example session takes the same commands.
    loadSlashCommands: async () => exampleSessions.slashCommands as SlashCommand[],
    // The example opens nothing outside of the window.
    runTowerCommand: async (name) => (name === 'tower:game' ? 'showGame' : 'failed'),
    loadGameState: async () => gameState,
    keepGameState: async (state) => {
      gameState = state;
    },

    loadToolCall: async (_sessionId, toolId) =>
      (exampleSessions.toolCalls as Record<string, ToolCall>)[toolId] ??
      (exampleWorkflow.toolCalls as Record<string, ToolCall>)[toolId] ??
      null,

    loadWorkflowSteps: async (_sessionId, toolId, agentId) =>
      (exampleWorkflow.steps as Record<string, Step[]>)[`${toolId}/${agentId}`] ?? null,

    loadMessageImage: async (_sessionId, imageId) => messageImages.get(imageId) ?? null,

    loadToolPicture: async (sessionId, toolId) => {
      const call = conversations
        .get(sessionId)
        ?.find((entry) => entry.kind === 'tool' && entry.id === toolId);
      if (call?.kind !== 'tool' || !call.picture) return null;

      const picture = pictureAt(call.picture.path);
      if (picture?.kind !== 'image') return { kind: 'missing' };
      if (call.name !== 'Edit') {
        return { kind: 'image', data: picture.data, format: picture.format };
      }

      return {
        kind: 'changed',
        before: withoutColours(picture.data),
        after: picture.data,
        format: picture.format,
      };
    },

    loadUsage: async () => exampleSessions.usage as AccountUsage[],

    // The example asks nobody: a moment later the fixed values are back. An account without
    // values of its own gets those of the first one.
    refreshUsage: async (account) => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      const unknown: UsageError = { kind: 'unknownAccount' };
      if (!accounts.some((known) => known.name === account)) throw unknown;

      const usage = exampleSessions.usage as AccountUsage[];
      const own = usage.find((known) => known.account === account);
      return own ?? { ...usage[0]!, account };
    },

    // The example asks nobody: a moment later a fixed answer is there. A session without a
    // message has none.
    sessionContext: async (sessionId) => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      const session = sessions.find((known) => known.id === sessionId);
      if (!session) throw { kind: 'unknownSession' } satisfies ContextError;
      if (sessionId.startsWith('beispiel-neu-'))
        throw { kind: 'noConversation' } satisfies ContextError;
      return EXAMPLE_CONTEXT;
    },

    // The example is no Tower: a fixed number stands in.
    loadMemory: async () => EXAMPLE_MEMORY_MEGABYTES,

    // The example has one file's text, whatever the path. A path that says so is missing.
    loadFile: async (path) => {
      if (path.includes('fehlt')) return { kind: 'missing' };
      // Sounds stand beside two others, or among many if their name says so.
      if (path.endsWith('.wav')) {
        const folder = path.slice(0, path.lastIndexOf('/') + 1);
        const many = /(viele|klang-\d+)\.wav$/.test(path);
        const others = many
          ? Array.from({ length: 30 }, (_, index) => `klang-${index + 10}.wav`).concat('viele.wav')
          : ['bell-low.wav', 'bell.wav'];
        const siblings = [...new Set([path, ...others.map((name) => folder + name)])].sort();

        return { kind: 'audio', path, changed: 0, siblings };
      }

      const picture = pictureAt(path);
      if (picture) return picture;
      if (path === EXAMPLE_PDF) return examplePdf.view as FileView;
      if (path.startsWith(EXAMPLE_UNPACKED) && path.endsWith('.xml')) {
        return { kind: 'text', path, language: 'xml', text: EXAMPLE_INVOICE, shortened: false };
      }
      if (path.endsWith('.txt') && path.includes('preise')) {
        return { kind: 'text', path, language: '', text: EXAMPLE_PRICES, shortened: false };
      }

      const ofProject = exampleProjectView(path);
      if (ofProject) return ofProject;

      return { ...exampleFile, path: path.startsWith('/') ? path : exampleFile.path } as FileView;
    },

    // Only the pictures of the example project can be drawn; for the ones a document names,
    // their descriptions stand.
    loadFileImage: async (path) => {
      const picture = pictureAt(path);

      return picture?.kind === 'image' ? picture.data : null;
    },

    loadAudio: async (path) => {
      if (path.endsWith('missing.wav')) return { kind: 'missing' };

      return { kind: 'sound', data: exampleBell(path.includes('low') ? 330 : 660) };
    },
    loadPdf: async (path) => (path === EXAMPLE_PDF ? examplePdf.data : null),
    viewPdfFile: async (_path, _index, name) => `${EXAMPLE_UNPACKED}/${name}`,
    openPdfFile: async () => {
      throw { kind: 'notOpened' } satisfies PdfError;
    },
    savePdfFile: async () => true,
    savePdfFiles: async (_path, _folder, existing) => (existing === 'ask' ? ['factur-x.xml'] : []),
    savePdf: async () => true,

    // The example opens no browser.
    openLink: async () => false,
    openPage: async () => false,
    // The example has no files: no name of an answer leads to one.
    findTextDocuments: async () => [],

    // The example asks nobody: the footer says nothing about a newer version.
    checkForUpdate: async () => (options.update ? EXAMPLE_UPDATE : null),
    checkPluginUpdates: () =>
      options.pluginsChecking
        ? new Promise<never>(() => {})
        : Promise.resolve(options.empty ? null : EXAMPLE_PLUGINS),
    hookTools: async () => (options.empty ? [] : EXAMPLE_HOOK_TOOLS),
    // The example keeps nothing: what is no `owner/name` is refused as the core would.
    setHookToolRepository: async (_tool, repository) => {
      const named = repository.trim() === '' || /^[\w.-]+\/[\w.-]+$/.test(repository.trim());
      if (!named) throw { kind: 'notARepository' };
    },

    // The example updates nothing: it says at once that the newer one is installed.
    checkClaudeUpdate: async () => (options.claudeUpdate ? EXAMPLE_CLAUDE_UPDATE : null),
    updateClaudeCode: async () => ({ kind: 'updated', version: EXAMPLE_CLAUDE_UPDATE.latest }),

    loadLinkSetup: async () => linkSetup,
    setLinks: async (settings) => {
      if (settings.domains.some(({ domain }) => /\s/.test(domain))) throw { kind: 'noDomain' };
      linkSetup = { ...linkSetup, settings };
    },

    // Only the first example session has changed something.
    loadSessionTimeline: async (sessionId) =>
      sessionId === exampleSessions.timeline[0]?.sessionId
        ? (exampleSessions.timeline as TimelineEntry[])
        : [],

    loadProjectTimeline: async (projectPath) =>
      projectPath === EXAMPLE_PROJECT_WITH_SESSIONS
        ? (exampleSessions.timeline as TimelineEntry[])
        : [],

    loadGlobalTimeline: async () => exampleSessions.timeline as TimelineEntry[],
    // The example knows the hits of one text only. A text of one character is too short.
    searchSessions: async (text, withTools) => {
      const typed = text.trim().toLowerCase();
      if (typed !== EXAMPLE_SEARCH_TEXT) {
        return { sessions: [], more: false, tooShort: typed.length < 2 };
      }

      return (withTools ? exampleSearch.foundWithTools : exampleSearch.found) as SearchResult;
    },

    withdrawQueued: async (sessionId, index, shown) => {
      const session = sessions.find((candidate) => candidate.id === sessionId);
      if (!session) throw { kind: 'unknownSession' };
      if (session.queued[index] !== shown) return;

      const queued = session.queued.filter((_, position) => position !== index);
      const queuedImages = session.queuedImages.filter((_, position) => position !== index);
      const changed: Session = { ...session, queued, queuedImages };
      sessions = sessions.map((candidate) => (candidate.id === sessionId ? changed : candidate));
      sessionListeners.forEach((listener) => listener(changed));
    },

    moveQueued: async (sessionId, index, shown, to) => {
      const session = sessions.find((candidate) => candidate.id === sessionId);
      if (!session) throw { kind: 'unknownSession' };
      if (session.queued[index] !== shown) return;

      const queued = session.queued.filter((_, position) => position !== index);
      queued.splice(to, 0, shown);
      const queuedImages = session.queuedImages.filter((_, position) => position !== index);
      queuedImages.splice(to, 0, session.queuedImages[index] ?? []);
      const changed: Session = { ...session, queued, queuedImages };
      sessions = sessions.map((candidate) => (candidate.id === sessionId ? changed : candidate));
      sessionListeners.forEach((listener) => listener(changed));
    },

    editQueued: async (sessionId, index, shown) => {
      const session = sessions.find((candidate) => candidate.id === sessionId);
      if (!session) throw { kind: 'unknownSession' };
      if (session.queued[index] !== shown) return null;

      change({ ...session, edited: { index } });

      return waitingMessages.get(shown) ?? { text: shown, shownText: null, images: [], pastes: [] };
    },

    saveQueued: async (sessionId, message) => {
      const session = sessions.find((candidate) => candidate.id === sessionId);
      if (!session) throw { kind: 'unknownSession' };
      const { edited } = session;
      if (!edited) return;

      const text = shownOf(message);
      waitingMessages.set(text, message);
      const queued = session.queued.map((shown, index) => (index === edited.index ? text : shown));
      change({ ...session, queued, edited: null });
    },

    leaveQueued: async (sessionId) => {
      const session = sessions.find((candidate) => candidate.id === sessionId);
      if (!session) throw { kind: 'unknownSession' };

      change({ ...session, edited: null });
    },

    // The example's turn ends at once when it is stopped.
    stopTurn: async (sessionId) => {
      const session = sessions.find((candidate) => candidate.id === sessionId);
      if (!session) throw { kind: 'unknownSession' };
      if (session.state !== 'working' && session.state !== 'needsYou') return;

      const conversation = conversations.get(sessionId) ?? [];
      const added: Entry[] = [{ kind: 'notice', notice: { kind: 'turnStopped' } }];
      conversations.set(sessionId, [...conversation, ...added]);
      conversationListeners.forEach((listener) =>
        listener({ sessionId, from: conversation.length, entries: added }),
      );
      const changed: Session = { ...session, state: 'yourTurn', background: [] };
      sessions = sessions.map((candidate) => (candidate.id === sessionId ? changed : candidate));
      sessionListeners.forEach((listener) => listener(changed));
    },

    // The example's work beside the turn ends at once when it is stopped.
    stopTask: async (sessionId, taskId) => {
      const session = sessions.find((candidate) => candidate.id === sessionId);
      if (!session) throw { kind: 'unknownSession' };

      if (session.background.some((task) => task.id === taskId)) {
        const background = session.background.filter((task) => task.id !== taskId);
        const changed: Session = { ...session, background };
        sessions = sessions.map((candidate) => (candidate.id === sessionId ? changed : candidate));
        sessionListeners.forEach((listener) => listener(changed));
      }

      const conversation = conversations.get(sessionId) ?? [];
      const from = conversation.findIndex(
        (entry) =>
          entry.kind === 'tool' && (entry.task === taskId || entry.workflow?.taskId === taskId),
      );
      if (from < 0) return;

      const after = conversation.map((entry): Entry =>
        entry.kind === 'tool' && entry.task === taskId
          ? {
              ...entry,
              task: null,
              outcome: entry.outcome === 'running' ? 'failed' : entry.outcome,
            }
          : stoppedWorkflow(entry, taskId),
      );
      conversations.set(sessionId, after);
      conversationListeners.forEach((listener) =>
        listener({ sessionId, from, entries: after.slice(from) }),
      );
    },

    // The example's work ends at once when it is stopped; taking it off does the same.
    async forgetTask(sessionId, taskId) {
      await this.stopTask(sessionId, taskId);
    },

    setPermissionMode: async (sessionId, mode) => inMode(sessionId, mode),

    // Like the core: the offered mode after the session's own, or the first.
    nextPermissionMode: async (sessionId) => {
      const offered = (exampleAppShell as AppShell).permissionModes;
      const current = sessions.find((candidate) => candidate.id === sessionId)?.details
        .permissionMode;
      const position = current ? offered.indexOf(current) : -1;

      return inMode(sessionId, offered[(position + 1) % offered.length]!);
    },

    // Only the project that says it has stashes has some.
    listStashes: async (projectPath) => {
      const project = projects.find((candidate) => candidate.path === projectPath);

      return project && project.stashes > 0 ? (exampleStashes.stashes as Stash[]) : [];
    },

    loadStash: async (_projectPath, index) =>
      (exampleStashes.contents as Record<string, StashContent>)[`${index}`] ?? null,

    ...exampleGitLog(),
    ...exampleMergeRequests(),

    // A session without example files has touched none.
    loadSessionFiles: async (sessionId) => {
      const session = sessions.find((candidate) => candidate.id === sessionId);
      if (!session) return null;

      return {
        files: sessionFiles.get(sessionId)?.files ?? [],
        branchStart: sessionFiles.get(sessionId)?.branchStart ?? null,
        atWork: session.state === 'working' || session.state === 'needsYou',
      };
    },

    ...exampleProjectFiles((sessionId) =>
      (sessionFiles.get(sessionId)?.files ?? []).map((file) => file.shownPath),
    ),

    // A session without example sources took nothing from the web.
    loadSessionSources: async (sessionId) =>
      sessions.some((session) => session.id === sessionId)
        ? ((exampleSessionSources as Record<string, SessionSources>)[sessionId] ?? {
            searches: [],
            pages: [],
            downloads: [],
            derived: [],
          })
        : null,
    loadReceivedFromWeb: async () =>
      '# Limits und Tarife\nJeder Tarif hat ein Fenster von fünf Stunden und ein Wochenlimit.',
    openSourceFolder: async () => true,
    openProjectTerminal: async () => true,
    saveSourceCopy: async () => true,
    saveDiagram: async () => true,
    saveDiagramPicture: async () => true,

    loadFileDiff: async (_sessionId, path, sinceBranch) => {
      const diffs = exampleSessionFiles.branchDiffs as Record<string, FileDiff>;

      return (sinceBranch ? diffs[path] : fileDiffs.get(path)) ?? null;
    },

    loadSessionActivity: async (projectPath) => {
      const ofProject = new Set(
        sessions.filter((session) => session.projectPath === projectPath).map(({ id }) => id),
      );

      return (exampleSessionFiles.activity as SessionActivity[]).filter((activity) =>
        ofProject.has(activity.sessionId),
      );
    },

    loadRecentSessions: async () => {
      const known = exampleSessionFiles.recent as RecentSession[];
      const open = new Set(sessions.map(({ id }) => id));
      const listed = new Set(known.map(({ sessionId }) => sessionId));
      // A session started in the example has not been said anything in yet.
      const fresh = sessions
        .filter(({ id }) => !listed.has(id))
        .map(({ id }) => ({
          sessionId: id,
          account: 'main',
          lastActiveSeconds: null,
          lastPrompt: null,
        }));
      return [...known.filter(({ sessionId }) => open.has(sessionId)), ...fresh];
    },

    // The example has no Git: the file just counts as unchanged from now on.
    discardFileChange: async (sessionId, path) => {
      const fail = (error: DiscardError): never => {
        throw error;
      };
      const session = sessions.find((candidate) => candidate.id === sessionId);
      if (!session) return fail({ kind: 'unknownSession' });
      if (session.state === 'working' || session.state === 'needsYou') fail({ kind: 'atWork' });
      const listed = sessionFiles.get(sessionId);
      const file = listed?.files.find((candidate) => candidate.path === path);
      if (!listed || !file) return fail({ kind: 'notOfSession' });
      if (!file.discardable) fail({ kind: 'nothingToDiscard' });

      for (const [id, other] of sessionFiles) {
        const files = other.files.map((candidate) =>
          candidate.path === path
            ? { ...candidate, git: 'unchanged' as const, discardable: false }
            : candidate,
        );
        sessionFiles.set(id, { ...other, files });
      }
      fileDiffs.set(path, {
        diff: '',
        language: fileDiffs.get(path)?.language ?? '',
        image: null,
        missing: false,
        shortened: false,
        compared: true,
        edits: [],
      });
    },

    loadFileConflicts: async () =>
      (exampleSessionFiles.conflicts as SessionConflict[]).filter((conflict) =>
        sessions.some((session) => session.id === conflict.sessionId),
      ),

    sendMessage: async (sessionId, text) => answer(sessionId, text),

    sendComposedMessage: async (sessionId, message) => {
      if (message.images.some((image) => !image.mediaType.startsWith('image/'))) {
        throw { kind: 'attachment', error: { kind: 'notAnImage' } };
      }

      const shown = shownOf(message);
      waitingMessages.set(shown, message);
      const images = message.images.map((image) => {
        const id = `bild-${messageImages.size + 1}`;
        messageImages.set(id, `data:${image.mediaType};base64,${image.data}`);
        return id;
      });
      answer(sessionId, shown, message.pastes, images);
    },

    checkImage: async (mediaType, bytes) => {
      if (!mediaType.startsWith('image/')) throw { kind: 'notAnImage' };
      if (bytes > EXAMPLE_MOST_IMAGE_BYTES) {
        throw { kind: 'tooLarge', mostBytes: EXAMPLE_MOST_IMAGE_BYTES };
      }
    },

    // Like the core: relative to the project folder inside it, in quotes with a blank.
    mentionFiles: async (projectPath, paths) =>
      paths
        .map((path) =>
          path.startsWith(`${projectPath}/`) ? path.slice(projectPath.length + 1) : path,
        )
        .map((path) => (/\s/.test(path) ? `@"${path}" ` : `@${path} `))
        .join(''),

    // No microphone: it hears at once, and always the same.
    startDictation: async () => {
      dictationListeners.forEach((listener) => listener());
      let step = 0;
      const tell = () => {
        const level = EXAMPLE_LEVELS[step % EXAMPLE_LEVELS.length] ?? 0;
        levelListeners.forEach((listener) => listener(level));
        step += 1;
      };
      tell();
      clearInterval(speaking);
      clearTimeout(offset);
      // Half a step later than the wave takes the level, so the two never meet and the
      // pictures of the tests come out the same each time.
      offset = setTimeout(() => {
        tell();
        speaking = setInterval(tell, EXAMPLE_LEVEL_MS);
      }, EXAMPLE_LEVEL_MS / 2);
    },

    stopDictation: async () => {
      clearTimeout(offset);
      clearInterval(speaking);
      return {
        kind: 'text',
        text: EXAMPLE_DICTATED,
        sendWord: dictationSetup.sendWord,
      };
    },

    cancelDictation: async () => {
      clearTimeout(offset);
      clearInterval(speaking);
    },

    onDictationListening: (listener) => {
      dictationListeners.push(listener);
    },

    onDictationLevel: (listener) => {
      levelListeners.push(listener);
    },

    onDictationFull: () => {},

    loadDictationSetup: async () => ({ ...dictationSetup }),

    loadSpeechModel: async (model) => {
      const models = dictationSetup.models.map((choice) => ({
        ...choice,
        there: choice.there || choice.model === model,
        chosen: choice.model === model,
      }));
      dictationSetup = { ...dictationSetup, models };
    },

    cancelSpeechModel: async () => {},

    chooseSpeechModel: async (model) => {
      const models = dictationSetup.models.map((choice) => ({
        ...choice,
        chosen: choice.model === model,
      }));
      dictationSetup = { ...dictationSetup, models };
    },

    removeSpeechModel: async (model) => {
      const models = dictationSetup.models.map((choice) => ({
        ...choice,
        there: choice.there && choice.model !== model,
      }));
      dictationSetup = { ...dictationSetup, models };
    },

    onSpeechModelProgress: () => {},

    languageServers: async () => [...languageServers],

    enableLanguageServer: async (kind) => {
      languageServers = languageServers.map((server) =>
        server.kind === kind ? { ...server, enabled: true, installed: true } : server,
      );
      return [...languageServers];
    },

    disableLanguageServer: async (kind) => {
      languageServers = languageServers.map((server) =>
        server.kind === kind ? { ...server, enabled: false } : server,
      );
      return [...languageServers];
    },

    installMissingProgram: async (kind) => {
      languageServers = languageServers.map((server) =>
        server.kind === kind ? { ...server, missing: null } : server,
      );
      return [...languageServers];
    },

    cancelLanguageServer: async () => {},

    removeLanguageServer: async (kind) => {
      languageServers = languageServers.map((server) =>
        server.kind === kind ? { ...server, enabled: false, installed: false } : server,
      );
      return [...languageServers];
    },

    onLanguageServerProgress: () => {},

    // The example has no disk: what is typed counts as saved at once.
    async openForEditing(path) {
      const view = await this.loadFile(path, null);
      if (view.kind === 'missing') return { kind: 'missing' };
      if (view.kind !== 'text') return { kind: 'locked', reason: 'notText' };

      const isCompose = path.endsWith('/compose.yaml');
      return {
        kind: 'text',
        language: isCompose ? 'yaml' : view.language,
        file: {
          path: view.path,
          generation: 1,
          status: { kind: 'saved' },
          canTakeBack: false,
          changes: [],
          byOthers: false,
          text: isCompose ? EXAMPLE_COMPOSE : view.text,
        },
      };
    },
    // Whoever types this word gets a conflict to look at.
    editFile: async (path, generation, _revision, text) => {
      if (!text.includes('Konflikt')) return;
      tellEdited({
        path,
        generation,
        status: { kind: 'conflict', number: 1, overlaps: 1, deleted: false },
        canTakeBack: false,
        changes: [],
        byOthers: false,
      });
    },
    saveEditedFile: async () => {},
    closeEditedFile: async () => {},
    loadEditConflict: async () => [
      { kind: 'settled', text: 'services:\n' },
      { kind: 'overlap', mine: '  # Konflikt\n  dev:\n', theirs: '  entwicklung:\n' },
    ],
    decideEditConflict: async (path) =>
      tellEdited({
        path,
        generation: 1,
        status: { kind: 'saved' },
        canTakeBack: true,
        text: null,
        changes: [],
        byOthers: false,
      }),
    takeBackEditDecision: async () => {},
    codeCompletions: async () => ({
      items: [
        exampleCompletion('services', 'array', 'variable'),
        exampleCompletion('servicesOf', '(string $name): array', 'function'),
        exampleCompletion('ServiceList', 'App\\Docker', 'type'),
        exampleCompletion('SERVICE_LIMIT', '10', 'constant'),
      ],
      incomplete: false,
    }),
    codeCompletionInfo: async () => ({ text: 'Alle Dienste aus `compose.yaml`.', edits: [] }),
    codeProblems: async (_path, text) => exampleProblems(text),
    codeSupport: async (path) => (path.endsWith('.md') ? 'unknown' : 'ready'),
    codeName: async (_path, _text, line) => ({
      name: 'services',
      range: { fromLine: line, fromColumn: 0, toLine: line, toColumn: 8 },
    }),
    previewRename: async (path, line, _column, newName) => ({
      plan: 1,
      folders: [],
      files: [
        {
          path,
          newPath: null,
          places: [{ line, before: '', old: 'services', new: newName, after: ':' }],
        },
        {
          path: path.replace(/[^/]+$/, 'ServiceList.php'),
          newPath: path.replace(/[^/]+$/, 'DienstListe.php'),
          places: [
            {
              line: 11,
              before: 'return $this->',
              old: 'services',
              new: newName,
              after: '[$name];',
            },
            {
              line: 27,
              before: 'foreach ($this->',
              old: 'services',
              new: newName,
              after: ' as $one) {',
            },
          ],
        },
      ],
    }),
    renameCode: async () => {},
    undoRename: async () => {},
    onEditedFileChanged: (listener) => (tellEdited = listener),

    codeTokens: async () => null,

    codeDefinitions: async (path, line) =>
      line === 11 ? [{ path, line: 6, column: 11, lineText: 'pub struct Limit {' }] : [],

    setDictationLanguage: async (language) => {
      const sendWord = language === 'de' ? 'senden' : 'send';
      dictationSetup = { ...dictationSetup, language, sendWord };
    },

    setDictationRelease: async (release) => {
      dictationSetup = { ...dictationSetup, release };
    },

    listFavorites: async () => favorites,

    addFavorite: async (sessionId, text) => {
      const session = sessions.find((candidate) => candidate.id === sessionId);
      if (!session) throw { kind: 'unknownSession' };

      const favorite: Favorite = {
        sessionId,
        projectPath: session.projectPath,
        title: session.title,
        account: sessionAccounts.get(sessionId) ?? EXAMPLE_MAIN_ACCOUNT.name,
        text,
        keptSeconds: Math.floor(Date.now() / 1000),
      };
      favorites = [favorite, ...favorites];
      return favorites;
    },

    removeFavorite: async (sessionId, text) => {
      favorites = favorites.filter((one) => one.sessionId !== sessionId || one.text !== text);
      return favorites;
    },

    checkFavorite: async () => {},

    listTemplates: async () => [...templates],

    addTemplate: async (name, text) => {
      if (name.trim() === '') refuseTemplate({ kind: 'blankName' });
      if (text.trim() === '') refuseTemplate({ kind: 'blankText' });
      if (templateNamed(name)) refuseTemplate({ kind: 'nameTaken' });

      templates = [...templates, { name: name.trim(), text }];
      return [...templates];
    },

    renameTemplate: async (name, newName) => {
      const renamed = templateNamed(name) ?? refuseTemplate({ kind: 'unknown' });
      if (newName.trim() === '') refuseTemplate({ kind: 'blankName' });
      if (templateNamed(newName, renamed)) refuseTemplate({ kind: 'nameTaken' });

      templates = templates.map((template) =>
        template === renamed ? { ...template, name: newName.trim() } : template,
      );
      return [...templates];
    },

    removeTemplate: async (name) => {
      const removed = templateNamed(name) ?? refuseTemplate({ kind: 'unknown' });

      templates = templates.filter((template) => template !== removed);
      return [...templates];
    },

    // Nobody drags files into the example: a test plays it with an event on the window.
    onFilesDragged: (listener) => {
      window.addEventListener(EXAMPLE_DRAG_EVENT, (event) =>
        listener((event as CustomEvent<FileDrag>).detail),
      );
    },

    decidePermission: async (sessionId, requestId, allow) => {
      settle(sessionId, (entry) =>
        entry.kind === 'permission' && entry.requestId === requestId
          ? { ...entry, decision: allow ? 'allowed' : 'denied' }
          : entry,
      );
    },

    answerQuestions: async (sessionId, requestId, picked) => {
      settle(sessionId, (entry) =>
        entry.kind === 'question' && entry.requestId === requestId
          ? {
              ...entry,
              answer: { kind: 'given', answers: picked.map((labels) => labels.join(', ')) },
            }
          : entry,
      );
    },

    closeSession: async (sessionId, evenAtWork) => {
      const session = sessions.find((candidate) => candidate.id === sessionId);
      if (!session) throw { kind: 'unknownSession' };
      const atWork = session.state === 'working' || session.state === 'needsYou';
      if (atWork && !evenAtWork) throw { kind: 'atWork' };

      sessions = sessions.filter((candidate) => candidate.id !== sessionId);
      conversations.delete(sessionId);
      sessionAccounts.delete(sessionId);
      closedListeners.forEach((listener) => listener(sessionId));
    },

    // The example has nothing to quit.
    quit: async () => {},

    // The example runs in a browser, which has its own window.
    startWindowDrag: () => {},
    minimizeWindow: () => {},
    toggleMaximizeWindow: () => {},
    closeWindow: () => {},
    setWindowZoom: () => {},

    onSessionClosed: (listener) => {
      closedListeners.push(listener);
    },

    onSessionRenewed: (listener) => {
      renewedListeners.push(listener);
    },

    onQuitRequested: () => {},

    onSessionChanged: (listener) => {
      sessionListeners.push(listener);
    },

    // The example's usage never changes.
    onUsageChanged: () => {},
    // The example watches no folders: its files never change.
    watchProjectFolders: async () => {},
    onProjectFilesChanged: () => {},

    onConversationChanged: (listener) => {
      conversationListeners.push(listener);
    },
  };
}
