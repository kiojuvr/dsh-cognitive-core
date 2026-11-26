import { type Confidence, type Evidence, type FactSource, type Provenance } from './provenance.js';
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
'constraint'
/** A choice already made. `value` carries the reason too. */
 | 'decision'
/** An unresolved danger or doubt. */
 | 'risk'
/** Where the work stands and what comes next. */
 | 'task_state'
/** Something verified about the repository. */
 | 'repo_fact'
/** How the human wants things done. */
 | 'user_preference';
export declare const FACT_KINDS: readonly ["constraint", "decision", "risk", "task_state", "repo_fact", "user_preference"];
/** Recall order: narrow the working set first, decorate it last. */
export declare const RECALL_ORDER: readonly FactKind[];
export declare const FACT_KIND_RANK: Record<FactKind, number>;
/** Headings used by the recall prompt and `/memory`. */
export declare const FACT_KIND_LABEL: Record<FactKind, string>;
export declare const FACT_KIND_HINT: Record<FactKind, string>;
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
    text: string;
    /** Whether it is met. */
    done: boolean;
    /** When it was met (ISO 8601), when recorded. */
    at?: string;
    /** What shows it is met: a file, a command, a url, or a note. */
    evidence?: Evidence[];
}
/**
 * Parse and normalize milestones from a tool argument or a stored fact.
 *
 * Returns the parsed list, or a message describing the first invalid entry. An
 * omitted value is an empty list; an explicit empty list clears the milestones.
 */
export declare function parseMilestones(value: unknown): {
    ok: true;
    milestones: Milestone[];
} | {
    ok: false;
    message: string;
};
export type FactStatus = 'active' | 'superseded' | 'retracted';
export declare const FACT_STATUSES: readonly ["active", "superseded", "retracted"];
export interface Fact {
    id: string;
    kind: FactKind;
    /** Grouping key, e.g. `repo`, `task.phase3`. Defaults to `repo`. */
    scope: string;
    /** Short key identifying what the fact is about. */
    subject: string;
    /** Defaults to the kind; part of the identity key. */
    predicate: string;
    /** The claim, one sentence. */
    value: string;
    status: FactStatus;
    confidence: Confidence;
    source: FactSource;
    evidence: Evidence[];
    /**
     * Implementation files or directories this objective node covers (D84).
     * Globs are allowed. Only meaningful on an objective node; the reader must
     * tolerate a path that no longer exists (it is an observation, not a claim).
     */
    paths?: string[];
    /** Design/decision documents that explain this objective node (D84). */
    docs?: string[];
    /**
     * The node's acceptance items (D89): what "done" means for it, each with a
     * done flag and the evidence that met it. The dashboard shows the completed
     * share as an observation; it is a record, not a drift score.
     */
    milestones?: Milestone[];
    /**
     * The node a task serves, or the objective a component serves, e.g.
     * `component/memory` (D84 / D88). A string reference, not a relation entity:
     * the tree is still a naming convention over decisions, and no graph store is
     * introduced.
     */
    serves?: string;
    /**
     * The nodes this component needs (D88): `component/memory`. A string
     * reference; a reader draws it as an edge and may show the reverse
     * ("what breaks if this is removed").
     */
    requires?: string[];
    /** The nodes this component checks (D88), e.g. verification → dashboard. */
    verifies?: string[];
    /** The fact this one replaced, when it replaced one. */
    supersedes?: string;
    /** Set on a fact that a later write replaced. */
    supersededBy?: string;
    retraction?: {
        reason: string;
        at: string;
    };
    provenance: Provenance;
    createdAt: string;
    updatedAt: string;
}
/** A fact plus the age facts a reader needs to judge freshness. */
export interface FactView extends Fact {
    ageDays: number;
}
export declare const DAY_MS = 86400000;
export declare function ageDays(fact: Fact, now: Date): number;
export declare function viewOf(fact: Fact, now: Date): FactView;
export declare function isActiveFact(fact: Fact): boolean;
export declare function isFactKind(value: unknown): value is FactKind;
/**
 * Identity of a fact: two writes with the same key are the same claim about the
 * world, so the later one replaces the earlier one instead of accumulating.
 */
export declare function factKey(fact: Pick<Fact, 'scope' | 'subject' | 'predicate'>): string;
export declare function normalizeKey(value: string): string;
/**
 * Scope matching, ported from `dev.rs`:
 *   - `**` matches everything
 *   - `prefix.*` matches `prefix` and anything under it
 *   - otherwise the scopes must be equal
 */
export declare function scopeMatches(allowed: string, actual: string): boolean;
export declare function scopeAllowed(scopes: readonly string[], actual: string): boolean;
/** Deterministic canonical order, used for snapshots and listings. */
export declare function compareFacts(a: Fact, b: Fact): number;
/** Recall order: narrow first, then oldest first inside a kind. */
export declare function compareRecall(a: Fact, b: Fact): number;
/** Facts grouped by kind, each bucket in canonical order. */
export type FactSnapshot = Record<FactKind, Fact[]>;
export declare function snapshotOf(facts: readonly Fact[]): FactSnapshot;
/** Every fact in the snapshot, in recall order. */
export declare function snapshotFacts(snapshot: FactSnapshot): Fact[];
/**
 * Search terms: words of at least two characters, lowercased.
 *
 * The original required three characters; two is the floor for languages whose
 * words are short (and for CJK, where a two-character word is already a word).
 * Matching is a substring test over the kind, scope, subject, predicate, value
 * and id, so an unsegmented Japanese query still matches when its characters
 * appear in the fact.
 */
export declare function searchTerms(query: string): string[];
export declare function searchableText(fact: Fact): string;
export declare function factMatchesTerms(fact: Fact, terms: readonly string[]): boolean;
