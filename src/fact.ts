import { parseEvidence, type Confidence, type Evidence, type FactSource, type Provenance } from './provenance.js'

/**
 * The world-model entity.
 *
 * Ported from `world_model/src/dev.rs` (`DevWorldFact`), with the vocabulary
 * trimmed to what a DSH plugin can actually keep: there is no approval channel,
 * so `session_only` persistence and the approval sources are gone. A fact is
 * either durable (it passed the write policy) or it was not written at all.
 */
export type FactKind =
  /** Something that must not be done, or a bound on the work. */
  | 'constraint'
  /** A choice already made. `value` carries the reason too. */
  | 'decision'
  /** An unresolved danger or doubt. */
  | 'risk'
  /** Where the work stands and what comes next. */
  | 'task_state'
  /** Something verified about the repository. */
  | 'repo_fact'
  /** How the human wants things done. */
  | 'user_preference'

export const FACT_KINDS = [
  'constraint',
  'decision',
  'risk',
  'task_state',
  'repo_fact',
  'user_preference',
] as const

/** Recall order: narrow the working set first, decorate it last. */
export const RECALL_ORDER: readonly FactKind[] = [
  'constraint',
  'decision',
  'task_state',
  'risk',
  'repo_fact',
  'user_preference',
]

export const FACT_KIND_RANK: Record<FactKind, number> = {
  constraint: 0,
  decision: 1,
  task_state: 2,
  risk: 3,
  repo_fact: 4,
  user_preference: 5,
}

/** Headings used by the recall prompt and `/memory`. */
export const FACT_KIND_LABEL: Record<FactKind, string> = {
  constraint: 'Constraints',
  decision: 'Decisions',
  task_state: 'Task state',
  risk: 'Open risks',
  repo_fact: 'Facts',
  user_preference: 'Preferences',
}

export const FACT_KIND_HINT: Record<FactKind, string> = {
  constraint: 'something that must not be done, or a bound on the work',
  decision: 'a choice already made; put the reason in the value',
  risk: 'an unresolved danger or doubt',
  task_state: 'where the work stands and what comes next',
  repo_fact: 'something verified about the repository',
  user_preference: 'how the human wants things done',
}

/**
 * One acceptance item of an objective or means node (D89).
 *
 * A node's `value` says what it is for; the milestones say what "done" means for
 * it. `done` is a recorded judgment, not a measured score, and a done item can
 * carry the evidence that settled it — the same evidence rule the rest of the
 * ledger uses (D44).
 */
export interface Milestone {
  /** What is accepted, one line. */
  text: string
  /** Whether it is met. */
  done: boolean
  /** When it was met (ISO 8601), when recorded. */
  at?: string
  /** What shows it is met: a file, a command, a url, or a note. */
  evidence?: Evidence[]
}

/**
 * Parse and normalize milestones from a tool argument or a stored fact.
 *
 * Returns the parsed list, or a message describing the first invalid entry. An
 * omitted value is an empty list; an explicit empty list clears the milestones.
 */
export function parseMilestones(
  value: unknown,
): { ok: true; milestones: Milestone[] } | { ok: false; message: string } {
  if (value === undefined || value === null) return { ok: true, milestones: [] }
  if (!Array.isArray(value)) return { ok: false, message: 'milestones must be an array' }
  const milestones: Milestone[] = []
  for (const [index, raw] of value.entries()) {
    if (typeof raw !== 'object' || raw === null) {
      return { ok: false, message: `milestones[${index}] must be an object` }
    }
    const entry = raw as { text?: unknown; done?: unknown; at?: unknown; evidence?: unknown }
    if (typeof entry.text !== 'string' || entry.text.trim() === '') {
      return { ok: false, message: `milestones[${index}].text must be a non-empty string` }
    }
    if (typeof entry.done !== 'boolean') {
      return { ok: false, message: `milestones[${index}].done must be a boolean` }
    }
    const item: Milestone = { text: entry.text.trim().replace(/\s+/g, ' '), done: entry.done }
    if (entry.at !== undefined && entry.at !== null) {
      if (typeof entry.at !== 'string' || !Number.isFinite(Date.parse(entry.at))) {
        return { ok: false, message: `milestones[${index}].at must be an ISO date` }
      }
      item.at = entry.at
    }
    if (entry.evidence !== undefined && entry.evidence !== null) {
      const evidence = parseEvidence(entry.evidence)
      if (!evidence.ok) return { ok: false, message: `milestones[${index}].${evidence.message}` }
      if (evidence.evidence.length > 0) item.evidence = evidence.evidence
    }
    milestones.push(item)
  }
  return { ok: true, milestones }
}

export type FactStatus = 'active' | 'superseded' | 'retracted'

export const FACT_STATUSES = ['active', 'superseded', 'retracted'] as const

