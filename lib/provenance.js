/**
 * Where a claim came from and how far it can be trusted.
 *
 * The vocabulary is ported from `world_model/src/dev.rs` (`DevWorldSource` /
 * `DevWorldConfidence`). It is the vocabulary only: DSH has no approval
 * channel, so the approval-flavoured sources are collapsed into the human ones.
 */
/** Ordered weakest to strongest. */
export const CONFIDENCES = ['inferred', 'reported', 'observed', 'verified'];
export const CONFIDENCE_RANK = {
    inferred: 0,
    reported: 1,
    observed: 2,
    verified: 3,
};
export const FACT_SOURCES = [
    'user_input',
    'human_instruction',
    'human_approval',
    'tool_output',
    'verified_command',
    'executor_summary',
    'agent_inference',
    'retrieved_memory',
];
/** Sources that speak for the human rather than for the model. */
export const HUMAN_SOURCES = [
    'user_input',
    'human_instruction',
    'human_approval',
];
export function isHumanSource(source) {
    return HUMAN_SOURCES.includes(source);
}
export function isFactSource(value) {
    return typeof value === 'string' && FACT_SOURCES.includes(value);
}
export function isConfidence(value) {
    return typeof value === 'string' && CONFIDENCES.includes(value);
}
/**
 * Confidence follows from the source. Keeping it derived means a caller cannot
 * claim `verified` about something it only inferred.
 */
export function confidenceOf(source) {
    switch (source) {
        case 'verified_command':
            return 'verified';
        case 'tool_output':
        case 'executor_summary':
            return 'observed';
        case 'user_input':
        case 'human_instruction':
        case 'human_approval':
        case 'retrieved_memory':
            return 'reported';
        case 'agent_inference':
            return 'inferred';
    }
}
export const EVIDENCE_KINDS = ['file', 'command', 'url', 'note'];
/** Returns the parsed list, or a message describing the first invalid entry. */
export function parseEvidence(value) {
    if (value === undefined || value === null)
        return { ok: true, evidence: [] };
    if (!Array.isArray(value))
        return { ok: false, message: 'evidence must be an array' };
    const evidence = [];
    for (const [index, raw] of value.entries()) {
        if (typeof raw !== 'object' || raw === null) {
            return { ok: false, message: `evidence[${index}] must be an object` };
        }
        const entry = raw;
        if (typeof entry.kind !== 'string' || !EVIDENCE_KINDS.includes(entry.kind)) {
            return { ok: false, message: `evidence[${index}].kind must be one of ${EVIDENCE_KINDS.join(', ')}` };
        }
        if (typeof entry.ref !== 'string' || entry.ref.trim() === '') {
            return { ok: false, message: `evidence[${index}].ref must be a non-empty string` };
        }
        const item = { kind: entry.kind, ref: entry.ref };
        if (typeof entry.excerpt === 'string' && entry.excerpt !== '')
            item.excerpt = entry.excerpt;
        evidence.push(item);
    }
    return { ok: true, evidence };
}
