import { randomUUID } from 'node:crypto';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { and, eq, inArray } from 'drizzle-orm';
import { Gender } from '../src/common/enums/gender.enum';
import { patients, resources, usageEvents, users } from '../src/database/schema';
import { CreateUsageEventDto } from '../src/modules/usage/dto/create-usage-event.dto';
import { UsageService } from '../src/modules/usage/usage.service';
import { createTestDatabase } from './helpers/test-database-safety';

describe('Usage event intake integration', () => {
  const { db, pool } = createTestDatabase();
  const usageService = new UsageService(db);
  const runId = randomUUID();
  const testEventIds: string[] = [];
  let testUserId: number;
  let testPatientId: number;
  let testResourceId: number;

  function createEvent(eventId = `usage-test-${randomUUID()}`) {
    const endedAt = new Date();
    return {
      eventId,
      resourceId: testResourceId,
      patientId: testPatientId,
      startedAt: new Date(endedAt.getTime() - 60 * 60 * 1000).toISOString(),
      endedAt: endedAt.toISOString(),
    };
  }

  beforeAll(async () => {
    const [user] = await db.insert(users).values({
      username: `usage-test-${runId}`,
      passwordHash: 'test-only-not-a-login-password',
      fullName: 'Usage Test User',
      role: 'ADMIN',
    }).returning({ id: users.id });
    testUserId = user.id;

    const [patient] = await db.insert(patients).values({
      patientCode: `P-${String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0')}`,
      name: 'Usage Test Patient',
      age: '1',
      gender: Gender.OTHER,
      phone: 'test-only',
      address: 'test-only',
      refer: '',
      createdBy: testUserId,
    }).returning({ id: patients.id });
    testPatientId = patient.id;

    const [resource] = await db.insert(resources).values({
      name: `Usage Test Resource ${runId}`,
      type: 'EQUIPMENT',
      hourlyRate: '10.00',
      active: true,
    }).returning({ id: resources.id });
    testResourceId = resource.id;
  }, 120_000);

  afterAll(async () => {
    try {
      if (testEventIds.length) {
        await db.delete(usageEvents).where(inArray(usageEvents.eventId, testEventIds));
      }
      if (testPatientId) await db.delete(patients).where(eq(patients.id, testPatientId));
      if (testResourceId) await db.delete(resources).where(eq(resources.id, testResourceId));
      if (testUserId) await db.delete(users).where(eq(users.id, testUserId));
    } finally {
      await pool.end();
    }
  }, 120_000);

  it('creates a pending DRAFT for an active resource and existing patient', async () => {
    const event = createEvent();
    testEventIds.push(event.eventId);

    const created = await usageService.receiveEvent(event);
    expect(created.eventId).toBe(event.eventId);
    expect(created.resourceId).toBe(testResourceId);
    expect(created.patientId).toBe(testPatientId);
    expect(created.status).toBe('DRAFT');
    expect(new Date(created.startedAt).toISOString()).toBe(event.startedAt);
    expect(new Date(created.endedAt).toISOString()).toBe(event.endedAt);
  }, 120_000);

  it('accepts only one of concurrent submissions with the same eventId', async () => {
    const event = createEvent();
    testEventIds.push(event.eventId);
    const results = await Promise.allSettled([
      usageService.receiveEvent(event),
      usageService.receiveEvent(event),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((result) => result.status === 'rejected');
    expect(rejected?.status).toBe('rejected');
    if (rejected?.status === 'rejected') {
      expect(rejected.reason.getStatus()).toBe(409);
    }

    const rows = await db.select().from(usageEvents)
      .where(and(eq(usageEvents.eventId, event.eventId), eq(usageEvents.status, 'DRAFT')));
    expect(rows).toHaveLength(1);
  }, 120_000);

  it('rejects inactive resources, unknown patients, and non-positive time ranges', async () => {
    const [inactiveResource] = await db.insert(resources).values({
      name: `Inactive Usage Resource ${runId}`,
      type: 'EQUIPMENT',
      hourlyRate: '10.00',
      active: false,
    }).returning({ id: resources.id });
    try {
      await expect(usageService.receiveEvent({
        ...createEvent(),
        resourceId: inactiveResource.id,
      })).rejects.toThrow(/সক্রিয় রিসোর্স/);
      await expect(usageService.receiveEvent({
        ...createEvent(),
        patientId: -1,
      })).rejects.toThrow(/রোগী পাওয়া যায়নি/);
      const invalidRange = createEvent();
      await expect(usageService.receiveEvent({
        ...invalidRange,
        startedAt: invalidRange.endedAt,
      })).rejects.toThrow(/শেষ সময় শুরুর সময়ের পরে/);
    } finally {
      await db.delete(resources).where(eq(resources.id, inactiveResource.id));
    }
  }, 120_000);

  it('validates the simulator payload fields', async () => {
    const invalidDto = plainToInstance(CreateUsageEventDto, {
      eventId: '',
      resourceId: -1,
      patientId: 'not-an-id',
      startedAt: 'not-a-date',
      endedAt: 'not-a-date',
    });
    const errors = await validate(invalidDto);
    expect(errors.map((error) => error.property)).toEqual(expect.arrayContaining([
      'eventId', 'resourceId', 'patientId', 'startedAt', 'endedAt',
    ]));
  });
});
