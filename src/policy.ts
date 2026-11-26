import type { Confidence, Evidence, FactSource } from './provenance.js'
import { CONFIDENCE_RANK, confidenceOf } from './provenance.js'
import { scopeAllowed } from './fact.js'

/**
 * The write policy: what may become durable memory.
 *
 * The one rule that matters is that a guess must not become durable. Everything
 * else is a refinement of it. Ported from `world_model/src/dev.rs`
 * (`validate_dev_world_mutation` + `durable_source_allowed_for_kind`), minus the
 * approval machinery DSH already owns.
 */

/** Which sources may write a kind durably, and at what confidence. */
export interface TrustRule {
  sources: readonly FactSource[]
  /** When set, the derived confidence must reach this level. */
  minConfidence?: Confidence
}

export type TrustMatrix<K extends string> = Readonly<Record<K, TrustRule>>

export interface WritePolicyConfig {
  /** Kinds that may be written at all. Empty means every kind. */
  writeKinds: readonly string[]
  /** Scopes that may be written. Empty means every scope. */
  writeScopes: readonly string[]
}

export type PolicyCode =
  | 'kind_not_allowed'
  | 'scope_not_allowed'
  | 'evidence_required'
  | 'source_not_supported'
  | 'source_not_trusted'
  | 'confidence_too_low'

export interface PolicyDiagnostic {
  code: PolicyCode
  message: string
}

export interface PolicyDecision {
  accepted: boolean
  diagnostics: PolicyDiagnostic[]
}

export interface WriteCandidate {
  kind: string
  scope: string
  source: FactSource
  evidence: readonly Evidence[]
}

/**
 * Pick the source from the evidence when the caller did not name one.
 *
 * This is what makes "attach evidence and it becomes durable" true without
 * asking the model to grade its own confidence: a command in the evidence means
 * the command was run, a file or URL means it was read, a note is the human's
 * own words, and no evidence at all means the claim is the model's own
 * reasoning.
 */
export function deriveSource(evidence: readonly Evidence[]): FactSource {
  if (evidence.some((item) => item.kind === 'command')) return 'verified_command'
  if (evidence.some((item) => item.kind === 'file' || item.kind === 'url')) return 'tool_output'
  if (evidence.some((item) => item.kind === 'note')) return 'user_input'
  return 'agent_inference'
}

/**
 * Which evidence kinds can support a source at all.
 *
 * A source is a claim about *where* a statement came from, so the evidence has
 * to be able to prove it: a file cannot prove the human said something, and a
 * quote cannot prove a command ran. Without this, a caller could attach any
 * evidence and then declare `user_input`, which is exactly how a model-written
 * decision would pass as the human's (D30 / D31).
 */
const SOURCE_EVIDENCE: Partial<Record<FactSource, readonly Evidence['kind'][]>> = {
  user_input: ['note'],
  human_instruction: ['note'],
  human_approval: ['note'],
  executor_summary: ['note'],
  retrieved_memory: ['note'],
  tool_output: ['file', 'url'],
  verified_command: ['command'],
}

/** Whether any piece of evidence can support the source. Unknown sources pass. */
export function sourceSupportedBy(evidence: readonly Evidence[], source: FactSource): boolean {
  const kinds = SOURCE_EVIDENCE[source]
  if (kinds === undefined) return true
  return evidence.some((item) => kinds.includes(item.kind))
}

/**
 * Validate one durable write.
 *
 * A rejection is a returned decision, never a thrown error: recording is not a
 * gate, so the tool reports why it did not store the fact and the work goes on.
 */
export function validateWrite<K extends string>(
  candidate: WriteCandidate & { kind: K },
  policy: WritePolicyConfig,
  matrix: TrustMatrix<K>,
): PolicyDecision {
  const diagnostics: PolicyDiagnostic[] = []

  if (policy.writeKinds.length > 0 && !policy.writeKinds.includes(candidate.kind)) {
    diagnostics.push({
      code: 'kind_not_allowed',
      message: `kind ${candidate.kind} is disabled by the plugin config`,
    })
  }

  if (!scopeAllowed(policy.writeScopes, candidate.scope)) {
    diagnostics.push({
      code: 'scope_not_allowed',
      message: `scope ${candidate.scope} is outside the configured write scopes`,
    })
  }

  if (candidate.evidence.length === 0) {
    diagnostics.push({
      code: 'evidence_required',
      message:
        'durable memory needs evidence: a file you read, a command you ran, a URL, or the human\'s own words',
    })
  } else if (!sourceSupportedBy(candidate.evidence, candidate.source)) {
    // Declaring a source is not a way to upgrade trust: the evidence has to be
    // able to prove the source. `evidence_required` already covers the empty
    // case, so this only fires when there is evidence that cannot support it.
    diagnostics.push({
      code: 'source_not_supported',
      message:
        `a ${candidate.source} cannot be proved by ` +
        `${[...new Set(candidate.evidence.map((item) => item.kind))].join('/')} evidence`,
    })
  }

  if (candidate.source === 'agent_inference') {
    diagnostics.push({
      code: 'source_not_trusted',
      message: 'a guess is not durable memory; verify it first, then record it',
    })
  } else {
    const rule = matrix[candidate.kind]
    if (rule === undefined) {
      diagnostics.push({
        code: 'source_not_trusted',
        message: `no trust rule for kind ${candidate.kind}`,
      })
    } else if (!rule.sources.includes(candidate.source)) {
      diagnostics.push({
        code: 'source_not_trusted',
        message: `a ${candidate.kind} must come from ${rule.sources.join(' / ')}; ${candidate.source} cannot be durable`,
      })
    } else if (
      rule.minConfidence !== undefined
      && CONFIDENCE_RANK[confidenceOf(candidate.source)] < CONFIDENCE_RANK[rule.minConfidence]
    ) {
      diagnostics.push({
        code: 'confidence_too_low',
        message: `a ${candidate.kind} needs at least ${rule.minConfidence} confidence`,
      })
    }
  }

  return { accepted: diagnostics.length === 0, diagnostics }
}
