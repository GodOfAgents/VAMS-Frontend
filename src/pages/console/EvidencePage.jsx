import { useEffect } from 'react'
import { ArrowLeft, ShieldAlert } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { ClaimStatus } from '../../components/ui/ClaimStatus.jsx'
import { DataBoundary, Provenance } from '../../components/ui/DataBoundary.jsx'
import { PageHeader } from '../../components/ui/PageHeader.jsx'
import { StatusBadge } from '../../components/ui/StatusBadge.jsx'
import { releaseSnapshot, validateReleaseSnapshot } from '../../data/releaseSnapshot.js'
import { useProtocol } from '../../features/protocol/ProtocolProvider.jsx'
import { getGatewayAvailability } from '../../features/protocol/gatewayAvailability.js'
import { useResource } from '../../features/protocol/useResource.js'
import '../status/releaseSnapshot.css'

function SnapshotUnavailable() {
  return (
    <div className="release-snapshot-unavailable" role="alert">
      <ShieldAlert aria-hidden="true" />
      <div><strong>Snapshot unavailable</strong><p>Repository readiness is hidden because the reviewed snapshot did not pass validation.</p></div>
    </div>
  )
}

function SourceReferences({ ids, references }) {
  const selected = references.filter((reference) => ids.includes(reference.id))
  return (
    <ul className="evidence-source-list" aria-label="Supporting source records">
      {selected.map((reference) => (
        <li key={reference.id}>
          <strong>{reference.documentName}</strong>
          <span>{reference.published && reference.publicUrl ? <a href={reference.publicUrl} target="_blank" rel="noreferrer">Open published record</a> : 'Supporting artifact not published.'}</span>
          <code>SHA-256: {reference.digest || 'Not supplied'}</code>
        </li>
      ))}
    </ul>
  )
}

