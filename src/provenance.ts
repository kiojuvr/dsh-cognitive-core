/**
 * Where a claim came from and how far it can be trusted.
 *
 * The vocabulary is ported from `world_model/src/dev.rs` (`DevWorldSource` /
 * `DevWorldConfidence`). It is the vocabulary only: DSH has no approval
 * channel, so the approval-flavoured sources are collapsed into the human ones.
 */

export type Confidence = 'inferred' | 'reported' | 'observed' | 'verified'

/** Ordered weakest to strongest. */
export const CONFIDENCES = ['inferred', 'reported', 'observed', 'verified'] as const

export const CONFIDENCE_RANK: Record<Confidence, number> = {
  inferred: 0,
  reported: 1,
  observed: 2,
  verified: 3,
}

export type FactSource =
  /** The human said it in the conversation. */
  | 'user_input'
  /** The human instructed it explicitly. */
  | 'human_instruction'
  /** The human confirmed a proposed action. */
  | 'human_approval'
  /** The model read a file, a URL, or a tool result. */
  | 'tool_output'
  /** A command was run and its output observed. */
  | 'verified_command'
  /** A subagent or workflow reported it. */
  | 'executor_summary'
  /** The model reasoned it out. Never durable. */
  | 'agent_inference'
  /** It came out of this memory layer in an earlier session. */
  | 'retrieved_memory'

export const FACT_SOURCES = [
  'user_input',
  'human_instruction',
  'human_approval',
  'tool_output',
  'verified_command',
  'executor_summary',
  'agent_inference',
  'retrieved_memory',
] as const

/** Sources that speak for the human rather than for the model. */
export const HUMAN_SOURCES: readonly FactSource[] = [
  'user_input',
  'human_instruction',
  'human_approval',
]

export function isHumanSource(source: FactSource): boolean {
  return HUMAN_SOURCES.includes(source)
}

export function isFactSource(value: unknown): value is FactSource {
  return typeof value === 'string' && (FACT_SOURCES as readonly string[]).includes(value)
}

export function isConfidence(value: unknown): value is Confidence {
  return typeof value === 'string' && (CONFIDENCES as readonly string[]).includes(value)
}

/**
 * Confidence follows from the source. Keeping it derived means a caller cannot
 * claim `verified` about something it only inferred.
 */
export function confidenceOf(source: FactSource): Confidence {
  switch (source) {
    case 'verified_command':
      return 'verified'
    case 'tool_output':
    case 'executor_summary':
      return 'observed'
    case 'user_input':
    case 'human_instruction':
    case 'human_approval':
    case 'retrieved_memory':
      return 'reported'
    case 'agent_inference':
      return 'inferred'
  }
}

/** One piece of support for a claim. */
export interface Evidence {
  kind: 'file' | 'command' | 'url' | 'note'
  /** Path, command line, URL, or free text. */
  ref: string
  excerpt?: string
}

export const EVIDENCE_KINDS = ['file', 'command', 'url', 'note'] as const

export interface Provenance {
  createdBy: 'model' | 'human'
  /** 0..1, optional; the coarse `Confidence` is what the policy uses. */
  confidence?: number
}

/** Returns the parsed list, or a message describing the first invalid entry. */
export function parseEvidence(value: unknown): { ok: true; evidence: Evidence[] } | { ok: false; message: string } {
  if (value === undefined || value === null) return { ok: true, evidence: [] }
  if (!Array.isArray(value)) return { ok: false, message: 'evidence must be an array' }
  const evidence: Evidence[] = []
  for (const [index, raw] of value.entries()) {
    if (typeof raw !== 'object' || raw === null) {
      return { ok: false, message: `evidence[${index}] must be an object` }
    }
    const entry = raw as { kind?: unknown; ref?: unknown; excerpt?: unknown }
    if (typeof entry.kind !== 'string' || !(EVIDENCE_KINDS as readonly string[]).includes(entry.kind)) {
      return { ok: false, message: `evidence[${index}].kind must be one of ${EVIDENCE_KINDS.join(', ')}` }
    }
    if (typeof entry.ref !== 'string' || entry.ref.trim() === '') {
      return { ok: false, message: `evidence[${index}].ref must be a non-empty string` }
    }
    const item: Evidence = { kind: entry.kind as Evidence['kind'], ref: entry.ref }
    if (typeof entry.excerpt === 'string' && entry.excerpt !== '') item.excerpt = entry.excerpt
    evidence.push(item)
  }
  return { ok: true, evidence }
}
