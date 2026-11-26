import type { Confidence, Evidence, FactSource } from './provenance.js';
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
    sources: readonly FactSource[];
    /** When set, the derived confidence must reach this level. */
    minConfidence?: Confidence;
}
export type TrustMatrix<K extends string> = Readonly<Record<K, TrustRule>>;
export interface WritePolicyConfig {
    /** Kinds that may be written at all. Empty means every kind. */
    writeKinds: readonly string[];
    /** Scopes that may be written. Empty means every scope. */
    writeScopes: readonly string[];
}
export type PolicyCode = 'kind_not_allowed' | 'scope_not_allowed' | 'evidence_required' | 'source_not_supported' | 'source_not_trusted' | 'confidence_too_low';
export interface PolicyDiagnostic {
    code: PolicyCode;
    message: string;
}
export interface PolicyDecision {
    accepted: boolean;
    diagnostics: PolicyDiagnostic[];
}
export interface WriteCandidate {
    kind: string;
    scope: string;
    source: FactSource;
    evidence: readonly Evidence[];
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
export declare function deriveSource(evidence: readonly Evidence[]): FactSource;
/** Whether any piece of evidence can support the source. Unknown sources pass. */
export declare function sourceSupportedBy(evidence: readonly Evidence[], source: FactSource): boolean;
/**
 * Validate one durable write.
 *
 * A rejection is a returned decision, never a thrown error: recording is not a
 * gate, so the tool reports why it did not store the fact and the work goes on.
 */
export declare function validateWrite<K extends string>(candidate: WriteCandidate & {
    kind: K;
}, policy: WritePolicyConfig, matrix: TrustMatrix<K>): PolicyDecision;