function SnapshotEvidence({ snapshot }) {
  const location = useLocation()
  const { identity, profile, readiness, findings, verifications, proofHardening, blockers, milestones, missingArtifacts, sourceReferences } = snapshot

  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1))
    const disclosure = id ? document.getElementById(id) : null
    if (disclosure instanceof HTMLDetailsElement) disclosure.open = true
  }, [location.hash])

  return (
    <>
      <PageHeader eyebrow="Repository snapshot · BLOCKED" title="Evidence center" description="One reviewed October snapshot backs status and evidence. Gateway observations are shown in a separate section and cannot replace repository readiness." />
      <div className="evidence-snapshot-intro" aria-labelledby="snapshot-identity-title">
        <h2 id="snapshot-identity-title">{identity.id}</h2>
        <div className="release-count-row" aria-label="Shared snapshot readiness totals">
          <div><strong>{readiness.totals.implemented}</strong><span>implemented</span></div>
          <div><strong>{readiness.totals.partial}</strong><span>partial</span></div>
          <div><strong>{readiness.totals.blocked}</strong><span>blocked</span></div>
          <div><strong>{readiness.totals.verified}</strong><span>verified</span></div>
        </div>
        <dl className="evidence-snapshot-intro__meta">
          <div><dt>Profile</dt><dd>{profile.label} · {profile.assetPolicy}</dd></div>
          <div><dt>Networks</dt><dd>{profile.networks.join(' · ')}</dd></div>
          <div><dt>Evidence cutoff</dt><dd>{identity.evidenceCutoffDate}</dd></div>
          <div><dt>Editorial review</dt><dd>{identity.editorialReviewDate}</dd></div>
          <div><dt>Source base commit</dt><dd>{identity.baseCommit}</dd></div>
          <div><dt>Frontend base commit</dt><dd>{identity.frontendBaseCommit}</dd></div>
        </dl>
        <p className="evidence-scope-note">{identity.dirtyTreeDisclosure}</p>
      </div>

      <Link className="evidence-return-link" to="/status"><ArrowLeft aria-hidden="true" size={15} /> Return to status</Link>

      <details className="evidence-disclosure" id="control-tracks">
        <summary><span className="evidence-disclosure__title"><strong>Control tracks · {readiness.totals.total}</strong><span>Canary admission: {readiness.canaryAdmissionTrackCount} tracks · Public readiness: all {readiness.publicReadinessTrackCount}</span></span></summary>
        <div className="evidence-disclosure__content">
          <p className="evidence-scope-note">Track implementation is separate from release acceptance. The active checkout control matrix records three implemented, twenty-nine partial, four blocked, and zero verified tracks.</p>
          <div className="evidence-track-grid">
            {readiness.tracks.map((track) => (
              <article className="evidence-track" key={track.id}>
                <span className="evidence-track__id">{track.id}</span>
                <span className="evidence-track__title">{track.title}</span>
                <span className="evidence-track__gate">Phase {track.phase} · {track.gate}</span>
                <StatusBadge state={track.status} />
              </article>
            ))}
          </div>
          <SourceReferences ids={readiness.attribution.sourceReferenceIds} references={sourceReferences} />
          <p className="evidence-scope-note">{readiness.attribution.note}</p>
        </div>
      </details>

      <details className="evidence-disclosure" id="finding-details">
        <summary><span className="evidence-disclosure__title"><strong>Finding dispositions · {findings.totals.open} open / {findings.totals.remediated} remediated</strong><span>Counts apply only to the recorded scope.</span></span></summary>
        <div className="evidence-disclosure__content">
          <div className="evidence-finding-list">
            {findings.dispositions.map((finding) => (
              <article key={finding.id}><strong>{finding.count}</strong><span>{finding.label}</span><p>Disposition: {finding.status}. Issue-level IDs and descriptions were not in the available public source packet.</p><SourceReferences ids={finding.sourceReferenceIds} references={sourceReferences} /></article>
            ))}
          </div>
          <p className="evidence-scope-note">{findings.scope}</p>
        </div>
      </details>

      <details className="evidence-disclosure" id="verification-details">
        <summary><span className="evidence-disclosure__title"><strong>Dated verification and proof-hardening</strong><span>Local runs, owner-supplied counts, dates, and limitations stay distinct.</span></span></summary>
        <div className="evidence-disclosure__content">
          <div className="evidence-claim-list">
            {verifications.map((result) => (
              <article className="evidence-claim" key={result.id}>
                <h3>{result.subject}</h3>
                <div className="evidence-claim__result"><strong>{result.passed.toLocaleString()} passed · {result.failed.toLocaleString()} failed</strong><span>{result.executionDate ? `Executed ${result.executionDate}` : `Execution date not established · recorded ${result.recordedDate}`}</span></div>
                <p>Attribution class: {result.evidenceClass === 'local' ? 'local recorded run' : 'owner-supplied, not independently bound to a run artifact'}.</p>
                {result.limitations.map((limitation) => <p key={limitation}>{limitation}</p>)}
                <SourceReferences ids={result.sourceReferenceIds} references={sourceReferences} />
              </article>
            ))}
          </div>
          <article className="evidence-claim">
            <h3>{proofHardening.finding} · synthetic proof-hardening scope</h3>
            <div className="evidence-claim__result"><strong>{proofHardening.negativeCases.completed}/{proofHardening.negativeCases.total} negative cases · {proofHardening.simulatorCases.completed}/{proofHardening.simulatorCases.total} simulator cases · {proofHardening.mutations.completed}/{proofHardening.mutations.total} mutations</strong><span>Owner-supplied October summary · run date not supplied</span></div>
            <p>{proofHardening.scope}</p>
            <ul className="evidence-pending-cases" aria-label="Two pending negative cases">
              {proofHardening.pendingCases.map((pending) => <li key={pending.id}>{pending.caseId || 'Case ID unavailable'} — {pending.label}</li>)}
            </ul>
            {proofHardening.limitations.map((limitation) => <p key={limitation}>{limitation}</p>)}
            <SourceReferences ids={proofHardening.sourceReferenceIds} references={sourceReferences} />
          </article>
        </div>
      </details>

      <details className="evidence-disclosure" id="missing-artifacts">
        <summary><span className="evidence-disclosure__title"><strong>Missing release artifacts · {missingArtifacts.length}</strong><span>Required records are not supplied in this snapshot.</span></span></summary>
        <div className="evidence-disclosure__content">
          <ul className="evidence-artifact-list">
            {missingArtifacts.map((artifact) => <li key={artifact.id}><strong>{artifact.documentName}</strong><span>Not supplied · digest unavailable · supporting artifact not published.</span></li>)}
          </ul>
          <h3>Remaining gates</h3>
          <ul className="release-compact-list">{blockers.map((blocker) => <li key={blocker.id}><strong>{blocker.label}</strong><span>{blocker.detail}</span></li>)}</ul>
          <h3>Milestones</h3>
          <ol className="release-milestone-list">{milestones.map((milestone) => <li key={milestone.id}><span>{milestone.label}</span><p>{milestone.detail}</p></li>)}</ol>
        </div>
      </details>

      <details className="evidence-disclosure" id="source-digests">
        <summary><span className="evidence-disclosure__title"><strong>Snapshot sources and digests</strong><span>Unpublished support is identified by document name and digest where available.</span></span></summary>
        <div className="evidence-disclosure__content">
          <ul className="evidence-source-list">
            {sourceReferences.map((reference) => (
              <li key={reference.id}>
                <strong>{reference.documentName}</strong>
                <span>{reference.published && reference.publicUrl ? <a href={reference.publicUrl} target="_blank" rel="noreferrer">Open published record</a> : 'Supporting artifact not published.'}</span>
                <code>SHA-256: {reference.digest || 'Not supplied'}</code>
              </li>
            ))}
          </ul>
          <p className="evidence-scope-note">Source digests identify reviewed local records. They do not prove that a local observation was run against a clean release commit.</p>
        </div>
      </details>

    </>
  )
}

