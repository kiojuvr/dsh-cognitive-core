/**
 * Where a claim came from and how far it can be trusted.
 *
 * The vocabulary is ported from `world_model/src/dev.rs` (`DevWorldSource` /
 * `DevWorldConfidence`). It is the vocabulary only: DSH has no approval
 * channel, so the approval-flavoured sources are collapsed into the human ones.
 */
export type Confidence = 'inferred' | 'reported' | 'observed' | 'verified';
/** Ordered weakest to strongest. */
export declare const CONFIDENCES: readonly ["inferred", "reported", "observed", "verified"];
export declare const CONFIDENCE_RANK: Record<Confidence, number>;
export type FactSource = 
/** The human said it in the conversation. */
'user_input'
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
 | 'retrieved_memory';
export declare const FACT_SOURCES: readonly ["user_input", "human_instruction", "human_approval", "tool_output", "verified_command", "executor_summary", "agent_inference", "retrieved_memory"];
/** Sources that speak for the human rather than for the model. */
export declare const HUMAN_SOURCES: readonly FactSource[];
export declare function isHumanSource(source: FactSource): boolean;
export declare function isFactSource(value: unknown): value is FactSource;
export declare function isConfidence(value: unknown): value is Confidence;
/**
 * Confidence follows from the source. Keeping it derived means a caller cannot
 * claim `verified` about something it only inferred.
 */
export declare function confidenceOf(source: FactSource): Confidence;
/** One piece of support for a claim. */
export interface Evidence {
    kind: 'file' | 'command' | 'url' | 'note';
    /** Path, command line, URL, or free text. */
    ref: string;
    excerpt?: string;
}
export declare const EVIDENCE_KINDS: readonly ["file", "command", "url", "note"];
export interface Provenance {
    createdBy: 'model' | 'human';
    /** 0..1, optional; the coarse `Confidence` is what the policy uses. */
    confidence?: number;
}
/** Returns the parsed list, or a message describing the first invalid entry. */
export declare function parseEvidence(value: unknown): {
    ok: true;
    evidence: Evidence[];
} | {
    ok: false;
    message: string;
};
