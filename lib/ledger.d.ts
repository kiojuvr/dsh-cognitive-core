/**
 * The shared read contract for the overview material.
 *
 * Two readers see the same ledger: the recall block (for the model) and the
 * dashboard (for the human). They must select the same objective tree, the
 * same current task, and the same set of other open tasks; otherwise one
 * workspace shows two different pictures (D79 / D83).
 *
 * D84 turns the task side from two reserved subjects into a task set: the
 * current position is the active `task_state` whose subject is `current task`,
 * and everything else active is "remaining". The objective tree is still a
 * naming convention over ordinary `decision` facts (`objective`, `objective/a`,
 * `objective/a/b`), with two additions: a node may carry `paths` / `docs`, and
 * a retracted ancestor hides its subtree from readers without deleting it.
 *
 * These helpers live in the core because the memory plugin, the dashboard and
 * the checks all depend on it. They are pure: no I/O, no clock.
 */
import { type Fact, type Milestone } from './fact.js';
/** The one decision subject treated as the objective root. */
export declare const OBJECTIVE_SUBJECT = "objective";
/** The one task-state subject treated as the current position (D84). */
export declare const CURRENT_TASK_SUBJECT = "current task";
/**
 * The legacy single-blob subject. It is no longer written: the migration
 * retracts it and splits its content into `task/<key>` facts (D84).
 */
export declare const REMAINING_SUBJECT = "remaining";
/** The subject prefix of an individual task. */
export declare const TASK_SUBJECT_PREFIX = "task/";
/** The subject prefix of a means node (D88). */
export declare const COMPONENT_SUBJECT_PREFIX = "component/";
/** The objective root: a decision with the reserved subject, whatever its case. */
export declare function isObjectiveRoot(fact: Fact): boolean;
/**
 * A node of the objective tree: a decision whose subject is the root or a
 * path below it (`objective/phase3/memory`).
 */
export declare function isObjectiveNode(fact: Fact): boolean;
/** Depth below the root: `objective` is 0, `objective/a/b` is 2. */
export declare function objectiveDepth(fact: Fact): number;
/** Whether a subject names an objective (the root or below it). */
export declare function isObjectiveSubject(subject: string): boolean;
/** Whether a subject names a means node (D88). */
export declare function isComponentSubject(subject: string): boolean;
/**
 * A means node: a decision whose subject is `component/<key>` (D88). It has no
 * hierarchy of its own; it points at the objective it serves.
 */
export declare function isComponentNode(fact: Fact): boolean;
/** Either kind of node the tree draws: an objective or a means. */
export declare function isTreeNode(fact: Fact): boolean;
/** The node's acceptance items (D89), or an empty list when it has none. */
export declare function milestonesOf(fact: Fact): Milestone[];
/** How many of the node's own acceptance items are met (D89). */
export interface MilestoneProgress {
    done: number;
    total: number;
}
export declare function milestoneProgress(fact: Fact): MilestoneProgress;
/** `objective` / `component` / `undefined` for anything else. */
export declare function nodeKindOf(fact: Fact): 'objective' | 'component' | undefined;
/** The nodes this component needs (D88), normalized. */
export declare function requiresOf(fact: Fact): string[];
/** The nodes this component checks (D88), normalized. */
export declare function verifiesOf(fact: Fact): string[];
/** The objective a component serves, or `undefined` when it serves nothing. */
export declare function servedObjectiveOf(fact: Fact): string | undefined;
/**
 * The parent path of an objective subject, or `undefined` for the root and for
 * subjects outside the tree. `objective/a` has the parent `objective`, so the
 * root is the only node without one.
 */
export declare function objectiveParentSubject(subject: string): string | undefined;
/** The subject path of a node, root first: `['objective', 'objective/a']`. */
export declare function objectivePath(fact: Fact): string[];
/** Whether `subject` is `node` or below it. Case-insensitive, like the keys. */
export declare function isUnderObjective(subject: string, node: string): boolean;
/** The objective tree, root first, sorted by subject path (D84). */
export declare function objectiveNodes(facts: readonly Fact[]): Fact[];
/** The subjects of objective nodes that were retracted, at any depth. */
export declare function retractedObjectiveSubjects(facts: readonly Fact[]): Set<string>;
/**
 * Whether any ancestor of `node` is retracted. The node itself is excluded:
 * a retracted node is hidden by its own status, not as its own ancestor.
 */
