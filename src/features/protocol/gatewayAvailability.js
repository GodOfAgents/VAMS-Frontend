export function getGatewayAvailability(environment, resource) {
  if (environment.simulationEnabled) {
    return {
      label: 'Simulated',
      state: 'SIMULATED',
      reportedStatus: resource?.result?.data?.gateway_status || null,
      detail: 'Gateway data is replaced by the explicitly enabled local simulation.',
    }
  }

  if (!environment.gatewayOrigin) {
    return { label: 'Not configured', state: 'UNKNOWN', reportedStatus: null, detail: 'No Gateway origin is configured.' }
  }

  if (resource?.error || (!resource?.loading && !resource?.result)) {
    return { label: 'Unavailable', state: 'OFFLINE', reportedStatus: null, detail: 'The configured Gateway did not return a valid response.' }
  }

  if (resource?.loading || !resource) {
    return { label: 'Checking', state: 'UNKNOWN', reportedStatus: null, detail: 'Waiting for a Gateway response.' }
  }

  const reportedStatus = resource.result?.data?.gateway_status
  if (typeof reportedStatus !== 'string' || reportedStatus.length === 0) {
    return { label: 'Unavailable', state: 'OFFLINE', reportedStatus: null, detail: 'The configured Gateway returned a response without a valid status.' }
  }
  return {
    label: 'Available',
    state: 'AVAILABLE',
    reportedStatus,
    detail: `Gateway response received; reported status: ${reportedStatus}.`,
  }
}
