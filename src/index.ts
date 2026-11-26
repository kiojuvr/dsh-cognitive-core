/**
 * dsh-cognitive-core — the shared machinery behind the cognitive plugins.
 *
 * It is a library, not a plugin: no `dsh.bundle`, so installing it as a
 * dependency never activates a layer of its own (D12). It holds only what more
 * than one plugin needs — ids, the workspace file store, the provenance and
 * fact vocabulary, the write policy, and the projection helpers (D07).
 */
export { newId } from './ids.js'
export { createDirectoryResolver } from './directory.js'
export type { DirectoryResolver, SessionCarrier, WorkingDirectoryLike } from './directory.js'
export { findProjectRoot, workspaceFile } from './project-root.js'
export { JsonStore } from './store.js'
export type { JsonStoreOptions, QuarantineResult, StoreDocument } from './store.js'
export {
  CONFIDENCES,
  CONFIDENCE_RANK,
  EVIDENCE_KINDS,
  FACT_SOURCES,
  HUMAN_SOURCES,
  confidenceOf,
  isConfidence,
  isFactSource,
  isHumanSource,
  parseEvidence,
} from './provenance.js'
export type { Confidence, Evidence, FactSource, Provenance } from './provenance.js'
export {
  DAY_MS,
  FACT_KINDS,
  FACT_KIND_HINT,
  FACT_KIND_LABEL,
  FACT_KIND_RANK,
  FACT_STATUSES,
  RECALL_ORDER,
  ageDays,
  compareFacts,
  compareRecall,
  factKey,
  factMatchesTerms,
  isActiveFact,
  isFactKind,
  normalizeKey,
  parseMilestones,
  scopeAllowed,
  scopeMatches,
  searchTerms,
  searchableText,
  snapshotFacts,
  snapshotOf,
  viewOf,
} from './fact.js'
export type { Fact, FactKind, FactSnapshot, FactStatus, FactView, Milestone } from './fact.js'
export {
  COMPONENT_SUBJECT_PREFIX,
  CURRENT_TASK_SUBJECT,
  OBJECTIVE_SUBJECT,
  REMAINING_SUBJECT,
  TASK_SUBJECT_PREFIX,
  currentNodePath,
  currentObjectivePath,
  hasRetractedAncestor,
  isComponentNode,
  isComponentSubject,
  isCurrentTask,
  isObjectiveNode,
  isObjectiveRoot,
  isObjectiveSubject,
  isRemaining,
  isTreeNode,
  isUnderObjective,
  isVisibleObjectiveNode,
  milestoneProgress,
  milestonesOf,
  nodeDepth,
  nodeKindOf,
  nodeParentKey,
  nodePath,
  nodeRefProblem,
  objectiveDepth,
  objectiveNodes,
  objectiveParentProblem,
  objectiveParentSubject,
  objectivePath,
  objectiveRefProblem,
  requiresOf,
  retractedObjectiveSubjects,
  selectCurrentTask,
  selectObjectiveRoot,
  selectRemaining,
  selectRemainingTasks,
  servedObjectiveOf,
  servesOf,
  tasksServing,
  verifiesOf,
  visibleObjectiveNodes,
  visibleTreeNodes,
} from './ledger.js'
export type { MilestoneProgress, NodeRefProblem, ObjectiveParentProblem, ObjectiveRefProblem } from './ledger.js'
export { deriveSource, sourceSupportedBy, validateWrite } from './policy.js'
export type {
  PolicyCode,
  PolicyDecision,
  PolicyDiagnostic,
  TrustMatrix,
  TrustRule,
  WriteCandidate,
  WritePolicyConfig,
} from './policy.js'
