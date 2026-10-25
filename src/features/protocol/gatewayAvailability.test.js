import { describe, expect, it } from 'vitest'
import { getGatewayAvailability } from './gatewayAvailability.js'

describe('Gateway availability labels', () => {
  it('distinguishes an unconfigured Gateway from an unavailable configured Gateway', () => {
    expect(getGatewayAvailability({ gatewayOrigin: null, simulationEnabled: false }).label).toBe('Not configured')
    expect(getGatewayAvailability(
      { gatewayOrigin: 'https://gateway.example', simulationEnabled: false },
      { loading: false, result: null, error: new Error('offline') },
    ).label).toBe('Unavailable')
  })

  it('marks malformed and successful responses consistently', () => {
    const environment = { gatewayOrigin: 'https://gateway.example', simulationEnabled: false }
    expect(getGatewayAvailability(environment, { loading: false, result: { data: {} }, error: null }).label).toBe('Unavailable')
    expect(getGatewayAvailability(environment, { loading: false, result: { data: { gateway_status: 'OPERATIONAL' } }, error: null })).toMatchObject({
      label: 'Available',
      reportedStatus: 'OPERATIONAL',
    })
  })

  it('labels simulation only when explicitly enabled', () => {
    expect(getGatewayAvailability(
      { gatewayOrigin: null, simulationEnabled: true },
      { result: { data: { gateway_status: 'SIMULATED' } } },
    )).toMatchObject({ label: 'Simulated', reportedStatus: 'SIMULATED' })
  })
})
