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
import { isActiveFact, normalizeKey, type Fact, type Milestone } from './fact.js'

/** The one decision subject treated as the objective root. */
export const OBJECTIVE_SUBJECT = 'objective'

/** The one task-state subject treated as the current position (D84). */
export const CURRENT_TASK_SUBJECT = 'current task'

/**
 * The legacy single-blob subject. It is no longer written: the migration
 * retracts it and splits its content into `task/<key>` facts (D84).
 */
export const REMAINING_SUBJECT = 'remaining'

/** The subject prefix of an individual task. */
export const TASK_SUBJECT_PREFIX = 'task/'

/** The subject prefix of a means node (D88). */
export const COMPONENT_SUBJECT_PREFIX = 'component/'

function subjectOf(fact: Fact): string {
  return normalizeKey(fact.subject)
}

// ---------------------------------------------------------------------------
// The objective tree
// ---------------------------------------------------------------------------

/** The objective root: a decision with the reserved subject, whatever its case. */
export function isObjectiveRoot(fact: Fact): boolean {
  return fact.kind === 'decision' && subjectOf(fact) === OBJECTIVE_SUBJECT
}

/**
 * A node of the objective tree: a decision whose subject is the root or a
 * path below it (`objective/phase3/memory`).
 */
export function isObjectiveNode(fact: Fact): boolean {
  if (fact.kind !== 'decision') return false
  const subject = subjectOf(fact)
  return subject === OBJECTIVE_SUBJECT || subject.startsWith(`${OBJECTIVE_SUBJECT}/`)
}

/** Depth below the root: `objective` is 0, `objective/a/b` is 2. */
export function objectiveDepth(fact: Fact): number {
  const subject = subjectOf(fact)
  if (subject === OBJECTIVE_SUBJECT) return 0
  return subject.split('/').length - 1
}

/** Whether a subject names an objective (the root or below it). */
export function isObjectiveSubject(subject: string): boolean {
  const key = normalizeKey(subject)
  return key === OBJECTIVE_SUBJECT || key.startsWith(`${OBJECTIVE_SUBJECT}/`)
}

/** Whether a subject names a means node (D88). */
export function isComponentSubject(subject: string): boolean {
  return normalizeKey(subject).startsWith(COMPONENT_SUBJECT_PREFIX)
}

/**
 * A means node: a decision whose subject is `component/<key>` (D88). It has no
 * hierarchy of its own; it points at the objective it serves.
 */
export function isComponentNode(fact: Fact): boolean {
  return fact.kind === 'decision' && isComponentSubject(fact.subject)
}

/** Either kind of node the tree draws: an objective or a means. */
export function isTreeNode(fact: Fact): boolean {
  return isObjectiveNode(fact) || isComponentNode(fact)
}

/** The node's acceptance items (D89), or an empty list when it has none. */
export function milestonesOf(fact: Fact): Milestone[] {
  return Array.isArray(fact.milestones) ? fact.milestones : []
}

/** How many of the node's own acceptance items are met (D89). */
export interface MilestoneProgress {
  done: number
  total: number
}

export function milestoneProgress(fact: Fact): MilestoneProgress {
  const milestones = milestonesOf(fact)
  return { done: milestones.filter((milestone) => milestone.done === true).length, total: milestones.length }
}

/** `objective` / `component` / `undefined` for anything else. */
export function nodeKindOf(fact: Fact): 'objective' | 'component' | undefined {
  if (isObjectiveNode(fact)) return 'objective'
  if (isComponentNode(fact)) return 'component'
  return undefined
}

function edgeSubjects(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((entry): entry is string => typeof entry === 'string' && entry.trim() !== '')
    .map((entry) => normalizeKey(entry))
}

/** The nodes this component needs (D88), normalized. */
export function requiresOf(fact: Fact): string[] {
  return edgeSubjects(fact.requires)
}

/** The nodes this component checks (D88), normalized. */
export function verifiesOf(fact: Fact): string[] {
  return edgeSubjects(fact.verifies)
}

/** The objective a component serves, or `undefined` when it serves nothing. */
export function servedObjectiveOf(fact: Fact): string | undefined {
  const serves = servesOf(fact)
  return serves !== undefined && isObjectiveSubject(serves) ? serves : undefined
}

