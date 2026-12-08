import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { AuditAction } from '../src/common/enums/audit-action.enum';
import { Gender } from '../src/common/enums/gender.enum';
import { auditLogs, expenses, patients, users } from '../src/database/schema';
import { AuditLogService } from '../src/modules/audit-log/audit-log.service';
import { ExpenseService } from '../src/modules/expense/expense.service';
import { PatientService } from '../src/modules/patient/patient.service';
import { createTestDatabase } from './helpers/test-database-safety';

describe('Audit hash chain integration', () => {
  const { db, pool } = createTestDatabase();
  const auditLogService = new AuditLogService(db);
  let userId: number;

  async function appendTestRecord(action: AuditAction, newValue: unknown) {
    await db.transaction((tx: any) => auditLogService.log(tx, {
      userId,
      action,
      tableName: 'audit_chain_test',
      recordId: null,
      newValue,
    }));
  }

  beforeAll(async () => {
    const [user] = await db.insert(users).values({
      username: `audit-chain-${randomUUID()}`,
      passwordHash: 'test-only-not-a-login-password',
      fullName: 'Audit Chain Test',
      role: 'RECEPTIONIST',
    }).returning({ id: users.id });
    userId = user.id;
  }, 120_000);

  afterAll(async () => {
    // Hash-linked audit entries are append-only; keep this fixture in the disposable test DB.
    await pool.end();
  }, 120_000);

  it('serializes concurrent appends and links each hash to the prior record', async () => {
    const legacyBefore = await db
      .select({ id: auditLogs.id })
      .from(auditLogs)
      .where(isNull(auditLogs.hash));

    await Promise.all(Array.from({ length: 20 }, (_, index) =>
      appendTestRecord(AuditAction.INSERT, { index, label: 'parallel append' }),
    ));

    const records = await db
      .select()
      .from(auditLogs)
      .orderBy(asc(auditLogs.id));
    const testRecords = records.filter((record: any) =>
      record.userId === userId && record.newValue?.label === 'parallel append',
    );
    expect(testRecords).toHaveLength(20);
    const hashedRecords = records.filter((record: any) => record.hash !== null);
    expect(hashedRecords[0]?.previousHash ?? null).toBeNull();
    for (let index = 1; index < hashedRecords.length; index += 1) {
      expect(hashedRecords[index].previousHash).toBe(hashedRecords[index - 1].hash);
    }

    const verification = await auditLogService.verify();
    expect(verification.valid).toBe(true);
    expect(verification.firstBrokenRecord).toBeNull();
    expect(verification.legacyCount).toBe(legacyBefore.length);
  }, 120_000);

  it('counts legacy entries separately before the hash chain begins', async () => {
    const legacyOnlyDb = {
      select: () => ({
        from: () => ({
          orderBy: async () => [{ hash: null }],
        }),
      }),
    };
    const result = await new AuditLogService(legacyOnlyDb as never).verify();
    expect(result).toEqual({ valid: true, firstBrokenRecord: null, legacyCount: 1 });
  });

  it('rolls back the business write and audit append together without a chain gap', async () => {
    const [userBefore] = await db.select().from(users).where(eq(users.id, userId));

    await expect(db.transaction(async (tx: any) => {
      await tx.update(users).set({ fullName: 'Must Roll Back' }).where(eq(users.id, userId));
      await auditLogService.log(tx, {
        userId,
        action: AuditAction.UPDATE,
        tableName: 'users',
        recordId: userId,
        oldValue: userBefore,
        newValue: { ...userBefore, fullName: 'Must Roll Back' },
      });
      throw new Error('force test rollback');
    })).rejects.toThrow('force test rollback');

    const [userAfterRollback] = await db.select().from(users).where(eq(users.id, userId));
    expect(userAfterRollback.fullName).toBe(userBefore.fullName);
    const rollbackEntries = await db.select().from(auditLogs)
      .where(eq(auditLogs.userId, userId));
    expect(rollbackEntries.some((record: any) =>
      record.tableName === 'users' && record.newValue?.fullName === 'Must Roll Back',
    )).toBe(false);

    await appendTestRecord(AuditAction.UPDATE, { label: 'after rollback' });
    expect((await auditLogService.verify()).valid).toBe(true);
  }, 120_000);

  it('reports the first tampered record and does not mutate the audit log', async () => {
    await appendTestRecord(AuditAction.UPDATE, { label: 'tamper target' });
    const [target] = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.userId, userId))
      .orderBy(desc(auditLogs.id))
      .limit(1);
    const beforeIds = (await db.select({ id: auditLogs.id }).from(auditLogs))
      .map((record: { id: number }) => record.id);

    await db.update(auditLogs)
      .set({ newValue: { label: 'tampered' } })
      .where(eq(auditLogs.id, target.id));
    const result = await auditLogService.verify();
    expect(result.valid).toBe(false);
    expect(result.firstBrokenRecord?.id).toBe(target.id);
    expect(result.legacyCount).toBeGreaterThanOrEqual(0);
    expect((await db.select({ id: auditLogs.id }).from(auditLogs))
      .map((record: { id: number }) => record.id)).toEqual(beforeIds);

    await db.update(auditLogs)
      .set({ newValue: target.newValue })
      .where(eq(auditLogs.id, target.id));
    expect((await auditLogService.verify()).valid).toBe(true);

    await db.update(auditLogs).set({ hash: null }).where(eq(auditLogs.id, target.id));
    const missingHash = await auditLogService.verify();
    expect(missingHash.valid).toBe(false);
    expect(missingHash.firstBrokenRecord?.id).toBe(target.id);
    await db.update(auditLogs).set({ hash: target.hash }).where(eq(auditLogs.id, target.id));
    expect((await auditLogService.verify()).valid).toBe(true);
  }, 120_000);

  it('keeps expense and patient writes with their audit entries in one transaction', async () => {
    const expenseService = new ExpenseService(db, auditLogService);
    const patientService = new PatientService(db, auditLogService);
    const failingAudit = { log: jest.fn().mockRejectedValue(new Error('audit append failed')) };
    const expenseBefore = await db.select({ id: expenses.id }).from(expenses);
    const patientBefore = await db.select({ id: patients.id }).from(patients);

    await expect(new ExpenseService(db, failingAudit as never).create({
      expenseDate: '2026-12-08',
      expenseType: 'Test expense rollback',
      amount: '10.00',
    }, userId)).rejects.toThrow('audit append failed');
    const [patientForRollback] = await db.insert(patients).values({
      patientCode: `P-${Math.floor(Math.random() * 1_000_000).toString().padStart(6, '0')}`,
      name: 'Test Patient Rollback',
      age: '20',
      gender: Gender.OTHER,
      phone: 'test-only',
      address: 'test-only',
      refer: '',
      createdBy: userId,
    }).returning();
    await expect(new PatientService(db, failingAudit as never).update(
      patientForRollback.id,
      { name: 'Must Roll Back' },
      userId,
    )).rejects.toThrow('audit append failed');
    expect(await db.select({ id: expenses.id }).from(expenses)).toHaveLength(expenseBefore.length);
    expect(await db.select({ id: patients.id }).from(patients)).toHaveLength(patientBefore.length + 1);
    const [patientAfterRollback] = await db.select().from(patients)
      .where(eq(patients.id, patientForRollback.id));
    expect(patientAfterRollback.name).toBe('Test Patient Rollback');

    const expense = await expenseService.create({
      expenseDate: '2026-12-08',
      expenseType: 'Audit chain test',
      amount: '10.00',
    }, userId);
    await expenseService.update(expense.id, { amount: '12.00' }, userId);

    const [patient] = await db.insert(patients).values({
      patientCode: `P-${Math.floor(Math.random() * 1_000_000).toString().padStart(6, '0')}`,
      name: 'Audit Chain Patient',
      age: '20',
      gender: Gender.OTHER,
      phone: 'test-only',
      address: 'test-only',
      refer: '',
      createdBy: userId,
    }).returning();
    await patientService.update(patient.id, { name: 'Updated Audit Chain Patient' }, userId);
    await patientService.remove(patient.id, userId);

    const patientAuditRows = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.tableName, 'patients'), eq(auditLogs.recordId, patient.id)))
      .orderBy(asc(auditLogs.id));
    expect(patientAuditRows).toHaveLength(2);
    expect((await auditLogService.verify()).valid).toBe(true);
  }, 120_000);
});
