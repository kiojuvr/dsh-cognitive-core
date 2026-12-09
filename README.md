# dsh-cognitive-core

Shared primitives for the DSH cognitive plugins: ids, the workspace file store,
the provenance and fact vocabulary, the write policy, and the projection
helpers.

It is a **library, not a plugin**. It does not declare `dsh.bundle`, so
installing it as a dependency does not activate a DSH layer. The npm package is
`@kioju/dsh-cognitive-core`; the cognitive plugins install it for you.

## Why it exists

`@kioju/dsh-cognitive-findings` records issues noticed during other work so they can
be revisited later. `@kioju/dsh-cognitive-model` stores an event log and projects it
into a graph that provides context for new sessions. Both need to persist
records in the current workspace and track where those records came from.

The core provides reusable building blocks for storage, workspace resolution,
provenance, write validation, and projections. Each plugin defines its own
records and how they are used.

## API

```ts
import {
  JsonStore,            // one JSON document per workspace, temp + rename
  findProjectRoot,      // nearest ancestor with .git, else the start directory
  workspaceFile,        // <projectRoot>/.dsh/<area>/<name>
  newId,                // sortable, collision-resistant ids
  parseEvidence,        // validate { kind, ref, excerpt? }[] from tool args
  confidenceOf,         // confidence follows from the source
  deriveSource,         // evidence decides the source when the caller does not
  validateWrite,        // the write policy
  snapshotOf,           // facts bucketed by kind, deterministically ordered
  scopeMatches,         // '**', 'prefix.*', exact
  searchTerms,          // words of two characters or more
} from '@kioju/dsh-cognitive-core'
```

### The write policy

`validateWrite` answers one question: may this claim become durable memory?

```
command evidence   → source = verified_command, confidence = verified
file or URL        → source = tool_output,      confidence = observed
note               → source = user_input,       confidence = reported
no evidence        → source = agent_inference,  confidence = inferred
```

These are the defaults when no source is specified. A write requires evidence
that supports its source, and `agent_inference` is never accepted. Each plugin
supplies a `TrustMatrix` that determines which sources are allowed for each
record kind and can set a minimum confidence. The plugin can also restrict
which kinds and scopes are writable.

A policy refusal is returned with diagnostics rather than thrown as an error.

### Legacy fact/ledger helpers

The fact and ledger selectors (`snapshotOf`, `snapshotFacts`, `selectCurrentTask`,
`selectRemaining`, `visibleTreeNodes`, …) predate the graph projection (D96–D99).
No plugin imports them any more: `@kioju/dsh-cognitive-model` projects the event
log into a graph and reads that. The exports stay for API compatibility and are
removed in 0.4.0; read the model plugin's graph projection instead.

## Provenance of the design

The vocabulary is ported from `cognitive-agent`'s `world_model/src/dev.rs`
(`DevWorldFact`, `DevWorldConfidence`, `DevWorldSource`, `validate_dev_world_mutation`,
`dev_scope_matches`) and its `memory` crate (`MemoryRecord`, `MemoryWritePolicy`,
`SpeculationFilter`). What was dropped: the approval machinery, the evaluation
score, the policy presets, the graph lifecycle. Those were ceremony around a rule
that reduces to "a guess is not durable".

## Licence

MIT.
