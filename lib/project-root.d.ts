/**
 * The project root is the nearest ancestor containing `.git`; without one the
 * starting directory is used.
 *
 * This mirrors DSH's own definition of a project root (see the skills
 * subsystem: `<projectRoot>/.dsh/skills` is the highest-priority project-local
 * skill root). Reusing it means plugin state lands beside the same `.dsh`
 * directory the rest of the harness already treats as project-local.
 */
export declare function findProjectRoot(start: string): string;
/**
 * A file under the project-local `.dsh` root: `<projectRoot>/.dsh/<area>/<name>`.
 *
 * Keeping every plugin's state in its own area under one `.dsh` directory makes
 * deletion the reset story: removing the area directory empties the ledger and
 * nothing else has to be told about it.
 */
export declare function workspaceFile(projectRoot: string, area: string, name: string): string;
