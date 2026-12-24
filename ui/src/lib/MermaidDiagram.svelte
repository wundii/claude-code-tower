<script lang="ts">
  // A Mermaid diagram of an answer: drawn from its code, in the frame all diagrams have.
  import type { TextKey } from './bridge';
  import DiagramFrame from './DiagramFrame.svelte';
  import type { Translate } from './i18n';
  import { diagramKind, drawMermaid, type Diagram, type DiagramKind } from './mermaid';

  let {
    code,
    t,
    draw = drawMermaid,
  }: {
    code: string;
    t: Translate;
    /** Draws the diagram; the tests give another. */
    draw?: (code: string) => Promise<Diagram>;
  } = $props();

  const KIND_TEXTS: Record<DiagramKind, TextKey> = {
    flowchart: 'diagram.kind.flowchart',
    sequence: 'diagram.kind.sequence',
    class: 'diagram.kind.class',
    state: 'diagram.kind.state',
    er: 'diagram.kind.er',
    gantt: 'diagram.kind.gantt',
    pie: 'diagram.kind.pie',
    mindmap: 'diagram.kind.mindmap',
    timeline: 'diagram.kind.timeline',
    git: 'diagram.kind.git',
    journey: 'diagram.kind.journey',
    other: 'console.code.diagram',
  };

  const title = $derived(t(KIND_TEXTS[diagramKind(code)]));
  let svg = $state.raw<Diagram | null>(null);
  let problem = $state<string | null>(null);

  $effect(() => {
    const wanted = code;
    let current = true;
    problem = null;
    draw(wanted).then(
      (drawn) => {
        if (!current) return;
        svg = drawn;
      },
      (error: unknown) => {
        if (!current) return;
        svg = null;
        problem = error instanceof Error ? error.message : String(error);
      },
    );
    return () => {
      current = false;
    };
  });
</script>

<DiagramFrame kind="diagram" {title} {code} diagram={svg} {problem} {t} />