/**
 * The parent path of an objective subject, or `undefined` for the root and for
 * subjects outside the tree. `objective/a` has the parent `objective`, so the
 * root is the only node without one.
 */
export function objectiveParentSubject(subject: string): string | undefined {
  const normalized = normalizeKey(subject)
  if (normalized === OBJECTIVE_SUBJECT) return undefined
  if (!normalized.startsWith(`${OBJECTIVE_SUBJECT}/`)) return undefined
  const index = normalized.lastIndexOf('/')
  if (index < OBJECTIVE_SUBJECT.length) return OBJECTIVE_SUBJECT
  return normalized.slice(0, index)
}

/** The subject path of a node, root first: `['objective', 'objective/a']`. */
export function objectivePath(fact: Fact): string[] {
  const subject = subjectOf(fact)
  const path: string[] = []
  let node: string | undefined = subject
  while (node !== undefined) {
    path.unshift(node)
    node = objectiveParentSubject(node)
  }
  return path
}

/** Whether `subject` is `node` or below it. Case-insensitive, like the keys. */
export function isUnderObjective(subject: string, node: string): boolean {
  const candidate = normalizeKey(subject)
  const parent = normalizeKey(node)
  return candidate === parent || candidate.startsWith(`${parent}/`)
}

/** The objective tree, root first, sorted by subject path (D84). */
export function objectiveNodes(facts: readonly Fact[]): Fact[] {
  return [...facts]
    .filter((fact) => isActiveFact(fact) && isObjectiveNode(fact))
    .sort((a, b) => {
      const aSubject = subjectOf(a)
      const bSubject = subjectOf(b)
      const bySubject = aSubject.localeCompare(bSubject)
      return bySubject !== 0 ? bySubject : a.id.localeCompare(b.id)
    })
}

/** The subjects of objective nodes that were retracted, at any depth. */
export function retractedObjectiveSubjects(facts: readonly Fact[]): Set<string> {
  const retracted = new Set<string>()
  for (const fact of facts) {
    if (isObjectiveNode(fact) && fact.status === 'retracted') retracted.add(subjectOf(fact))
  }
  return retracted
}

/**
 * Whether any ancestor of `node` is retracted. The node itself is excluded:
 * a retracted node is hidden by its own status, not as its own ancestor.
 */
export function hasRetractedAncestor(facts: readonly Fact[], node: Fact | string): boolean {
  const subject = typeof node === 'string' ? normalizeKey(node) : subjectOf(node)
  const retracted = retractedObjectiveSubjects(facts)
  if (retracted.size === 0) return false
  if (isComponentSubject(subject)) {
    // A means node is hidden with the objective it serves (D88): the branch
    // that closed is the objective's, not the component's own path.
    const fact = facts.find((entry) => isTreeNode(entry) && subjectOf(entry) === subject)
    const serves = fact === undefined ? undefined : servedObjectiveOf(fact)
    if (serves === undefined) return false
    return retracted.has(serves) || hasRetractedAncestor(facts, serves)
  }
  let parent = objectiveParentSubject(subject)
  while (parent !== undefined) {
    if (retracted.has(parent)) return true
    parent = objectiveParentSubject(parent)
  }
  return false
}

/** A node a reader may draw: active and not below a retracted branch. */
export function isVisibleObjectiveNode(facts: readonly Fact[], node: Fact): boolean {
  return isActiveFact(node) && !hasRetractedAncestor(facts, node)
}

/** The tree the readers show: active nodes without a retracted ancestor. */
export function visibleObjectiveNodes(facts: readonly Fact[]): Fact[] {
  return objectiveNodes(facts).filter((node) => !hasRetractedAncestor(facts, node))
}

/**
 * The whole tree the readers draw (D88): objectives, plus the means nodes whose
 * served objective is visible. A means whose objective is gone is not drawn —
 * it is history, reachable from the ledger, not from the picture.
 */
export function visibleTreeNodes(facts: readonly Fact[]): Fact[] {
  const objectives = visibleObjectiveNodes(facts)
  const visible = new Set(objectives.map((fact) => subjectOf(fact)))
  const components = [...facts].filter((fact) => {
    if (!isActiveFact(fact) || !isComponentNode(fact)) return false
    const serves = servedObjectiveOf(fact)
    return serves !== undefined && visible.has(serves) && !hasRetractedAncestor(facts, fact)
  })
  return [...objectives, ...components].sort((a, b) => {
    const bySubject = subjectOf(a).localeCompare(subjectOf(b))
    return bySubject !== 0 ? bySubject : a.id.localeCompare(b.id)
  })
}

