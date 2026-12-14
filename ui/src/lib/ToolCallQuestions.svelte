<script lang="ts">
  // The questions of a call of Claude's tool for asking the user, as the conversation shows
  // them: with the answers given, or without when there are none (yet). Shown only.
  import type { Answer, Question } from './bridge';
  import type { Translate } from './i18n';
  import QuestionRequest from './QuestionRequest.svelte';

  let {
    questions,
    answers,
    t,
  }: { questions: Question[]; answers: string[] | null | undefined; t: Translate } = $props();

  const answer = $derived<Answer>(answers != null ? { kind: 'given', answers } : { kind: 'open' });
</script>

<QuestionRequest {questions} {answer} {t} readonly />
