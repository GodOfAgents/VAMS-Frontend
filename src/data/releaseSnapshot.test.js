import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { releaseSnapshot, validateReleaseSnapshot } from './releaseSnapshot.js'
import { StatusPage } from '../pages/status/StatusPage.jsx'

const copySnapshot = () => structuredClone(releaseSnapshot)

describe('release snapshot', () => {
  it('validates the reviewed totals, all tracks, and dated attributions', () => {
    const result = validateReleaseSnapshot()

    expect(result.success).toBe(true)
    expect(result.data.readiness.tracks).toHaveLength(36)
    expect(result.data.readiness.totals).toEqual({ implemented: 3, partial: 29, blocked: 4, verified: 0, total: 36 })
    expect(result.data.findings.totals).toEqual({ open: 13, remediated: 5 })
    expect(result.data.verifications.every(({ sourceReferenceIds }) => sourceReferenceIds.length > 0)).toBe(true)
    expect(result.data.verifications.map(({ subject, passed, failed, executionDate, evidenceClass }) => ({
      subject, passed, failed, executionDate, evidenceClass,
    }))).toEqual([
      { subject: 'Solidity / Foundry', passed: 700, failed: 0, executionDate: '2026-10-20', evidenceClass: 'local' },
      { subject: 'Aiken / Cardano validators', passed: 124, failed: 0, executionDate: null, evidenceClass: 'owner-supplied' },
      { subject: 'Python', passed: 1757, failed: 3, executionDate: null, evidenceClass: 'owner-supplied' },
    ])
    expect(result.data.proofHardening.pendingCases.every(({ caseId }) => caseId === null)).toBe(true)
  })

  it('rejects duplicate IDs and mismatched readiness or finding aggregates', () => {
    const duplicate = copySnapshot()
    duplicate.readiness.tracks[1].id = duplicate.readiness.tracks[0].id
    expect(validateReleaseSnapshot(duplicate).success).toBe(false)

    const mismatchedReadiness = copySnapshot()
    mismatchedReadiness.readiness.totals.partial += 1
    expect(validateReleaseSnapshot(mismatchedReadiness).success).toBe(false)

    const mismatchedFindings = copySnapshot()
    mismatchedFindings.findings.totals.open += 1
    expect(validateReleaseSnapshot(mismatchedFindings).success).toBe(false)
  })

  it('rejects impossible dates and records beyond the evidence cutoff', () => {
    const impossibleDate = copySnapshot()
    impossibleDate.identity.editorialReviewDate = '2026-02-30'
    expect(validateReleaseSnapshot(impossibleDate).success).toBe(false)

    const afterCutoff = copySnapshot()
    afterCutoff.verifications[0].recordedDate = '2026-10-26'
    expect(validateReleaseSnapshot(afterCutoff).success).toBe(false)

    const recordBeforeExecution = copySnapshot()
    recordBeforeExecution.verifications[0].recordedDate = '2026-10-19'
    expect(validateReleaseSnapshot(recordBeforeExecution).success).toBe(false)
  })

  it('rejects verification claims without known source attribution', () => {
    const candidate = copySnapshot()
    candidate.verifications[0].sourceReferenceIds = ['unknown-source']
    expect(validateReleaseSnapshot(candidate).success).toBe(false)
  })

  it('rejects impossible proof-hardening counts', () => {
    const candidate = copySnapshot()
    candidate.proofHardening.mutations.completed = 22
    expect(validateReleaseSnapshot(candidate).success).toBe(false)
  })

  it('cannot turn into a positive release state', () => {
    const candidate = copySnapshot()
    candidate.profile.releaseState = 'READY'
    expect(validateReleaseSnapshot(candidate).success).toBe(false)
  })

  it('shows Snapshot unavailable instead of readiness when validation fails', () => {
    const markup = renderToStaticMarkup(createElement(StatusPage, { snapshotSource: { schemaVersion: 1 } }))
    expect(markup).toContain('Snapshot unavailable')
    expect(markup).not.toContain('3Implemented')
  })
})
