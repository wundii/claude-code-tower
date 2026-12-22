import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { createExampleBridge, type SlashCommand } from './bridge';
import { createTranslate } from './i18n';
import SlashCommandPopup from './SlashCommandPopup.svelte';

const shell = await createExampleBridge().loadAppShell();
const t = createTranslate(shell.texts);

const commands: SlashCommand[] = [
  {
    name: 'compact',
    description: null,
    skill: false,
    terminal: false,
    tower: false,
    arguments: [],
  },
  {
    name: 'review-pr',
    description: 'Prüft einen Pull Request',
    skill: true,
    terminal: false,
    tower: false,
    arguments: [],
  },
  { name: 'mcp', description: null, skill: false, terminal: true, tower: false, arguments: [] },
  {
    name: 'claude:account',
    description: 'Öffnet dein Konto',
    skill: false,
    terminal: false,
    tower: true,
    arguments: [],
  },
];

describe('SlashCommandPopup', () => {
  it('lists the commands with slash, marks skills and says what they do', () => {
    render(SlashCommandPopup, { props: { commands, active: 0, t, onPick: () => {} } });

    expect(screen.getByText('/compact')).toBeTruthy();
    expect(screen.getByText('Prüft einen Pull Request')).toBeTruthy();
    expect(screen.getAllByText(t('console.commands.skill'))).toHaveLength(1);
    expect(screen.getAllByText(t('terminal.open'))).toHaveLength(1);
    expect(screen.getAllByText(t('console.commands.tower'))).toHaveLength(1);
  });

  it('marks the active command', () => {
    render(SlashCommandPopup, { props: { commands, active: 1, t, onPick: () => {} } });

    const marked = screen.getByRole('option', { selected: true });
    expect(marked.textContent).toContain('/review-pr');
  });

  it('picks the command the user clicks', async () => {
    const picked: string[] = [];
    render(SlashCommandPopup, {
      props: {
        commands,
        active: 0,
        t,
        onPick: (command: SlashCommand) => picked.push(command.name),
      },
    });

    await fireEvent.click(screen.getByText('/review-pr'));

    expect(picked).toEqual(['review-pr']);
  });
});