function GatewayEvidence() {
  const { environment, load } = useProtocol()
  const meta = useResource('meta')
  const resource = useResource('evidence')
  const gateway = getGatewayAvailability(environment, meta)
  const errorTitle = gateway.label === 'Not configured' ? 'Gateway not configured' : gateway.label === 'Simulated' ? 'Simulated evidence unavailable' : 'Gateway unavailable'

  return (
    <section className="release-section evidence-gateway-section" id="gateway-evidence" aria-labelledby="gateway-evidence-title">
      <div className="release-section__heading"><p className="eyebrow">Separate live or simulated observation</p><h2 id="gateway-evidence-title">Gateway-supplied evidence</h2><p>Gateway responses are displayed with their existing schema and provenance. They never update, hide, or replace the repository snapshot above.</p></div>
      <div className="evidence-gateway-state"><StatusBadge state={gateway.state} label={gateway.label} title={gateway.detail} /><p>{gateway.detail}</p></div>
      {gateway.reportedStatus && <p className="evidence-scope-note">Gateway-reported status: <strong>{gateway.reportedStatus}</strong></p>}
      <DataBoundary resource={resource} onRetry={() => load('evidence')} errorTitle={errorTitle} emptyMessage="The Gateway returned no evidence records. The repository snapshot remains available above.">
        {(records, envelope) => (
          <>
            <div className="claim-grid">{records.map((record) => <ClaimStatus key={record.id} claim={record.claim} state={record.state} lastVerified={record.verified_at ? new Date(record.verified_at).toLocaleString() : null} source={record.source} detail={record.detail} />)}</div>
            <Provenance envelope={envelope} />
          </>
        )}
      </DataBoundary>
    </section>
  )
}

export function EvidencePage({ snapshotSource = releaseSnapshot }) {
  const parsed = validateReleaseSnapshot(snapshotSource)
  return (
    <>
      {parsed.success ? <SnapshotEvidence snapshot={parsed.data} /> : <SnapshotUnavailable />}
      <GatewayEvidence />
    </>
  )
}
