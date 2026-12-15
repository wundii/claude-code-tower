import { describe, expect, it } from 'vitest';
import type { Project, Session } from './bridge';
import { filterProjects } from './projectFilter';

const PROJECTS = [
  { name: 'tower', path: '/tower' },
  { name: 'dashboard', path: '/dashboard' },
] as Project[];
const SESSIONS = [
  { id: '1', projectPath: '/tower', title: 'Tests schreiben' },
  { id: '2', projectPath: '/tower', title: null },
  { id: '3', projectPath: '/dashboard', title: 'Tests reparieren' },
] as Session[];

function left(query: string): string[] {
  const sessionsOf = (path: string) => SESSIONS.filter((one) => one.projectPath === path);

  return filterProjects(PROJECTS, sessionsOf, query, 'Neue Session').map(
    ({ project, sessions }) => `${project.name}: ${sessions.map(({ id }) => id).join()}`,
  );
}

describe('filterProjects', () => {
  it('leaves everything without a text', () => {
    expect(left('  ')).toEqual(['tower: 1,2', 'dashboard: 3']);
  });

  it('keeps all sessions of a project whose name fits', () => {
    expect(left('TOW')).toEqual(['tower: 1,2']);
  });

  it('keeps the sessions that fit by their title, also one without', () => {
    expect(left('tests')).toEqual(['tower: 1', 'dashboard: 3']);
    expect(left('neue')).toEqual(['tower: 2']);
    expect(left('gibt es nicht')).toEqual([]);
  });

  it('takes words from the project and the title together', () => {
    expect(left('tests dash')).toEqual(['dashboard: 3']);
  });
});
