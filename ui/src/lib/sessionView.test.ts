import { flushSync } from 'svelte';
import { describe, expect, it } from 'vitest';
import { createExampleBridge } from './bridge';
import { SessionsState } from './sessions.svelte';
import { SessionViewState } from './sessionView.svelte';

async function state(sessionId = 'beispiel-1') {
  const sessions = new SessionsState(createExampleBridge());
  await sessions.load();
  await sessions.select(sessionId);

  return { sessions, views: new SessionViewState(sessions) };
}

describe('SessionViewState', () => {
  it('starts with the conversation', async () => {
    const { views } = await state();

    expect(views.view).toBe('conversation');
  });

  it('shows the view that was chosen', async () => {
    const { views } = await state();

    views.show('files');

    expect(views.view).toBe('files');
  });

  it('starts another session with its conversation', async () => {
    const { sessions, views } = await state();
    views.show('timeline');

    await sessions.select('beispiel-2');

    expect(views.view).toBe('conversation');
  });

  it('opens the commands at the newest call', async () => {
    const { sessions, views } = await state();

    views.show('commands');

    expect(views.view).toBe('commands');
    expect(sessions.toolCallId).toBe(sessions.toolCallIds.at(-1));
  });

  it('shows the commands when a tool call is opened from elsewhere', async () => {
    const { sessions, views } = await state();

    sessions.showToolCall(sessions.toolCallIds[0]!);

    expect(views.view).toBe('commands');
  });

  it('is back at the conversation once the tool call is left', async () => {
    const { sessions, views } = await state();
    views.show('commands');

    sessions.showToolCall(null);

    expect(views.view).toBe('conversation');
  });

  it('leaves the tool call when another view is chosen', async () => {
    const { sessions, views } = await state();
    views.show('commands');

    views.show('timeline');

    expect(sessions.toolCallId).toBeNull();
    expect(views.view).toBe('timeline');
  });

  it('marks the conversation when something came in while another view is shown', async () => {
    const { sessions, views } = await state();
    flushSync();
    views.show('files');
    flushSync();

    expect(views.conversationHasNews).toBe(false);

    sessions.conversation = [
      ...sessions.conversation,
      { kind: 'assistant', text: 'Fertig.', streaming: false },
    ];
    flushSync();

    expect(views.conversationHasNews).toBe(true);
  });

  it('drops the mark once the conversation is shown again', async () => {
    const { sessions, views } = await state();
    flushSync();
    views.show('files');
    flushSync();
    sessions.conversation = [
      ...sessions.conversation,
      { kind: 'assistant', text: 'Fertig.', streaming: false },
    ];

    views.show('conversation');
    flushSync();
    views.show('files');
    flushSync();

    expect(views.conversationHasNews).toBe(false);
  });
});
