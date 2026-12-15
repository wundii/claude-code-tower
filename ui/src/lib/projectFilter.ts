// Which projects and sessions of the side bar a typed text leaves (spec 0017, S1 to S6).

import type { Project, Session } from './bridge';

export interface FilteredProject {
  project: Project;
  sessions: Session[];
}

export function isFiltering(query: string): boolean {
  return query.trim() !== '';
}

/**
 * The projects with their sessions, in their order. A project whose name fits keeps all of
 * its sessions; of any other only those stay that fit by their title. Several words may
 * stand in the project's name and the title together: "tower tests".
 */
export function filterProjects(
  projects: Project[],
  sessionsOf: (projectPath: string) => Session[],
  query: string,
  untitled: string,
): FilteredProject[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const holdsAll = (text: string) => words.every((word) => text.toLowerCase().includes(word));

  return projects.flatMap((project) => {
    const all = sessionsOf(project.path);
    if (holdsAll(project.name)) return [{ project, sessions: all }];

    const sessions = all.filter((session) =>
      holdsAll(`${project.name} ${session.title ?? untitled}`),
    );
    return sessions.length === 0 ? [] : [{ project, sessions }];
  });
}
