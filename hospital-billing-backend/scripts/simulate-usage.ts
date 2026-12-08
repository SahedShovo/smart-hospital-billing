import 'dotenv/config';

type UsageEvent = {
  eventId: string;
  resourceId: number;
  patientId: number;
  startedAt: string;
  endedAt: string;
};

async function sendEvent(baseUrl: string, apiKey: string, label: string, event: UsageEvent) {
  const response = await fetch(`${baseUrl.replace(/\/$/, '')}/usage/events`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
    },
    body: JSON.stringify(event),
  });
  const responseBody = await response.text();
  process.stdout.write(`${label}: HTTP ${response.status} ${responseBody}\n`);
}

async function simulateUsage() {
  const apiKey = process.env.USAGE_API_KEY?.trim();
  if (!apiKey) throw new Error('USAGE_API_KEY is required');
  const baseUrl = process.env.USAGE_API_BASE_URL?.trim() || 'http://localhost:4002';
  const resourceId = Number(process.env.USAGE_SIMULATOR_RESOURCE_ID);
  const patientId = Number(process.env.USAGE_SIMULATOR_PATIENT_ID);
  if (!Number.isInteger(resourceId) || resourceId < 1 || !Number.isInteger(patientId) || patientId < 1) {
    throw new Error('Set valid USAGE_SIMULATOR_RESOURCE_ID and USAGE_SIMULATOR_PATIENT_ID values');
  }

  const endedAt = new Date();
  const startedAt = new Date(endedAt.getTime() - 60 * 60 * 1000);
  const validEvent: UsageEvent = {
    eventId: `usage-demo-${Date.now()}`,
    resourceId,
    patientId,
    startedAt: startedAt.toISOString(),
    endedAt: endedAt.toISOString(),
  };
  await sendEvent(baseUrl, apiKey, 'Valid event', validEvent);
  await sendEvent(baseUrl, apiKey, 'Replayed duplicate', validEvent);
  await sendEvent(baseUrl, apiKey, 'Invalid event', {
    ...validEvent,
    eventId: `${validEvent.eventId}-invalid`,
    resourceId: -1,
  });
}

simulateUsage().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown simulator error';
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