export interface Fact {
  id: string
  kind: FactKind
  /** Grouping key, e.g. `repo`, `task.phase3`. Defaults to `repo`. */
  scope: string
  /** Short key identifying what the fact is about. */
  subject: string
  /** Defaults to the kind; part of the identity key. */
  predicate: string
  /** The claim, one sentence. */
  value: string
  status: FactStatus
  confidence: Confidence
  source: FactSource
  evidence: Evidence[]
  /**
   * Implementation files or directories this objective node covers (D84).
   * Globs are allowed. Only meaningful on an objective node; the reader must
   * tolerate a path that no longer exists (it is an observation, not a claim).
   */
  paths?: string[]
  /** Design/decision documents that explain this objective node (D84). */
  docs?: string[]
  /**
   * The node's acceptance items (D89): what "done" means for it, each with a
   * done flag and the evidence that met it. The dashboard shows the completed
   * share as an observation; it is a record, not a drift score.
   */
  milestones?: Milestone[]
  /**
   * The node a task serves, or the objective a component serves, e.g.
   * `component/memory` (D84 / D88). A string reference, not a relation entity:
   * the tree is still a naming convention over decisions, and no graph store is
   * introduced.
   */
  serves?: string
  /**
   * The nodes this component needs (D88): `component/memory`. A string
   * reference; a reader draws it as an edge and may show the reverse
   * ("what breaks if this is removed").
   */
  requires?: string[]
  /** The nodes this component checks (D88), e.g. verification → dashboard. */
  verifies?: string[]
  /** The fact this one replaced, when it replaced one. */
  supersedes?: string
  /** Set on a fact that a later write replaced. */
  supersededBy?: string
  retraction?: { reason: string; at: string }
  provenance: Provenance
  createdAt: string
  updatedAt: string
}

/** A fact plus the age facts a reader needs to judge freshness. */
export interface FactView extends Fact {
  ageDays: number
}

export const DAY_MS = 86_400_000

export function ageDays(fact: Fact, now: Date): number {
  const created = Date.parse(fact.createdAt)
  if (!Number.isFinite(created)) return 0
  return Math.max(0, Math.floor((now.getTime() - created) / DAY_MS))
}

export function viewOf(fact: Fact, now: Date): FactView {
  return { ...fact, ageDays: ageDays(fact, now) }
}

export function isActiveFact(fact: Fact): boolean {
  return fact.status === 'active'
}

export function isFactKind(value: unknown): value is FactKind {
  return typeof value === 'string' && (FACT_KINDS as readonly string[]).includes(value)
}

/**
 * Identity of a fact: two writes with the same key are the same claim about the
 * world, so the later one replaces the earlier one instead of accumulating.
 */
export function factKey(fact: Pick<Fact, 'scope' | 'subject' | 'predicate'>): string {
  return `${fact.scope}\u0000${normalizeKey(fact.subject)}\u0000${normalizeKey(fact.predicate)}`
}

export function normalizeKey(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase()
}

/**
 * Scope matching, ported from `dev.rs`:
 *   - `**` matches everything
 *   - `prefix.*` matches `prefix` and anything under it
 *   - otherwise the scopes must be equal
 */
export function scopeMatches(allowed: string, actual: string): boolean {
  if (allowed === actual || allowed === '**') return true
  const prefix = allowed.endsWith('.*') ? allowed.slice(0, -2) : undefined
  if (prefix === undefined) return false
  return actual === prefix || actual.startsWith(`${prefix}.`)
}

export function scopeAllowed(scopes: readonly string[], actual: string): boolean {
  return scopes.length === 0 || scopes.some((allowed) => scopeMatches(allowed, actual))
}

/** Deterministic canonical order, used for snapshots and listings. */
export function compareFacts(a: Fact, b: Fact): number {
  const byScope = a.scope.localeCompare(b.scope)
  if (byScope !== 0) return byScope
  const bySubject = a.subject.localeCompare(b.subject)
  if (bySubject !== 0) return bySubject
  const byPredicate = a.predicate.localeCompare(b.predicate)
  if (byPredicate !== 0) return byPredicate
  const byValue = a.value.localeCompare(b.value)
  if (byValue !== 0) return byValue
  return a.id.localeCompare(b.id)
}

/** Recall order: narrow first, then oldest first inside a kind. */
export function compareRecall(a: Fact, b: Fact): number {
  const byKind = FACT_KIND_RANK[a.kind] - FACT_KIND_RANK[b.kind]
  if (byKind !== 0) return byKind
  return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0
}

/** Facts grouped by kind, each bucket in canonical order. */
export type FactSnapshot = Record<FactKind, Fact[]>

export function snapshotOf(facts: readonly Fact[]): FactSnapshot {
  const snapshot = Object.fromEntries(FACT_KINDS.map((kind) => [kind, [] as Fact[]])) as FactSnapshot
  for (const fact of facts) snapshot[fact.kind].push(fact)
  for (const kind of FACT_KINDS) snapshot[kind].sort(compareFacts)
  return snapshot
}

/** Every fact in the snapshot, in recall order. */
export function snapshotFacts(snapshot: FactSnapshot): Fact[] {
  return RECALL_ORDER.flatMap((kind) => snapshot[kind])
}

/**
 * Search terms: words of at least two characters, lowercased.
 *
 * The original required three characters; two is the floor for languages whose
 * words are short (and for CJK, where a two-character word is already a word).
 * Matching is a substring test over the kind, scope, subject, predicate, value
 * and id, so an unsegmented Japanese query still matches when its characters
 * appear in the fact.
 */
export function searchTerms(query: string): string[] {
  const terms = query
    .split(/[^\p{L}\p{N}]+/u)
    .map((term) => term.trim().toLowerCase())
    .filter((term) => term.length >= 2)
  if (terms.length > 0) return terms
  // A single short word (or a single CJK character) is still a term.
  const whole = query.trim().toLowerCase()
  return /[\p{L}\p{N}]/u.test(whole) ? [whole] : []
}

export function searchableText(fact: Fact): string {
  return `${fact.kind} ${fact.scope} ${fact.subject} ${fact.predicate} ${fact.value} ${fact.id}`.toLowerCase()
}

export function factMatchesTerms(fact: Fact, terms: readonly string[]): boolean {
  if (terms.length === 0) return true
  const text = searchableText(fact)
  return terms.some((term) => text.includes(term))
}
