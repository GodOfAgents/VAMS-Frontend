import { z } from 'zod'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}, 'Expected a real ISO calendar date')

const sourceReferenceSchema = z.object({
  id: z.string().min(1),
  documentName: z.string().min(1),
  digest: z.string().regex(/^[a-f0-9]{64}$/).nullable(),
  published: z.boolean(),
  publicUrl: z.string().url().refine((value) => value.startsWith('https://'), 'Public source links must use HTTPS').nullable(),
  capturedDate: isoDate.nullable(),
}).superRefine((reference, context) => {
  if (reference.published && (!reference.publicUrl || !reference.digest)) {
    context.addIssue({ code: 'custom', message: 'Published references require a URL and digest' })
  }
  if (!reference.published && reference.publicUrl) {
    context.addIssue({ code: 'custom', message: 'Unpublished references cannot expose a URL' })
  }
})

const attributedClaim = z.object({
  sourceReferenceIds: z.array(z.string().min(1)).min(1),
  note: z.string().min(1),
})

const trackSchema = z.object({
  id: z.string().regex(/^T\d{2}$/),
  title: z.string().min(1),
  phase: z.number().int().nonnegative(),
  gate: z.string().regex(/^G\d+$/),
  status: z.enum(['implemented', 'partial', 'blocked', 'verified']),
})

