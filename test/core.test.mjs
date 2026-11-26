import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  JsonStore,
  compareRecall,
  confidenceOf,
  currentObjectivePath,
  deriveSource,
  factKey,
  factMatchesTerms,
  findProjectRoot,
  hasRetractedAncestor,
  isCurrentTask,
  isObjectiveNode,
  isRemaining,
  isUnderObjective,
  isVisibleObjectiveNode,
  milestoneProgress,
  objectiveDepth,
  objectiveNodes,
  objectiveParentProblem,
  objectiveParentSubject,
  objectiveRefProblem,
  parseMilestones,
  scopeAllowed,
  scopeMatches,
  searchTerms,
  selectCurrentTask,
  selectRemaining,
  selectRemainingTasks,
  servesOf,
  snapshotFacts,
  snapshotOf,
  sourceSupportedBy,
  tasksServing,
  validateWrite,
  visibleObjectiveNodes,
  workspaceFile,
} from '../lib/index.js'

function fact(overrides) {
  return {
    id: 'mem_1',
    kind: 'repo_fact',
    scope: 'repo',
    subject: 'test runner',
    predicate: 'repo_fact',
    value: 'vitest',
    status: 'active',
    confidence: 'observed',
    source: 'tool_output',
    evidence: [],
    provenance: { createdBy: 'model' },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

test('scope matching supports wildcards and rejects unrelated scopes', () => {
  assert.equal(scopeMatches('repo', 'repo'), true)
  assert.equal(scopeMatches('**', 'task.phase3'), true)
  assert.equal(scopeMatches('task.*', 'task'), true)
  assert.equal(scopeMatches('task.*', 'task.phase3'), true)
  assert.equal(scopeMatches('task.*', 'task.phase3.step'), true)
  assert.equal(scopeMatches('task.*', 'repo'), false)
  assert.equal(scopeMatches('repo', 'repo.sub'), false)

  assert.equal(scopeAllowed([], 'anything'), true)
  assert.equal(scopeAllowed(['repo', 'task.*'], 'task.phase3'), true)
  assert.equal(scopeAllowed(['repo'], 'task.phase3'), false)
})

test('search terms keep short words and survive unsegmented Japanese', () => {
  assert.deepEqual(searchTerms('What did we decide about the test runner?'), [
    'what',
    'did',
    'we',
    'decide',
    'about',
    'the',
    'test',
    'runner',
  ])
  // Two characters is the floor, so CJK words are not dropped.
  assert.deepEqual(searchTerms('記憶 層'), ['記憶'])
  assert.deepEqual(searchTerms('層'), ['層'])
  assert.deepEqual(searchTerms('!!'), [])

  const target = fact({ value: 'テストは vitest で実行する' })
  assert.equal(factMatchesTerms(target, searchTerms('vitest')), true)
  assert.equal(factMatchesTerms(target, searchTerms('記憶層')), false)
  assert.equal(factMatchesTerms(target, []), true)
})

test('identity key normalises subject and predicate but not value', () => {
  const a = fact({ subject: ' Test   Runner ', predicate: 'Repo_Fact' })
  const b = fact({ id: 'mem_2', subject: 'test runner', predicate: 'repo_fact', value: 'other' })
  assert.equal(factKey(a), factKey(b))
})

test('snapshot buckets by kind and recalls narrow things first', () => {
  const facts = [
    fact({ id: 'f1', kind: 'repo_fact', subject: 'b' }),
    fact({ id: 'f2', kind: 'repo_fact', subject: 'a' }),
    fact({ id: 'f3', kind: 'constraint', subject: 'z' }),
    fact({ id: 'f4', kind: 'decision', subject: 'y' }),
  ]
  const snapshot = snapshotOf(facts)
  assert.deepEqual(snapshot.repo_fact.map((entry) => entry.subject), ['a', 'b'])
  assert.deepEqual(snapshotFacts(snapshot).map((entry) => entry.id), ['f3', 'f4', 'f2', 'f1'])
})

test('recall order puts constraints before facts and keeps age order inside a kind', () => {
  const older = fact({ id: 'a', kind: 'constraint', createdAt: '2026-01-01T00:00:00.000Z' })
  const newer = fact({ id: 'b', kind: 'constraint', createdAt: '2026-02-01T00:00:00.000Z' })
  const plain = fact({ id: 'c', kind: 'repo_fact' })
  assert.deepEqual([plain, newer, older].sort(compareRecall).map((entry) => entry.id), ['a', 'b', 'c'])
})

test('source is derived from evidence and confidence follows the source', () => {
  assert.equal(deriveSource([]), 'agent_inference')
  assert.equal(deriveSource([{ kind: 'file', ref: 'package.json' }]), 'tool_output')
  assert.equal(deriveSource([{ kind: 'url', ref: 'https://example.com' }]), 'tool_output')
  assert.equal(deriveSource([{ kind: 'command', ref: 'npm test' }]), 'verified_command')
  // A note is the human's own words, so it is the one evidence kind that
  // supports a human source without a declaration.
  assert.equal(deriveSource([{ kind: 'note', ref: 'the human said so' }]), 'user_input')
  // The strongest support wins when several kinds are attached.
  assert.equal(
    deriveSource([{ kind: 'note', ref: 'the human said so' }, { kind: 'command', ref: 'npm test' }]),
    'verified_command',
  )

  assert.equal(confidenceOf('agent_inference'), 'inferred')
  assert.equal(confidenceOf('tool_output'), 'observed')
  assert.equal(confidenceOf('verified_command'), 'verified')
  assert.equal(confidenceOf('user_input'), 'reported')
})

const MATRIX = {
  repo_fact: { sources: ['tool_output', 'verified_command'] },
  decision: { sources: ['user_input', 'human_instruction'] },
  constraint: { sources: ['user_input', 'tool_output'], minConfidence: 'verified' },
}

test('a guess is never durable', () => {
  const decision = validateWrite(
    { kind: 'repo_fact', scope: 'repo', source: 'agent_inference', evidence: [] },
    { writeKinds: [], writeScopes: [] },
    MATRIX,
  )
  assert.equal(decision.accepted, false)
  const codes = decision.diagnostics.map((entry) => entry.code)
  assert.deepEqual(codes.sort(), ['evidence_required', 'source_not_trusted'])
})

test('durable writes need evidence even when the source is trusted', () => {
  const decision = validateWrite(
    { kind: 'repo_fact', scope: 'repo', source: 'tool_output', evidence: [] },
    { writeKinds: [], writeScopes: [] },
    MATRIX,
  )
  assert.equal(decision.accepted, false)
  assert.deepEqual(decision.diagnostics.map((entry) => entry.code), ['evidence_required'])
})

test('kind-specific trust rules are enforced', () => {
  const evidence = [{ kind: 'file', ref: 'a.ts' }]
  // A decision needs the human to have made it.
  const toolDecision = validateWrite(
    { kind: 'decision', scope: 'repo', source: 'tool_output', evidence },
    { writeKinds: [], writeScopes: [] },
    MATRIX,
  )
  assert.equal(toolDecision.accepted, false)
  assert.deepEqual(toolDecision.diagnostics.map((entry) => entry.code), ['source_not_trusted'])

  const humanDecision = validateWrite(
    { kind: 'decision', scope: 'repo', source: 'user_input', evidence: [{ kind: 'note', ref: 'use pnpm' }] },
    { writeKinds: [], writeScopes: [] },
    MATRIX,
  )
  assert.equal(humanDecision.accepted, true)
})

test('a declared source has to be provable by the evidence', () => {
  const policy = { writeKinds: [], writeScopes: [] }
  const fileOnly = [{ kind: 'file', ref: 'package.json' }]

  // The human cannot be the source of something only a file proves. Before this
  // rule a declared source simply overrode the derivation, so any evidence at
  // all could be labelled `user_input` (D30 / D31).
  const claimed = validateWrite({ kind: 'decision', scope: 'repo', source: 'user_input', evidence: fileOnly }, policy, MATRIX)
  assert.equal(claimed.accepted, false)
  assert.deepEqual(claimed.diagnostics.map((entry) => entry.code), ['source_not_supported'])

  const command = validateWrite(
    { kind: 'decision', scope: 'repo', source: 'user_input', evidence: [{ kind: 'command', ref: 'npm test' }] },
    policy,
    MATRIX,
  )
  assert.deepEqual(command.diagnostics.map((entry) => entry.code), ['source_not_supported'])

  // The reverse also holds: a quote cannot prove that a command ran.
  const fakeCommand = validateWrite(
    { kind: 'repo_fact', scope: 'repo', source: 'verified_command', evidence: [{ kind: 'note', ref: 'ran npm test' }] },
    policy,
    MATRIX,
  )
  assert.deepEqual(fakeCommand.diagnostics.map((entry) => entry.code), ['source_not_supported'])

  // A quote can prove it, so the same claim with the human's words is accepted.
  const quoted = validateWrite(
    { kind: 'decision', scope: 'repo', source: 'user_input', evidence: [{ kind: 'note', ref: 'use pnpm' }] },
    policy,
    MATRIX,
  )
  assert.equal(quoted.accepted, true)

  assert.equal(sourceSupportedBy([{ kind: 'note', ref: 'x' }], 'user_input'), true)
  assert.equal(sourceSupportedBy([{ kind: 'file', ref: 'x' }], 'user_input'), false)
  assert.equal(sourceSupportedBy([], 'agent_inference'), true, 'unknown rules do not block')
})

test('policy config narrows kinds and scopes, and minConfidence applies', () => {
  const evidence = [{ kind: 'file', ref: 'a.ts' }]
  const kindOff = validateWrite(
    { kind: 'repo_fact', scope: 'repo', source: 'tool_output', evidence },
    { writeKinds: ['constraint'], writeScopes: [] },
    MATRIX,
  )
  assert.deepEqual(kindOff.diagnostics.map((entry) => entry.code), ['kind_not_allowed'])

  const scopeOff = validateWrite(
    { kind: 'repo_fact', scope: 'task.phase3', source: 'tool_output', evidence },
    { writeKinds: [], writeScopes: ['repo'] },
    MATRIX,
  )
  assert.deepEqual(scopeOff.diagnostics.map((entry) => entry.code), ['scope_not_allowed'])

  // constraint requires verified, but tool_output only reaches observed.
  const tooLow = validateWrite(
    { kind: 'constraint', scope: 'repo', source: 'tool_output', evidence },
    { writeKinds: [], writeScopes: [] },
    MATRIX,
  )
  assert.deepEqual(tooLow.diagnostics.map((entry) => entry.code), ['confidence_too_low'])
})

test('the workspace file store reads, writes, and upgrades documents', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'cognitive-core-'))
  const quarantined = []
  try {
    const file = workspaceFile(dir, 'demo', 'state.json')
    assert.equal(file, path.join(dir, '.dsh', 'demo', 'state.json'))

    const store = new JsonStore({
      file,
      schemaVersion: 3,
      workspace: dir,
      empty: (workspace) => ({ schemaVersion: 3, workspace, rows: [] }),
      validate: (value) => Array.isArray(value?.rows),
      onQuarantine: (path) => quarantined.push(path),
    })

    // A missing file is an empty document, not an error.
    assert.deepEqual(await store.read(), { schemaVersion: 3, workspace: dir, rows: [] })

    await store.mutate((doc) => ({ doc: { ...doc, rows: [{ id: 'a' }] }, result: 'ok' }))
    const written = JSON.parse(await readFile(file, 'utf8'))
    assert.equal(written.schemaVersion, 3)
    assert.deepEqual(written.rows, [{ id: 'a' }])

    // An older version is upgraded on the next write.
    await writeFile(file, JSON.stringify({ schemaVersion: 1, workspace: dir, rows: [] }), 'utf8')
    await store.mutate((doc) => ({ doc: { ...doc, rows: [{ id: 'b' }] }, result: null }))
    assert.equal(JSON.parse(await readFile(file, 'utf8')).schemaVersion, 3)

    // Corrupt or foreign documents read as empty instead of throwing.
    await writeFile(file, '{ not json', 'utf8')
    assert.deepEqual((await store.read()).rows, [])

    // A write must not erase them: the unreadable file is moved aside first, so
    // the bytes stay recoverable instead of being replaced by an empty document.
    await store.mutate((doc) => ({ doc: { ...doc, rows: [{ id: 'after-corrupt' }] }, result: null }))
    assert.equal(quarantined.length, 1)
    assert.match(quarantined[0], /state\.json\.corrupt-/)
    assert.equal(await readFile(quarantined[0], 'utf8'), '{ not json')
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).rows, [{ id: 'after-corrupt' }])

    // A document that parses but fails `validate` is quarantined the same way.
    await writeFile(file, JSON.stringify({ schemaVersion: 3, workspace: dir, other: 1 }), 'utf8')
    assert.deepEqual((await store.read()).rows, [])
    await store.mutate((doc) => ({ doc: { ...doc, rows: [{ id: 'after-invalid' }] }, result: null }))
    assert.equal(quarantined.length, 2)
    assert.equal(JSON.parse(await readFile(quarantined[1], 'utf8')).other, 1)
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).rows, [{ id: 'after-invalid' }])

    // A hand-edited document that lost `workspace` keeps its rows, and the next
    // write repairs the field instead of replacing the document with an empty one.
    await writeFile(file, JSON.stringify({ schemaVersion: 1, rows: [{ id: 'kept' }] }), 'utf8')
    assert.deepEqual((await store.read()).rows, [{ id: 'kept' }])
    await store.mutate((doc) => ({ doc, result: null }))
    const repaired = JSON.parse(await readFile(file, 'utf8'))
    assert.equal(repaired.workspace, dir)
    assert.deepEqual(repaired.rows, [{ id: 'kept' }])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the overview selectors share one rule across readers', () => {
  const at = (day) => `2026-01-0${day}T00:00:00.000Z`
  const facts = [
    fact({ id: 'mem_root', kind: 'decision', subject: 'Objective', value: 'root', createdAt: at(1), updatedAt: at(1) }),
    fact({ id: 'mem_child', kind: 'decision', subject: 'objective/a', value: 'child', createdAt: at(1), updatedAt: at(1) }),
    fact({ id: 'mem_risk', kind: 'risk', subject: 'objective', value: 'not a node', createdAt: at(1), updatedAt: at(1) }),
    fact({ id: 'mem_task_old', kind: 'task_state', subject: 'current task', value: 'old', createdAt: at(1), updatedAt: at(1) }),
    fact({
      id: 'mem_task_case',
      kind: 'task_state',
      subject: 'Current Task',
      value: 'case',
      serves: 'objective/a',
      createdAt: at(2),
      updatedAt: at(2),
    }),
    fact({ id: 'mem_task_new', kind: 'task_state', subject: 'phase x', value: 'new', createdAt: at(3), updatedAt: at(3) }),
    fact({ id: 'mem_rem_old', kind: 'task_state', subject: 'remaining', value: 'old remaining', createdAt: at(1), updatedAt: at(1) }),
    fact({ id: 'mem_rem_new', kind: 'task_state', subject: 'Remaining', value: 'new remaining', createdAt: at(4), updatedAt: at(4) }),
  ]

  // D84: the current position is the active task_state whose subject is
  // `current task`; every other active task_state is remaining. The newest
  // current wins only to keep a corrupt ledger deterministic.
  assert.equal(selectCurrentTask(facts)?.id, 'mem_task_case')
  assert.equal(isCurrentTask(facts[3]), true)
  assert.equal(isRemaining(facts[5]), true)
  assert.deepEqual(
    selectRemainingTasks(facts).map((entry) => entry.id),
    ['mem_rem_new', 'mem_task_new', 'mem_rem_old'],
  )
  assert.equal(selectRemaining(facts)?.id, 'mem_rem_new')
  // Only decisions are objective nodes, whatever the case of the subject.
  assert.deepEqual(
    objectiveNodes(facts).map((entry) => entry.id),
    ['mem_root', 'mem_child'],
  )
  assert.equal(isObjectiveNode(facts.find((entry) => entry.id === 'mem_risk')), false)
  assert.equal(objectiveDepth(facts.find((entry) => entry.id === 'mem_root')), 0)
  assert.equal(objectiveDepth(facts.find((entry) => entry.id === 'mem_child')), 1)
  // The tree is a path convention: root is the only node without a parent.
  assert.equal(objectiveParentSubject('objective'), undefined)
  assert.equal(objectiveParentSubject('objective/a'), 'objective')
  assert.equal(objectiveParentSubject('objective/a/b'), 'objective/a')
  assert.equal(servesOf(facts[4]), 'objective/a')
  assert.deepEqual(currentObjectivePath(facts), ['objective', 'objective/a'])
  assert.deepEqual(
    tasksServing(facts, 'objective').map((entry) => entry.id),
    ['mem_task_case'],
  )
  assert.equal(isUnderObjective('objective/a/b', 'objective/a'), true)
  assert.equal(isUnderObjective('objective/ab', 'objective/a'), false)
})

