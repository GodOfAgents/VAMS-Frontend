// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { ProtocolProvider } from '../features/protocol/ProtocolProvider.jsx'
import { ExplorerClient } from '../lib/api/client.js'
import { EvidencePage } from './console/EvidencePage.jsx'
import { StatusPage } from './status/StatusPage.jsx'

class TestIntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal('IntersectionObserver', TestIntersectionObserver)

const evidenceRecord = {
  id: 'gateway-evidence-1',
  claim: 'Gateway supplied observation',
  state: 'SOURCE_IMPLEMENTED',
  source: 'gateway test fixture',
  verified_at: null,
  detail: 'This is a live Gateway observation.',
}

function gatewayEnvelope(data, provenance = 'LIVE') {
  return {
    data,
    api_version: 'v1',
    environment: 'TESTNET',
    provenance,
    fetched_at: '2026-10-25T12:00:00.000Z',
    source: 'gateway-test-fixture',
    commit_sha: '0123456789abcdef0123456789abcdef01234567',
    evidence_state: 'SOURCE_IMPLEMENTED',
  }
}

function renderPages({ environment, client }) {
  return render(
    <MemoryRouter>
      <ProtocolProvider environment={environment} client={client}>
        <StatusPage />
        <EvidencePage />
      </ProtocolProvider>
    </MemoryRouter>,
  )
}

async function expectRepositorySnapshot() {
    expect(await screen.findByRole('heading', { name: 'Restricted testnet candidate. BLOCKED.' })).toBeInTheDocument()
  expect(screen.getByText('vams-testnet-2026-10-25-r1')).toBeInTheDocument()
  expect(document.querySelector('.release-stat-grid').textContent).toContain('3')
  expect(document.querySelector('.release-stat-grid').textContent).toContain('29')
  expect(document.querySelector('.release-stat-grid').textContent).toContain('4')
  expect(document.querySelector('.release-stat-grid').textContent).toContain('0')
  expect(screen.getByText(/Canary admission: 35 tracks/)).toBeInTheDocument()
}

function responseFor(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  }
}

afterEach(cleanup)

describe('repository snapshot boundary across Gateway states', () => {
  it('shows the same repository snapshot when no Gateway is configured', async () => {
    const environment = { gatewayOrigin: null, environment: 'LOCAL', simulationEnabled: false }
    renderPages({ environment })

    await expectRepositorySnapshot()
    expect(screen.getAllByText('Not configured').length).toBeGreaterThan(0)
    expect((await screen.findAllByText('Gateway not configured')).length).toBeGreaterThan(0)
  })

  it('hides invalid repository evidence while keeping Gateway evidence separate', async () => {
    const environment = { gatewayOrigin: null, environment: 'LOCAL', simulationEnabled: false }
    render(
      <MemoryRouter>
        <ProtocolProvider environment={environment}>
          <EvidencePage snapshotSource={{ schemaVersion: 1 }} />
        </ProtocolProvider>
      </MemoryRouter>,
    )

    expect(screen.getByText('Snapshot unavailable')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Gateway-supplied evidence' })).toBeInTheDocument()
    expect(screen.queryByText('vams-testnet-2026-10-25-r1')).not.toBeInTheDocument()
    expect((await screen.findAllByText('Gateway not configured')).length).toBeGreaterThan(0)
  })

  it('keeps repository readiness separate from successful Gateway records', async () => {
    const meta = gatewayEnvelope({ capabilities: {}, gateway_status: 'OPERATIONAL', release_profile: 'candidate' })
    const records = gatewayEnvelope([evidenceRecord])
    const fetchImpl = vi.fn(async (url) => responseFor(url.endsWith('/meta') ? meta : records))
    const environment = { gatewayOrigin: 'https://gateway.example', environment: 'TESTNET', simulationEnabled: false }
    const client = new ExplorerClient({ origin: environment.gatewayOrigin, fetchImpl })
    renderPages({ environment, client })

    await expectRepositorySnapshot()
    expect(await screen.findByText('Gateway supplied observation')).toBeInTheDocument()
    expect(screen.getAllByText('Available').length).toBeGreaterThan(0)
    expect(screen.getAllByText('OPERATIONAL').length).toBeGreaterThan(0)
  })

  it('keeps repository readiness visible when Gateway requests fail', async () => {
    const fetchImpl = vi.fn(async () => responseFor({ message: 'offline' }, 503))
    const environment = { gatewayOrigin: 'https://gateway.example', environment: 'TESTNET', simulationEnabled: false }
    const client = new ExplorerClient({ origin: environment.gatewayOrigin, fetchImpl })
    renderPages({ environment, client })

    await expectRepositorySnapshot()
    expect((await screen.findAllByText('Gateway unavailable')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Unavailable').length).toBeGreaterThan(0)
  })

  it('keeps repository readiness visible when Gateway envelopes are malformed', async () => {
    const fetchImpl = vi.fn(async () => responseFor({ data: [] }))
    const environment = { gatewayOrigin: 'https://gateway.example', environment: 'TESTNET', simulationEnabled: false }
    const client = new ExplorerClient({ origin: environment.gatewayOrigin, fetchImpl })
    renderPages({ environment, client })

    await expectRepositorySnapshot()
    expect((await screen.findAllByText('Gateway unavailable')).length).toBeGreaterThan(0)
    expect((await screen.findAllByText(/failed schema validation/i)).length).toBeGreaterThan(0)
  })

  it('keeps repository readiness visible when Gateway evidence is empty', async () => {
    const meta = gatewayEnvelope({ capabilities: {}, gateway_status: 'OPERATIONAL', release_profile: 'candidate' })
    const records = gatewayEnvelope([])
    const fetchImpl = vi.fn(async (url) => responseFor(url.endsWith('/meta') ? meta : records))
    const environment = { gatewayOrigin: 'https://gateway.example', environment: 'TESTNET', simulationEnabled: false }
    const client = new ExplorerClient({ origin: environment.gatewayOrigin, fetchImpl })
    renderPages({ environment, client })

    await expectRepositorySnapshot()
    expect(await screen.findByText('The Gateway returned no evidence records. The repository snapshot remains available above.')).toBeInTheDocument()
    expect(screen.getAllByText('Available').length).toBeGreaterThan(0)
  })

  it('keeps repository readiness visible when explicit simulation is enabled', async () => {
    const environment = { gatewayOrigin: null, environment: 'SIMULATION', simulationEnabled: true }
    const client = new ExplorerClient({ simulationEnabled: true })
    renderPages({ environment, client })

    await expectRepositorySnapshot()
    expect((await screen.findAllByText('Simulated')).length).toBeGreaterThan(0)
    await waitFor(() => expect(screen.getByText(/explicit-local-simulation-fixture/)).toBeInTheDocument())
  })
})
