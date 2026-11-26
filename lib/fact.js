import { parseEvidence } from './provenance.js';
export const FACT_KINDS = [
    'constraint',
    'decision',
    'risk',
    'task_state',
    'repo_fact',
    'user_preference',
];
/** Recall order: narrow the working set first, decorate it last. */
export const RECALL_ORDER = [
    'constraint',
    'decision',
    'task_state',
    'risk',
    'repo_fact',
    'user_preference',
];
export const FACT_KIND_RANK = {
    constraint: 0,
    decision: 1,
    task_state: 2,
    risk: 3,
    repo_fact: 4,
    user_preference: 5,
};
/** Headings used by the recall prompt and `/memory`. */
export const FACT_KIND_LABEL = {
    constraint: 'Constraints',
    decision: 'Decisions',
    task_state: 'Task state',
    risk: 'Open risks',
    repo_fact: 'Facts',
    user_preference: 'Preferences',
};
export const FACT_KIND_HINT = {
    constraint: 'something that must not be done, or a bound on the work',
    decision: 'a choice already made; put the reason in the value',
    risk: 'an unresolved danger or doubt',
    task_state: 'where the work stands and what comes next',
    repo_fact: 'something verified about the repository',
    user_preference: 'how the human wants things done',
};
/**
 * Parse and normalize milestones from a tool argument or a stored fact.
 *
 * Returns the parsed list, or a message describing the first invalid entry. An
 * omitted value is an empty list; an explicit empty list clears the milestones.
 */
export function parseMilestones(value) {
    if (value === undefined || value === null)
        return { ok: true, milestones: [] };
    if (!Array.isArray(value))
        return { ok: false, message: 'milestones must be an array' };
    const milestones = [];
    for (const [index, raw] of value.entries()) {
        if (typeof raw !== 'object' || raw === null) {
            return { ok: false, message: `milestones[${index}] must be an object` };
        }
        const entry = raw;
        if (typeof entry.text !== 'string' || entry.text.trim() === '') {
            return { ok: false, message: `milestones[${index}].text must be a non-empty string` };
        }
        if (typeof entry.done !== 'boolean') {
            return { ok: false, message: `milestones[${index}].done must be a boolean` };
        }
        const item = { text: entry.text.trim().replace(/\s+/g, ' '), done: entry.done };
        if (entry.at !== undefined && entry.at !== null) {
            if (typeof entry.at !== 'string' || !Number.isFinite(Date.parse(entry.at))) {
                return { ok: false, message: `milestones[${index}].at must be an ISO date` };
            }
            item.at = entry.at;
        }
        if (entry.evidence !== undefined && entry.evidence !== null) {
            const evidence = parseEvidence(entry.evidence);
            if (!evidence.ok)
                return { ok: false, message: `milestones[${index}].${evidence.message}` };
            if (evidence.evidence.length > 0)
                item.evidence = evidence.evidence;
        }
        milestones.push(item);
    }
    return { ok: true, milestones };
}
export const FACT_STATUSES = ['active', 'superseded', 'retracted'];
export const DAY_MS = 86_400_000;
export function ageDays(fact, now) {
    const created = Date.parse(fact.createdAt);
    if (!Number.isFinite(created))
        return 0;
    return Math.max(0, Math.floor((now.getTime() - created) / DAY_MS));
}
export function viewOf(fact, now) {
    return { ...fact, ageDays: ageDays(fact, now) };
}
export function isActiveFact(fact) {
    return fact.status === 'active';
}
export function isFactKind(value) {
    return typeof value === 'string' && FACT_KINDS.includes(value);
}
/**
 * Identity of a fact: two writes with the same key are the same claim about the
 * world, so the later one replaces the earlier one instead of accumulating.
 */
export function factKey(fact) {
    return `${fact.scope}\u0000${normalizeKey(fact.subject)}\u0000${normalizeKey(fact.predicate)}`;
}
export function normalizeKey(value) {
    return value.trim().replace(/\s+/g, ' ').toLowerCase();
}
/**
 * Scope matching, ported from `dev.rs`:
 *   - `**` matches everything
 *   - `prefix.*` matches `prefix` and anything under it
 *   - otherwise the scopes must be equal
 */
export function scopeMatches(allowed, actual) {
    if (allowed === actual || allowed === '**')
        return true;
    const prefix = allowed.endsWith('.*') ? allowed.slice(0, -2) : undefined;
    if (prefix === undefined)
        return false;
    return actual === prefix || actual.startsWith(`${prefix}.`);
}
export function scopeAllowed(scopes, actual) {
    return scopes.length === 0 || scopes.some((allowed) => scopeMatches(allowed, actual));
}
/** Deterministic canonical order, used for snapshots and listings. */
export function compareFacts(a, b) {
    const byScope = a.scope.localeCompare(b.scope);
    if (byScope !== 0)
        return byScope;
    const bySubject = a.subject.localeCompare(b.subject);
    if (bySubject !== 0)
        return bySubject;
    const byPredicate = a.predicate.localeCompare(b.predicate);
    if (byPredicate !== 0)
        return byPredicate;
    const byValue = a.value.localeCompare(b.value);
    if (byValue !== 0)
        return byValue;
    return a.id.localeCompare(b.id);
}
/** Recall order: narrow first, then oldest first inside a kind. */
export function compareRecall(a, b) {
    const byKind = FACT_KIND_RANK[a.kind] - FACT_KIND_RANK[b.kind];
    if (byKind !== 0)
        return byKind;
    return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;
}
export function snapshotOf(facts) {
    const snapshot = Object.fromEntries(FACT_KINDS.map((kind) => [kind, []]));
    for (const fact of facts)
        snapshot[fact.kind].push(fact);
    for (const kind of FACT_KINDS)
        snapshot[kind].sort(compareFacts);
    return snapshot;
}
/** Every fact in the snapshot, in recall order. */
export function snapshotFacts(snapshot) {
    return RECALL_ORDER.flatMap((kind) => snapshot[kind]);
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
export function searchTerms(query) {
    const terms = query
        .split(/[^\p{L}\p{N}]+/u)
        .map((term) => term.trim().toLowerCase())
        .filter((term) => term.length >= 2);
    if (terms.length > 0)
        return terms;
    // A single short word (or a single CJK character) is still a term.
    const whole = query.trim().toLowerCase();
    return /[\p{L}\p{N}]/u.test(whole) ? [whole] : [];
}
export function searchableText(fact) {
    return `${fact.kind} ${fact.scope} ${fact.subject} ${fact.predicate} ${fact.value} ${fact.id}`.toLowerCase();
}
export function factMatchesTerms(fact, terms) {
    if (terms.length === 0)
        return true;
    const text = searchableText(fact);
    return terms.some((term) => text.includes(term));
}