test('a retracted objective hides its subtree but keeps it readable', () => {
  const at = (day) => `2026-01-0${day}T00:00:00.000Z`
  const facts = [
    fact({ id: 'root', kind: 'decision', subject: 'objective', value: 'root', createdAt: at(1), updatedAt: at(1) }),
    fact({ id: 'a', kind: 'decision', subject: 'objective/a', value: 'a', createdAt: at(1), updatedAt: at(1) }),
    fact({ id: 'ab', kind: 'decision', subject: 'objective/a/b', value: 'ab', createdAt: at(1), updatedAt: at(1) }),
    fact({
      id: 'c',
      kind: 'decision',
      subject: 'objective/c',
      value: 'c',
      status: 'retracted',
      retraction: { reason: 'dropped', at: at(2) },
      createdAt: at(1),
      updatedAt: at(2),
    }),
    fact({ id: 'cd', kind: 'decision', subject: 'objective/c/d', value: 'cd', createdAt: at(1), updatedAt: at(1) }),
  ]

  assert.deepEqual(
    visibleObjectiveNodes(facts).map((entry) => entry.id),
    ['root', 'a', 'ab'],
  )
  assert.equal(hasRetractedAncestor(facts, 'objective/c/d'), true)
  assert.equal(hasRetractedAncestor(facts, 'objective/c'), false)
  assert.equal(isVisibleObjectiveNode(facts, facts[4]), false)

  // A new task may serve an open branch, not a closed one.
  assert.equal(objectiveRefProblem(facts, 'objective/a/b'), undefined)
  assert.equal(objectiveRefProblem(facts, 'objective/c/d'), 'objective_retracted_ancestor')
  assert.equal(objectiveRefProblem(facts, 'objective/c'), 'objective_retracted')
  assert.equal(objectiveRefProblem(facts, 'objective/nope'), 'objective_not_found')

  // A new node needs its immediate parent to be open, and the root is exempt.
  assert.equal(objectiveParentProblem(facts, 'objective'), undefined)
  assert.equal(objectiveParentProblem(facts, 'objective/a/b'), undefined)
  assert.equal(objectiveParentProblem(facts, 'objective/a/x/y'), 'objective_parent_missing')
  assert.equal(objectiveParentProblem(facts, 'objective/c/d/e'), 'objective_retracted_ancestor')
})