const releaseSnapshotSchema = z.object({
  schemaVersion: z.literal(1),
  identity: z.object({
    id: z.string().min(1),
    evidenceCutoffDate: isoDate,
    editorialReviewDate: isoDate,
    baseCommit: z.string().regex(/^[a-f0-9]{40}$/),
    frontendBaseCommit: z.string().regex(/^[a-f0-9]{40}$/),
    sourceTreeDirty: z.boolean(),
    frontendTreeDirty: z.boolean(),
    dirtyTreeDisclosure: z.string().min(1),
  }),
  profile: z.object({
    label: z.string().min(1),
    networks: z.array(z.string().min(1)).length(2),
    assetPolicy: z.literal('faucet-only'),
    releaseState: z.literal('BLOCKED'),
    writesEnabled: z.literal(false),
  }),
  readiness: z.object({
    totals: z.object({
      implemented: z.number().int().nonnegative(),
      partial: z.number().int().nonnegative(),
      blocked: z.number().int().nonnegative(),
      verified: z.number().int().nonnegative(),
      total: z.number().int().positive(),
    }),
    canaryAdmissionTrackCount: z.number().int().positive(),
    publicReadinessTrackCount: z.number().int().positive(),
    tracks: z.array(trackSchema).min(1),
    attribution: attributedClaim,
  }),
  findings: z.object({
    scope: z.string().min(1),
    totals: z.object({ open: z.number().int().nonnegative(), remediated: z.number().int().nonnegative() }),
    dispositions: z.array(z.object({
      id: z.string().min(1),
      status: z.enum(['open', 'remediated']),
      count: z.number().int().positive(),
      label: z.string().min(1),
      sourceReferenceIds: z.array(z.string().min(1)).min(1),
    })).min(1),
  }),
  verifications: z.array(z.object({
    id: z.string().min(1),
    subject: z.string().min(1),
    passed: z.number().int().nonnegative(),
    failed: z.number().int().nonnegative(),
    total: z.number().int().positive(),
    executionDate: isoDate.nullable(),
    recordedDate: isoDate,
    evidenceClass: z.enum(['local', 'owner-supplied']),
    limitations: z.array(z.string().min(1)).min(1),
    sourceReferenceIds: z.array(z.string().min(1)).min(1),
  })).min(1),
  proofHardening: z.object({
    finding: z.string().min(1),
    negativeCases: z.object({ completed: z.number().int().nonnegative(), total: z.number().int().positive() }),
    simulatorCases: z.object({ completed: z.number().int().nonnegative(), total: z.number().int().positive() }),
    mutations: z.object({ completed: z.number().int().nonnegative(), total: z.number().int().positive() }),
    pendingCases: z.array(z.object({
      id: z.string().min(1),
      caseId: z.string().nullable(),
      label: z.string().min(1),
    })),
    scope: z.string().min(1),
    limitations: z.array(z.string().min(1)).min(1),
    sourceReferenceIds: z.array(z.string().min(1)).min(1),
  }),
  blockers: z.array(z.object({
    id: z.string().min(1),
    label: z.string().min(1),
    detail: z.string().min(1),
    sourceReferenceIds: z.array(z.string().min(1)).min(1),
  })).min(1),
  milestones: z.array(z.object({
    id: z.string().min(1),
    label: z.string().min(1),
    detail: z.string().min(1),
    sourceReferenceIds: z.array(z.string().min(1)).min(1),
  })).min(1),
  missingArtifacts: z.array(z.object({
    id: z.string().min(1),
    documentName: z.string().min(1),
    status: z.literal('not supplied'),
  })).min(1),
  sourceReferences: z.array(sourceReferenceSchema).min(1),
}).superRefine((snapshot, context) => {
  const uniqueIds = (records, path) => {
    const ids = records.map(({ id }) => id)
    if (new Set(ids).size !== ids.length) {
      context.addIssue({ code: 'custom', path, message: 'IDs must be unique' })
    }
  }

  uniqueIds(snapshot.readiness.tracks, ['readiness', 'tracks'])
  uniqueIds(snapshot.findings.dispositions, ['findings', 'dispositions'])
  uniqueIds(snapshot.verifications, ['verifications'])
  uniqueIds(snapshot.proofHardening.pendingCases, ['proofHardening', 'pendingCases'])
  uniqueIds(snapshot.blockers, ['blockers'])
  uniqueIds(snapshot.milestones, ['milestones'])
  uniqueIds(snapshot.missingArtifacts, ['missingArtifacts'])
  uniqueIds(snapshot.sourceReferences, ['sourceReferences'])

  const sources = new Set(snapshot.sourceReferences.map(({ id }) => id))
  const referencesAreKnown = (ids, path) => ids.forEach((id, index) => {
    if (!sources.has(id)) context.addIssue({ code: 'custom', path: [...path, index], message: `Unknown source reference: ${id}` })
  })

  const statusCounts = snapshot.readiness.tracks.reduce((counts, track) => ({ ...counts, [track.status]: counts[track.status] + 1 }), {
    implemented: 0, partial: 0, blocked: 0, verified: 0,
  })
  for (const status of Object.keys(statusCounts)) {
    if (statusCounts[status] !== snapshot.readiness.totals[status]) {
      context.addIssue({ code: 'custom', path: ['readiness', 'totals', status], message: 'Readiness total does not match control-track detail' })
    }
  }
  if (snapshot.readiness.tracks.length !== snapshot.readiness.totals.total) {
    context.addIssue({ code: 'custom', path: ['readiness', 'totals', 'total'], message: 'Total does not match control-track detail' })
  }
  const canaryTracks = snapshot.readiness.tracks.filter(({ gate }) => gate !== 'G6').length
  if (canaryTracks !== snapshot.readiness.canaryAdmissionTrackCount || snapshot.readiness.tracks.length !== snapshot.readiness.publicReadinessTrackCount) {
    context.addIssue({ code: 'custom', path: ['readiness'], message: 'Admission scope does not match control-track gates' })
  }

  const findingCounts = snapshot.findings.dispositions.reduce((counts, finding) => ({ ...counts, [finding.status]: counts[finding.status] + finding.count }), { open: 0, remediated: 0 })
  for (const status of Object.keys(findingCounts)) {
    if (findingCounts[status] !== snapshot.findings.totals[status]) {
      context.addIssue({ code: 'custom', path: ['findings', 'totals', status], message: 'Finding total does not match disposition detail' })
    }
  }

  referencesAreKnown(snapshot.readiness.attribution.sourceReferenceIds, ['readiness', 'attribution', 'sourceReferenceIds'])
  snapshot.findings.dispositions.forEach((finding, index) => referencesAreKnown(finding.sourceReferenceIds, ['findings', 'dispositions', index, 'sourceReferenceIds']))
  snapshot.verifications.forEach((verification, index) => {
    referencesAreKnown(verification.sourceReferenceIds, ['verifications', index, 'sourceReferenceIds'])
    if (verification.passed + verification.failed !== verification.total) {
      context.addIssue({ code: 'custom', path: ['verifications', index, 'total'], message: 'Verification total does not match pass/fail detail' })
    }
    if (verification.recordedDate > snapshot.identity.evidenceCutoffDate) {
      context.addIssue({ code: 'custom', path: ['verifications', index, 'recordedDate'], message: 'Record date is after the evidence cutoff' })
    }
    if (verification.executionDate && verification.recordedDate < verification.executionDate) {
      context.addIssue({ code: 'custom', path: ['verifications', index, 'recordedDate'], message: 'Record date cannot precede execution date' })
    }
    if (verification.executionDate && verification.executionDate > snapshot.identity.evidenceCutoffDate) {
      context.addIssue({ code: 'custom', path: ['verifications', index, 'executionDate'], message: 'Execution date is after the evidence cutoff' })
    }
  })
  referencesAreKnown(snapshot.proofHardening.sourceReferenceIds, ['proofHardening', 'sourceReferenceIds'])
  for (const [key, progress] of Object.entries({
    negativeCases: snapshot.proofHardening.negativeCases,
    simulatorCases: snapshot.proofHardening.simulatorCases,
    mutations: snapshot.proofHardening.mutations,
  })) {
    if (progress.completed > progress.total) {
      context.addIssue({ code: 'custom', path: ['proofHardening', key, 'completed'], message: 'Completed count cannot exceed total' })
    }
  }
  snapshot.blockers.forEach((blocker, index) => referencesAreKnown(blocker.sourceReferenceIds, ['blockers', index, 'sourceReferenceIds']))
  snapshot.milestones.forEach((milestone, index) => referencesAreKnown(milestone.sourceReferenceIds, ['milestones', index, 'sourceReferenceIds']))
  snapshot.sourceReferences.forEach((reference, index) => {
    if (reference.capturedDate && reference.capturedDate > snapshot.identity.evidenceCutoffDate) {
      context.addIssue({ code: 'custom', path: ['sourceReferences', index, 'capturedDate'], message: 'Source record is after the evidence cutoff' })
    }
  })
  if (snapshot.identity.editorialReviewDate < snapshot.identity.evidenceCutoffDate) {
    context.addIssue({ code: 'custom', path: ['identity', 'editorialReviewDate'], message: 'Editorial review cannot precede the evidence cutoff' })
  }
  if (snapshot.proofHardening.pendingCases.length !== snapshot.proofHardening.negativeCases.total - snapshot.proofHardening.negativeCases.completed) {
    context.addIssue({ code: 'custom', path: ['proofHardening', 'pendingCases'], message: 'Pending case detail does not match the negative-case total' })
  }

  if (snapshot.profile.releaseState !== 'BLOCKED' || snapshot.readiness.totals.verified !== 0) {
    context.addIssue({ code: 'custom', path: ['profile', 'releaseState'], message: 'This snapshot cannot promote readiness' })
  }
  if (snapshot.identity.sourceTreeDirty && !/dirty|uncommitted/i.test(snapshot.identity.dirtyTreeDisclosure)) {
    context.addIssue({ code: 'custom', path: ['identity', 'dirtyTreeDisclosure'], message: 'Dirty source tree must be disclosed' })
  }
  if (snapshot.identity.frontendTreeDirty && !/frontend.*(dirty|uncommitted)|(dirty|uncommitted).*frontend/i.test(snapshot.identity.dirtyTreeDisclosure)) {
    context.addIssue({ code: 'custom', path: ['identity', 'dirtyTreeDisclosure'], message: 'Dirty frontend tree must be disclosed' })
  }
})