/**
 * The parent of a node in the drawn tree: objectives follow the subject path,
 * means nodes hang from the objective they serve (D88).
 */
export function nodeParentKey(facts: readonly Fact[], subject: string): string | undefined {
  const key = normalizeKey(subject)
  if (isObjectiveSubject(key)) return objectiveParentSubject(key)
  if (!isComponentSubject(key)) return undefined
  const fact = facts.find(
    (entry) => isActiveFact(entry) && isComponentNode(entry) && subjectOf(entry) === key,
  )
  return fact === undefined ? undefined : servedObjectiveOf(fact)
}

function objectivePathOfSubject(subject: string): string[] {
  const path: string[] = []
  let node: string | undefined = normalizeKey(subject)
  while (node !== undefined) {
    path.unshift(node)
    node = objectiveParentSubject(node)
  }
  return path
}

/** The path a reader sees for a node, root first: `[objective, objective/a, component/x]`. */
export function nodePath(facts: readonly Fact[], ref: string): string[] {
  const key = normalizeKey(ref)
  if (key === '') return []
  if (isComponentSubject(key)) {
    const parent = nodeParentKey(facts, key)
    return parent === undefined ? [key] : [...objectivePathOfSubject(parent), key]
  }
  return objectivePathOfSubject(key)
}

/** Depth in the drawn tree: root 0, a means under a depth-1 objective is 2. */
export function nodeDepth(facts: readonly Fact[], subject: string): number {
  return Math.max(0, nodePath(facts, subject).length - 1)
}

/** Why a node reference cannot be used, or `undefined` when it can (D88). */
export type NodeRefProblem = 'node_not_found' | 'node_retracted' | 'node_retracted_ancestor'

export function nodeRefProblem(
  facts: readonly Fact[],
  ref: string,
): NodeRefProblem | undefined {
  const target = normalizeKey(ref)
  if (target === '') return 'node_not_found'
  const active = facts.find(
    (fact) => isActiveFact(fact) && isTreeNode(fact) && subjectOf(fact) === target,
  )
  if (active !== undefined) {
    return hasRetractedAncestor(facts, active) ? 'node_retracted_ancestor' : undefined
  }
  const known = facts.some((fact) => isTreeNode(fact) && subjectOf(fact) === target)
  return known ? 'node_retracted' : 'node_not_found'
}

/** The objective root, if one is active. */
export function selectObjectiveRoot(facts: readonly Fact[]): Fact | undefined {
  return selectNewest(facts, isObjectiveRoot)
}

/**
 * Why a `serves` reference cannot be used for a new task, or `undefined` when
 * it can. The target must be an active node and no ancestor may be retracted
 * (D84 §3.5): a retracted branch stays readable as history, but no new work is
 * filed under it.
 */
export type ObjectiveRefProblem =
  | 'objective_not_found'
  | 'objective_retracted'
  | 'objective_retracted_ancestor'

export function objectiveRefProblem(
  facts: readonly Fact[],
  serves: string,
): ObjectiveRefProblem | undefined {
  const target = normalizeKey(serves)
  if (target === '') return 'objective_not_found'
  const active = facts.find(
    (fact) => isActiveFact(fact) && isObjectiveNode(fact) && subjectOf(fact) === target,
  )
  if (active !== undefined) {
    return hasRetractedAncestor(facts, active) ? 'objective_retracted_ancestor' : undefined
  }
  const known = facts.some((fact) => isObjectiveNode(fact) && subjectOf(fact) === target)
  return known ? 'objective_retracted' : 'objective_not_found'
}

/**
 * Why a new objective node cannot be created at `subject`, or `undefined`.
 *
 * The root has no parent. Every other node needs its immediate parent to be
 * active: `objective/a/b` cannot be written before `objective/a`, because the
 * path would otherwise mean two different trees depending on when `a` appears.
 */
export type ObjectiveParentProblem = 'objective_parent_missing' | 'objective_retracted_ancestor'

