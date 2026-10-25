import { Activity, ArrowRight, CalendarDays, FileCheck2, ShieldAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/ui/PageHeader.jsx'
import { StatusBadge } from '../../components/ui/StatusBadge.jsx'
import { releaseSnapshot, validateReleaseSnapshot } from '../../data/releaseSnapshot.js'
import { useProtocol } from '../../features/protocol/ProtocolProvider.jsx'
import { getGatewayAvailability } from '../../features/protocol/gatewayAvailability.js'
import { useResource } from '../../features/protocol/useResource.js'
import './releaseSnapshot.css'

function SnapshotUnavailable() {
  return (
    <div className="release-snapshot-unavailable" role="alert">
      <ShieldAlert aria-hidden="true" />
      <div><strong>Snapshot unavailable</strong><p>Repository readiness is hidden because the reviewed snapshot did not pass validation.</p></div>
    </div>
  )
}

function SnapshotContent({ snapshot }) {
  const { environment } = useProtocol()
  const meta = useResource('meta')
  const gateway = getGatewayAvailability(environment, meta)
  const { identity, profile, readiness, findings, verifications, proofHardening, blockers, milestones } = snapshot

  return (
    <div className="release-snapshot-page">
      <PageHeader
        eyebrow={`Reviewed repository snapshot · ${identity.id}`}
        title="Restricted testnet candidate. BLOCKED."
        description={`${profile.networks.join(' and ')} are restricted to faucet-only use. No public release or live deployment is claimed.`}
      />

      <section className="release-summary" aria-labelledby="release-summary-title">
        <div className="release-summary__state">
          <StatusBadge state="BLOCKED" />
          <div><h2 id="release-summary-title">Release summary</h2><p>Evidence cutoff {identity.evidenceCutoffDate} · Editorial review {identity.editorialReviewDate}</p></div>
        </div>
        <div className="release-summary__profile"><span>Profile</span><strong>{profile.label}</strong><span>Networks</span><strong>{profile.networks.join(' · ')}</strong><span>Asset policy</span><strong>Faucet-only</strong></div>
      </section>

      <section className="release-section" aria-labelledby="readiness-title">
        <div className="release-section__heading"><p className="eyebrow">Implementation is not acceptance</p><h2 id="readiness-title">Readiness totals</h2><p>Control-track implementation describes source maturity. Release acceptance requires clean-commit evidence, independent review, deployment records, and the applicable gates.</p></div>
        <div className="release-stat-grid" aria-label="Control-track readiness totals">
          {[
            ['Implemented', readiness.totals.implemented],
            ['Partial', readiness.totals.partial],
            ['Blocked', readiness.totals.blocked],
            ['Verified', readiness.totals.verified],
          ].map(([label, value]) => <div className="release-stat" key={label}><strong>{value}</strong><span>{label}</span></div>)}
        </div>
        <p className="release-inline-note">{readiness.totals.total} tracks · canary admission applies to {readiness.canaryAdmissionTrackCount}; public readiness applies to all {readiness.publicReadinessTrackCount}.</p>
      </section>

      <section className="release-section" aria-labelledby="finding-summary-title">
        <div className="release-section__heading"><p className="eyebrow">Recorded scope</p><h2 id="finding-summary-title">Finding summary</h2></div>
        <div className="release-count-row"><div><strong>{findings.totals.open}</strong><span>open</span></div><div><strong>{findings.totals.remediated}</strong><span>remediated</span></div></div>
        <p className="release-inline-note">{findings.scope}</p>
        <Link className="release-link" to="/evidence#finding-details">Review finding dispositions <ArrowRight aria-hidden="true" size={15} /></Link>
      </section>

      <section className="release-section" aria-labelledby="verification-summary-title">
        <div className="release-section__heading"><p className="eyebrow">Local records are not release acceptance</p><h2 id="verification-summary-title">Dated verification</h2></div>
        <div className="release-verification-list">
          {verifications.map((result) => (
            <article className="release-verification" key={result.id}>
              <div className="release-verification__top"><h3>{result.subject}</h3><span>{result.executionDate ? `Executed ${result.executionDate}` : 'Execution date not established'}</span></div>
              <p><strong>{result.passed.toLocaleString()} passed</strong>{result.failed > 0 && <> · <strong>{result.failed.toLocaleString()} failed</strong></>} <span className="release-muted">({result.evidenceClass === 'local' ? 'local recorded run' : 'owner-supplied summary'})</span></p>
              {result.limitations.map((limitation) => <p className="release-muted" key={limitation}>{limitation}</p>)}
            </article>
          ))}
        </div>
        <Link className="release-link" to="/evidence#verification-details">Review verification sources and limits <ArrowRight aria-hidden="true" size={15} /></Link>
      </section>

      <section className="release-section" aria-labelledby="proof-summary-title">
        <div className="release-section__heading"><p className="eyebrow">Synthetic local scope</p><h2 id="proof-summary-title">Proof-hardening progress · {proofHardening.finding}</h2><p>These counts describe fixture and simulator work. They do not establish ledger admission, identity or proof acceptance, or deployed behavior.</p></div>
        <div className="release-proof-grid">
          <div><strong>{proofHardening.negativeCases.completed}/{proofHardening.negativeCases.total}</strong><span>negative cases</span></div>
          <div><strong>{proofHardening.simulatorCases.completed}/{proofHardening.simulatorCases.total}</strong><span>simulator cases</span></div>
          <div><strong>{proofHardening.mutations.completed}/{proofHardening.mutations.total}</strong><span>mutations</span></div>
        </div>
        <p className="release-inline-note">Two negative cases remain pending. Their case IDs are not present in the available October summary.</p>
        <Link className="release-link" to="/evidence#verification-details">Inspect F05 scope and pending cases <ArrowRight aria-hidden="true" size={15} /></Link>
      </section>

      <section className="release-section" aria-labelledby="blockers-title">
        <div className="release-section__heading"><p className="eyebrow">Release gates</p><h2 id="blockers-title">Remaining blockers</h2></div>
        <ul className="release-compact-list">{blockers.map((blocker) => <li key={blocker.id}><strong>{blocker.label}</strong><span>{blocker.detail}</span></li>)}</ul>
        <Link className="release-link" to="/evidence#missing-artifacts">Review missing artifacts <ArrowRight aria-hidden="true" size={15} /></Link>
      </section>

      <section className="release-section" aria-labelledby="milestones-title">
        <div className="release-section__heading"><p className="eyebrow">Gate-driven sequence</p><h2 id="milestones-title">Release milestones</h2></div>
        <ol className="release-milestone-list">{milestones.map((milestone) => <li key={milestone.id}><span>{milestone.label}</span><p>{milestone.detail}</p></li>)}</ol>
        <p className="release-inline-note">Deployment and privileged activations remain disabled. There is no estimated launch date.</p>
      </section>

      <section className="release-section release-operations" aria-labelledby="operations-title">
        <div className="release-section__heading"><p className="eyebrow">Separate from readiness</p><h2 id="operations-title">Operational observations</h2><p>These describe this page and its configured Gateway connection only; they do not change repository readiness.</p></div>
        <div className="release-observation-list">
          <div><Activity aria-hidden="true" /><span>Gateway</span><StatusBadge state={gateway.state} label={gateway.label} title={gateway.detail} /></div>
          <div><CalendarDays aria-hidden="true" /><span>Gateway-reported status</span><strong>{gateway.reportedStatus || 'No successful response'}</strong></div>
          <div><FileCheck2 aria-hidden="true" /><span>Frontend</span><strong>Current page reachable</strong></div>
          <div><ShieldAlert aria-hidden="true" /><span>Deployment observation</span><strong>Not observed here</strong></div>
        </div>
        <p className="release-inline-note">{gateway.detail} A successful Gateway response is an operational observation, not release verification.</p>
        <Link className="release-link" to="/evidence#gateway-evidence">View Gateway-supplied evidence separately <ArrowRight aria-hidden="true" size={15} /></Link>
      </section>

      <footer className="release-snapshot-footer">
        <p>Snapshot based on {readiness.totals.total} repository control tracks. Local evidence and working-tree observations do not certify a clean release commit.</p>
        <Link to="/evidence">Open the full evidence record <ArrowRight aria-hidden="true" size={15} /></Link>
      </footer>
    </div>
  )
}

export function StatusPage({ snapshotSource = releaseSnapshot }) {
  const parsed = validateReleaseSnapshot(snapshotSource)
  if (!parsed.success) return <div className="release-snapshot-page"><SnapshotUnavailable /></div>
  return <SnapshotContent snapshot={parsed.data} />
}