test('the project root is the nearest ancestor holding .git', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'cognitive-root-'))
  try {
    const root = path.join(dir, 'repo')
    const nested = path.join(root, 'src', 'deep')
    await mkdir(nested, { recursive: true })
    await mkdir(path.join(root, '.git'))

    assert.equal(findProjectRoot(nested), root)
    // Without a .git ancestor the starting directory is the root.
    const loose = path.join(dir, 'loose')
    await mkdir(loose)
    assert.equal(findProjectRoot(loose), loose)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('milestones parse strictly and report their own progress', () => {
  const parsed = parseMilestones([
    {
      text: '  the tree is drawn ',
      done: true,
      at: '2026-11-20',
      evidence: [{ kind: 'file', ref: 'client.js' }],
    },
    { text: 'acceptance is compared', done: false },
  ])
  assert.equal(parsed.ok, true)
  assert.deepEqual(parsed.milestones[0], {
    text: 'the tree is drawn',
    done: true,
    at: '2026-11-20',
    evidence: [{ kind: 'file', ref: 'client.js' }],
  })
  assert.equal(parsed.milestones[1].evidence, undefined)

  // Omitted is an empty list; an invalid entry is refused with a message.
  assert.deepEqual(parseMilestones(undefined), { ok: true, milestones: [] })
  assert.equal(parseMilestones([{ text: 'x' }]).ok, false)
  assert.equal(parseMilestones([{ text: '', done: true }]).ok, false)
  assert.equal(parseMilestones([{ text: 'x', done: true, at: 'not-a-date' }]).ok, false)

  assert.deepEqual(milestoneProgress({ milestones: parsed.milestones }), { done: 1, total: 2 })
  assert.deepEqual(milestoneProgress({}), { done: 0, total: 0 })
})