const sourceReferences = [
  { id: 'control-matrix', documentName: 'control-matrix.json', digest: '28b9146bb2ace970c19441ab4cd8ee4f91937d56acf4f178b3639f5b4f493cf4', published: false, publicUrl: null, capturedDate: '2026-10-25' },
  { id: 'audit-program', documentName: 'AUDIT_PROGRAM.md', digest: 'bd0fe0b26c8b9eb537197e50161b2004378eaec741d386eb45c1c1ef385c955e', published: false, publicUrl: null, capturedDate: '2026-10-25' },
  { id: 'evidence-requirements', documentName: 'EVIDENCE_REQUIREMENTS.md', digest: 'a30eb6ce5c252f6660dd14230492478c397cbab673e2c07ce03a20a8b6d1f2d5', published: false, publicUrl: null, capturedDate: '2026-10-25' },
  { id: 'risk-register', documentName: 'RISK_REGISTER.md', digest: '26376379ef886a9cffe3e8b55482f1e7c3e8618b0185caa032546772338494c6', published: false, publicUrl: null, capturedDate: '2026-10-25' },
  { id: 'r16-local-checks', documentName: 'R16-TEST-EVIDENCE.txt', digest: 'ac8886a7aa28f6c5b502d036f07abd0a6f36761771b37e4f4fe68c90fe337384', published: false, publicUrl: null, capturedDate: '2026-10-20' },
  { id: 'r18-local-summary', documentName: 'R18-RESULT.json', digest: '9cc4428817353ce2fd28e34f3b0444d91c8b913be3d18ccc366d62e76c94b301', published: false, publicUrl: null, capturedDate: '2026-10-24' },
  { id: 'october-reconciliation', documentName: 'October 25 reconciliation record', digest: '97df4a7fb82fb3d456d92407f6d408ae63695d0e7453f96c04b75922f14b6d1c', published: false, publicUrl: null, capturedDate: '2026-10-25' },
  { id: 'f05-prior-review', documentName: 'September F05 R4 review (different evidence scope)', digest: '95a020a37b9a3d68465521fb70297afcb01a1dd6eda02e5d423c78c80f6d0840', published: false, publicUrl: null, capturedDate: '2026-09-30' },
  { id: 'owner-summary', documentName: 'Owner-supplied October release summary', digest: null, published: false, publicUrl: null, capturedDate: '2026-10-25' },
]