export function objectiveParentProblem(
  facts: readonly Fact[],
  subject: string,
): ObjectiveParentProblem | undefined {
  const normalized = normalizeKey(subject)
  if (normalized === OBJECTIVE_SUBJECT) return undefined
  const parent = objectiveParentSubject(normalized)
  if (parent === undefined) return 'objective_parent_missing'
  const active = facts.find(
    (fact) => isActiveFact(fact) && isObjectiveNode(fact) && subjectOf(fact) === parent,
  )
  if (active === undefined) {
    const known = facts.find((fact) => isObjectiveNode(fact) && subjectOf(fact) === parent)
    // A parent that exists but is retracted (or superseded) is not a missing
    // path; it is a closed branch. The distinction is what the caller reports.
    return known === undefined ? 'objective_parent_missing' : 'objective_retracted_ancestor'
  }
  return hasRetractedAncestor(facts, active) ? 'objective_retracted_ancestor' : undefined
}

// ---------------------------------------------------------------------------
// Tasks (D84: a task set, not two reserved blobs)
// ---------------------------------------------------------------------------

/** The current position: the active task state with subject `current task`. */
export function isCurrentTask(fact: Fact): boolean {
  return fact.kind === 'task_state' && subjectOf(fact) === CURRENT_TASK_SUBJECT
}

/** Every other active task state: `task/<key>` after the migration. */
export function isRemaining(fact: Fact): boolean {
  return fact.kind === 'task_state' && !isCurrentTask(fact)
}

/** The objective node a task serves, normalized, or `undefined` when unlinked. */
export function servesOf(fact: Fact): string | undefined {
  if (typeof fact.serves !== 'string') return undefined
  const serves = normalizeKey(fact.serves)
  return serves === '' ? undefined : serves
}

/**
 * Active tasks that serve `node`, directly or through a means node (D88). A
 * task serving `component/dashboard` counts for that component and for every
 * objective above it, so an objective's weight is the work it carries.
 */
export function tasksServing(facts: readonly Fact[], node: string): Fact[] {
  const key = normalizeKey(node)
  return [...facts].filter((fact) => {
    if (!isActiveFact(fact) || fact.kind !== 'task_state') return false
    const serves = servesOf(fact)
    if (serves === undefined) return false
    return nodePath(facts, serves).includes(key)
  })
}

function newestFirst(a: Fact, b: Fact): number {
  const aAt = a.updatedAt || a.createdAt
  const bAt = b.updatedAt || b.createdAt
  if (aAt !== bAt) return aAt < bAt ? 1 : -1
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1
  return a.id.localeCompare(b.id)
}

function selectNewest(facts: readonly Fact[], predicate: (fact: Fact) => boolean): Fact | undefined {
  return [...facts].filter((fact) => isActiveFact(fact) && predicate(fact)).sort(newestFirst)[0]
}

/**
 * The current task. Exactly one is expected; if a corrupt ledger holds several,
 * the newest wins so every reader picks the same one (D84).
 */
export function selectCurrentTask(facts: readonly Fact[]): Fact | undefined {
  return selectNewest(facts, isCurrentTask)
}

/** The other active tasks, newest first. */
export function selectRemainingTasks(facts: readonly Fact[]): Fact[] {
  return [...facts].filter((fact) => isActiveFact(fact) && isRemaining(fact)).sort(newestFirst)
}

/**
 * The newest other task. Kept for readers that only need one line; new readers
 * should use `selectRemainingTasks` so no task disappears from the picture.
 */
export function selectRemaining(facts: readonly Fact[]): Fact | undefined {
  return selectRemainingTasks(facts)[0]
}

/**
 * The path of the current task's `serves`, root first. A task that serves a
 * means node yields `[objective, objective/a, component/x]` (D88).
 */
export function currentNodePath(facts: readonly Fact[]): string[] {
  const current = selectCurrentTask(facts)
  const serves = current === undefined ? undefined : servesOf(current)
  if (serves === undefined) return []
  return nodePath(facts, serves)
}

/**
 * The objective path of the current task, root first. Empty when there is no
 * current task or it has no `serves` (an unlinked legacy task).
 */
export function currentObjectivePath(facts: readonly Fact[]): string[] {
  return currentNodePath(facts)
}