export declare function hasRetractedAncestor(facts: readonly Fact[], node: Fact | string): boolean;
/** A node a reader may draw: active and not below a retracted branch. */
export declare function isVisibleObjectiveNode(facts: readonly Fact[], node: Fact): boolean;
/** The tree the readers show: active nodes without a retracted ancestor. */
export declare function visibleObjectiveNodes(facts: readonly Fact[]): Fact[];
/**
 * The whole tree the readers draw (D88): objectives, plus the means nodes whose
 * served objective is visible. A means whose objective is gone is not drawn —
 * it is history, reachable from the ledger, not from the picture.
 */
export declare function visibleTreeNodes(facts: readonly Fact[]): Fact[];
/**
 * The parent of a node in the drawn tree: objectives follow the subject path,
 * means nodes hang from the objective they serve (D88).
 */
export declare function nodeParentKey(facts: readonly Fact[], subject: string): string | undefined;
/** The path a reader sees for a node, root first: `[objective, objective/a, component/x]`. */
export declare function nodePath(facts: readonly Fact[], ref: string): string[];
/** Depth in the drawn tree: root 0, a means under a depth-1 objective is 2. */
export declare function nodeDepth(facts: readonly Fact[], subject: string): number;
/** Why a node reference cannot be used, or `undefined` when it can (D88). */
export type NodeRefProblem = 'node_not_found' | 'node_retracted' | 'node_retracted_ancestor';
export declare function nodeRefProblem(facts: readonly Fact[], ref: string): NodeRefProblem | undefined;
/** The objective root, if one is active. */
export declare function selectObjectiveRoot(facts: readonly Fact[]): Fact | undefined;
/**
 * Why a `serves` reference cannot be used for a new task, or `undefined` when
 * it can. The target must be an active node and no ancestor may be retracted
 * (D84 §3.5): a retracted branch stays readable as history, but no new work is
 * filed under it.
 */
export type ObjectiveRefProblem = 'objective_not_found' | 'objective_retracted' | 'objective_retracted_ancestor';
export declare function objectiveRefProblem(facts: readonly Fact[], serves: string): ObjectiveRefProblem | undefined;
/**
 * Why a new objective node cannot be created at `subject`, or `undefined`.
 *
 * The root has no parent. Every other node needs its immediate parent to be
 * active: `objective/a/b` cannot be written before `objective/a`, because the
 * path would otherwise mean two different trees depending on when `a` appears.
 */
export type ObjectiveParentProblem = 'objective_parent_missing' | 'objective_retracted_ancestor';
export declare function objectiveParentProblem(facts: readonly Fact[], subject: string): ObjectiveParentProblem | undefined;
/** The current position: the active task state with subject `current task`. */
export declare function isCurrentTask(fact: Fact): boolean;
/** Every other active task state: `task/<key>` after the migration. */
export declare function isRemaining(fact: Fact): boolean;
/** The objective node a task serves, normalized, or `undefined` when unlinked. */
export declare function servesOf(fact: Fact): string | undefined;
/**
 * Active tasks that serve `node`, directly or through a means node (D88). A
 * task serving `component/dashboard` counts for that component and for every
 * objective above it, so an objective's weight is the work it carries.
 */
export declare function tasksServing(facts: readonly Fact[], node: string): Fact[];
/**
 * The current task. Exactly one is expected; if a corrupt ledger holds several,
 * the newest wins so every reader picks the same one (D84).
 */
export declare function selectCurrentTask(facts: readonly Fact[]): Fact | undefined;
/** The other active tasks, newest first. */
export declare function selectRemainingTasks(facts: readonly Fact[]): Fact[];
/**
 * The newest other task. Kept for readers that only need one line; new readers
 * should use `selectRemainingTasks` so no task disappears from the picture.
 */
export declare function selectRemaining(facts: readonly Fact[]): Fact | undefined;
/**
 * The path of the current task's `serves`, root first. A task that serves a
 * means node yields `[objective, objective/a, component/x]` (D88).
 */
export declare function currentNodePath(facts: readonly Fact[]): string[];
/**
 * The objective path of the current task, root first. Empty when there is no
 * current task or it has no `serves` (an unlinked legacy task).
 */
export declare function currentObjectivePath(facts: readonly Fact[]): string[];