export const releaseSnapshot = {
  schemaVersion: 1,
  identity: {
    id: 'vams-testnet-2026-10-25-r1',
    evidenceCutoffDate: '2026-10-25',
    editorialReviewDate: '2026-10-25',
    baseCommit: 'd64ea6c8145dd12cc312c9f7cbd922756543d1f1',
    frontendBaseCommit: '96ee8374de506e8ec5d878d8d8ec2ca7ff61a9c9',
    sourceTreeDirty: true,
    frontendTreeDirty: true,
    dirtyTreeDisclosure: 'The active source checkout was dirty with 45 working-tree entries, and the frontend tree was dirty with pre-existing edits when reviewed. October local observations do not certify a clean release commit or this snapshot base commit.',
  },
  profile: {
    label: 'Restricted pre-testnet candidate',
    networks: ['Polygon Amoy', 'Cardano Pre-Prod'],
    assetPolicy: 'faucet-only',
    releaseState: 'BLOCKED',
    writesEnabled: false,
  },
  readiness: {
    totals: { implemented: 3, partial: 29, blocked: 4, verified: 0, total: 36 },
    canaryAdmissionTrackCount: 35,
    publicReadinessTrackCount: 36,
    tracks: [
      { id: 'T01', title: 'Architecture and code traceability', phase: 0, gate: 'G0', status: 'implemented' },
      { id: 'T02', title: 'Asset, value, data-flow, and trust-boundary threat model', phase: 0, gate: 'G0', status: 'implemented' },
      { id: 'T03', title: 'Core invariant control mapping', phase: 0, gate: 'G0', status: 'implemented' },
      { id: 'T04', title: 'Evidence and release-claim integrity', phase: 0, gate: 'G0', status: 'partial' },
      { id: 'T05', title: 'CI and developer-tool security', phase: 1, gate: 'G1', status: 'partial' },
      { id: 'T06', title: 'Secrets, credentials, and live configuration', phase: 1, gate: 'G1', status: 'partial' },
      { id: 'T07', title: 'Python source and dependency security', phase: 1, gate: 'G1', status: 'partial' },
      { id: 'T08', title: 'JavaScript and frontend dependency security', phase: 1, gate: 'G1', status: 'partial' },
      { id: 'T09', title: 'Rust, native, Aiken toolchain, SBOM, and provenance', phase: 1, gate: 'G1', status: 'partial' },
      { id: 'T10', title: 'Solidity manual security review', phase: 2, gate: 'G1', status: 'partial' },
      { id: 'T11', title: 'Solidity formal properties, fuzzing, storage, and upgrades', phase: 2, gate: 'G2', status: 'partial' },
      { id: 'T12', title: 'Cardano and Aiken validator security', phase: 2, gate: 'G1', status: 'partial' },
      { id: 'T13', title: 'Bridge and cross-chain proof security', phase: 2, gate: 'G2', status: 'partial' },
      { id: 'T14', title: 'Oracle, ordering, and MEV security', phase: 2, gate: 'G2', status: 'partial' },
      { id: 'T15', title: 'Cryptography, keys, nonces, signatures, replay, and session keys', phase: 2, gate: 'G2', status: 'partial' },
      { id: 'T16', title: 'Deployment scripts, roles, multisig, and timelocks', phase: 2, gate: 'G4', status: 'blocked' },
      { id: 'T17', title: 'Token supply, emissions, and reward solvency', phase: 3, gate: 'G2', status: 'partial' },
      { id: 'T18', title: 'Settlement, fees, escrow, insurance, and yield', phase: 3, gate: 'G2', status: 'partial' },
      { id: 'T19', title: 'Sybil, collusion, wash-trading, and thin-liquidity attacks', phase: 3, gate: 'G2', status: 'partial' },
      { id: 'T20', title: 'Economic centralization, oligarchy, and plutocracy', phase: 3, gate: 'G2', status: 'partial' },
      { id: 'T21', title: 'Governance capture, treasury, and emergency authority', phase: 3, gate: 'G4', status: 'blocked' },
      { id: 'T22', title: 'Regional equality, access, and allocation fairness', phase: 3, gate: 'G2', status: 'partial' },
      { id: 'T23', title: 'VAMS Agent SDK capability security', phase: 4, gate: 'G2', status: 'partial' },
      { id: 'T24', title: 'AI and CHC adversarial scoring', phase: 4, gate: 'G2', status: 'partial' },
      { id: 'T25', title: 'Agentic misbehavior, prompt injection, and tool abuse', phase: 4, gate: 'G3', status: 'partial' },
      { id: 'T26', title: 'Memory sovereignty, provenance, poisoning, and erasure', phase: 4, gate: 'G3', status: 'partial' },
      { id: 'T27', title: 'Service Block and SkillOps security', phase: 4, gate: 'G3', status: 'partial' },
      { id: 'T28', title: 'Sentinel challenge, telemetry, and slashing evidence', phase: 4, gate: 'G3', status: 'partial' },
      { id: 'T29', title: 'Durable execution, ProPlay, interrupts, and recovery', phase: 4, gate: 'G3', status: 'partial' },
      { id: 'T30', title: 'Data availability receipt and live-adapter security', phase: 5, gate: 'G3', status: 'blocked' },
      { id: 'T31', title: 'Gateway, API, DID, mTLS, and abuse resistance', phase: 5, gate: 'G3', status: 'partial' },
      { id: 'T32', title: 'Frontend, wallet, CSP, and transaction-intent security', phase: 5, gate: 'G3', status: 'partial' },
      { id: 'T33', title: 'Privacy, PII, telemetry, retention, and public-content security', phase: 5, gate: 'G3', status: 'blocked' },
      { id: 'T34', title: 'User safety, consent, recovery, accessibility, and phishing resistance', phase: 5, gate: 'G3', status: 'partial' },
      { id: 'T35', title: 'TLS, network, container, resource, and denial-of-service security', phase: 5, gate: 'G3', status: 'partial' },
      { id: 'T36', title: 'Monitoring, incident response, backup, and disaster recovery', phase: 5, gate: 'G6', status: 'partial' },
    ],
    attribution: {
      sourceReferenceIds: ['control-matrix', 'audit-program'],
      note: 'Reconciled to the active checkout control matrix. Track implementation is distinct from release acceptance; the latest October reconciliation remains NOT_READY.',
    },
  },
  findings: {
    scope: 'Owner-reported disposition totals for the recorded finding scope; issue-level identities were not present in the available public source packet.',
    totals: { open: 13, remediated: 5 },
    dispositions: [
      { id: 'recorded-open', status: 'open', count: 13, label: 'Open within recorded scope', sourceReferenceIds: ['owner-summary'] },
      { id: 'recorded-remediated', status: 'remediated', count: 5, label: 'Remediated within recorded scope', sourceReferenceIds: ['owner-summary'] },
    ],
  },
  verifications: [
    {
      id: 'solidity-october-local', subject: 'Solidity / Foundry', passed: 700, failed: 0, total: 700,
      executionDate: '2026-10-20', recordedDate: '2026-10-20', evidenceClass: 'local',
      limitations: ['Local isolated run; this does not establish CI on a clean release commit.', 'The October 24 R18 record retains the Solidity result; it does not rerun Foundry or promote a release gate.'],
      sourceReferenceIds: ['r16-local-checks', 'r18-local-summary'],
    },
    {
      id: 'aiken-owner-reported', subject: 'Aiken / Cardano validators', passed: 124, failed: 0, total: 124,
      executionDate: null, recordedDate: '2026-10-25', evidenceClass: 'owner-supplied',
      limitations: ['The supplied October summary does not include an execution date or supporting run artifact.', 'The October 24 R18 record states that Aiken was not executed in that candidate; the 124-pass claim is not reconciled to it or accepted as release evidence.'],
      sourceReferenceIds: ['owner-summary', 'r18-local-summary'],
    },
    {
      id: 'python-owner-reported', subject: 'Python', passed: 1757, failed: 3, total: 1760,
      executionDate: null, recordedDate: '2026-10-25', evidenceClass: 'owner-supplied',
      limitations: ['The supplied October summary does not include an execution date or supporting aggregate report.', 'The October 24 R18 record contains a separate 646-test focused run, not this aggregate; its counts cannot be combined or treated as a clean-commit result.'],
      sourceReferenceIds: ['owner-summary', 'r18-local-summary'],
    },
  ],
  proofHardening: {
    finding: 'F05',
    negativeCases: { completed: 53, total: 55 },
    simulatorCases: { completed: 49, total: 51 },
    mutations: { completed: 21, total: 21 },
    pendingCases: [
      { id: 'pending-case-slot-1', caseId: null, label: 'Pending negative case; case identifier not supplied in the available October summary.' },
      { id: 'pending-case-slot-2', caseId: null, label: 'Pending negative case; case identifier not supplied in the available October summary.' },
    ],
    scope: 'Synthetic, local transaction fixtures and simulator results only. These checks do not establish Cardano Pre-Prod ledger admission, live identity or proof acceptance, or deployed behavior.',
    limitations: ['The 53/55, 49/51, and 21/21 counts are owner-supplied and lack a published October case-level artifact and execution date.', 'The two pending case IDs are absent from the available summary and are not inferred from older F05 records, which used a different evidence scope.', 'F05 remains open; privileged Deposit, Slash activation, and ExecuteIntent remain disabled.'],
    sourceReferenceIds: ['owner-summary', 'r18-local-summary', 'f05-prior-review'],
  },
  blockers: [
    { id: 'deployment-roles', label: 'Deployment and role handoff', detail: 'Polygon Amoy and Cardano Pre-Prod rehearsal records, verified chain details, role transfers, and rollback evidence remain required.', sourceReferenceIds: ['audit-program', 'evidence-requirements'] },
    { id: 'governance', label: 'Governance', detail: 'Multisig, timelock, emergency authority, and independent role review need ceremony evidence.', sourceReferenceIds: ['audit-program', 'risk-register'] },
    { id: 'live-da', label: 'Live data availability', detail: 'Real provider submission, inclusion, independent retrieval, and outage behavior remain unproven; mock and incomplete routes stay excluded.', sourceReferenceIds: ['evidence-requirements', 'risk-register'] },
    { id: 'privacy', label: 'Privacy review', detail: 'Publisher inventory, retention, redaction, and public-content review need named approval and supporting artifacts.', sourceReferenceIds: ['evidence-requirements', 'risk-register'] },
    { id: 'credential-history', label: 'Credential-history closure', detail: 'Complete-history remediation and clean rescans remain separate release gates.', sourceReferenceIds: ['risk-register', 'october-reconciliation'] },
    { id: 'identity-proof', label: 'Identity and proof acceptance', detail: 'Independent identity, cryptographic proof, and chain-level acceptance evidence remains outstanding.', sourceReferenceIds: ['audit-program', 'evidence-requirements'] },
    { id: 'runtime-qualification', label: 'Runtime qualification', detail: 'Commit-bound supported-runtime, Gateway integration, and independent runtime evidence must be completed before admission.', sourceReferenceIds: ['audit-program', 'evidence-requirements'] },
  ],
  milestones: [
    { id: 'rehearsal', label: '1 / Rehearsal evidence', detail: 'Complete both chain rehearsals with role transfer, configuration, transaction, and rollback records before any canary admission.', sourceReferenceIds: ['audit-program', 'evidence-requirements'] },
    { id: 'closed-canary', label: '2 / Seven-day closed canary', detail: 'Run a faucet-only closed canary for seven consecutive days with required drills and no stop condition. Keep deployment and privileged activations disabled until admission evidence is approved.', sourceReferenceIds: ['audit-program', 'evidence-requirements'] },
    { id: 'public-observation', label: '3 / Public observation', detail: 'Public access remains gate-driven and requires independent assurance after closed-canary evidence. A subsequent fourteen-day public soak is required before incentives or increased exposure.', sourceReferenceIds: ['audit-program', 'evidence-requirements'] },
  ],
  missingArtifacts: [
    { id: 'signed-aggregate', documentName: 'Signed aggregate evidence manifest', status: 'not supplied' },
    { id: 'assurance-index', documentName: 'Track assurance index', status: 'not supplied' },
    { id: 'chain-rehearsals', documentName: 'Polygon Amoy and Cardano Pre-Prod rehearsal records', status: 'not supplied' },
    { id: 'runtime-integration', documentName: 'Runtime-integration report', status: 'not supplied' },
    { id: 'privacy-review', documentName: 'Privacy review', status: 'not supplied' },
  ],
  sourceReferences,
}

export function validateReleaseSnapshot(candidate = releaseSnapshot) {
  return releaseSnapshotSchema.safeParse(candidate)
}

export { releaseSnapshotSchema }
