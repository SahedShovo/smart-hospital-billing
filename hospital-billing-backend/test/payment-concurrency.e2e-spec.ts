import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
import {
  bills,
  patients,
  payments,
  shifts,
  users,
} from '../src/database/schema';
import { Money } from '../src/common/utils/money.util';
import { AuditLogService } from '../src/modules/audit-log/audit-log.service';
import { PaymentService } from '../src/modules/payment/payment.service';
import { ShiftService } from '../src/modules/shift/shift.service';
import { createTestDatabase } from './helpers/test-database-safety';

const CONCURRENT_REQUESTS = 100;
const BILL_NET_AMOUNT = '100.00';
const PAYMENT_AMOUNT = '2.50';

describe('PaymentService concurrent payment integration', () => {
  const { db, pool } = createTestDatabase();
  let testUserIds: number[] = [];
  let testShiftIds: number[] = [];
  let testPatientId: number | undefined;
  let testBillId: number | undefined;

  beforeAll(async () => {
    const runId = randomUUID().replace(/-/g, '');
    const usernames = Array.from(
      { length: CONCURRENT_REQUESTS },
      (_, index) => `paytest-${runId}-${String(index).padStart(3, '0')}`,
    );

    await db.transaction(async (tx: any) => {
      await tx.insert(users).values(usernames.map((username) => ({
        username,
        passwordHash: 'test-only-not-a-login-password',
        fullName: 'Payment Concurrency Test',
        role: 'RECEPTIONIST',
      })));

      const testUsers: { id: number; username: string }[] = await tx
        .select({ id: users.id, username: users.username })
        .from(users)
        .where(inArray(users.username, usernames));
      const userIdByName = new Map<string, number>(testUsers.map((user) => [
        user.username,
        user.id,
      ]));
      testUserIds = usernames.map((username) => {
        const id = userIdByName.get(username);
        if (id === undefined) throw new Error('Could not retrieve test user fixture');
        return id;
      });

      const [patient] = await tx.insert(patients).values({
        patientCode: `P${runId.slice(0, 11)}`,
        name: 'Payment Concurrency Test Patient',
        age: '1',
        gender: 'OTHER',
        phone: 'test-only',
        address: 'test-only',
        refer: 'test-only',
        createdBy: testUserIds[0],
      }).returning({ id: patients.id });
      testPatientId = patient.id;

      const [bill] = await tx.insert(bills).values({
        billNo: `B${runId.slice(0, 11)}`,
        patientId: testPatientId,
        billType: 'EMERGENCY',
        discountMode: 'NONE',
        grossAmount: BILL_NET_AMOUNT,
        billDiscountValue: '0.00',
        discountPercent: '0.00',
        discountAmount: '0.00',
        netAmount: BILL_NET_AMOUNT,
        totalPaid: '0.00',
        dueAmount: BILL_NET_AMOUNT,
        status: 'ACTIVE',
        createdBy: testUserIds[0],
      }).returning({ id: bills.id });
      testBillId = bill.id;

      await tx.insert(shifts).values(testUserIds.map((userId) => ({
        userId,
        openingCash: '0.00',
        status: 'OPEN',
      })));

      const testShifts: { id: number; userId: number }[] = await tx
        .select({ id: shifts.id, userId: shifts.userId })
        .from(shifts)
        .where(inArray(shifts.userId, testUserIds));
      const shiftIdByUser = new Map<number, number>(testShifts.map((shift) => [
        shift.userId,
        shift.id,
      ]));
      testShiftIds = testUserIds.map((userId) => {
        const id = shiftIdByUser.get(userId);
        if (id === undefined) throw new Error('Could not retrieve test shift fixture');
        return id;
      });
    });
  }, 120_000);

  afterAll(async () => {
    try {
      if (testUserIds.length) {
        await db.transaction(async (tx: any) => {
          // Keep actor rows and their append-only hash-linked audit records in the test DB.
          if (testBillId !== undefined) {
            await tx.delete(payments).where(eq(payments.billId, testBillId));
            await tx.delete(bills).where(eq(bills.id, testBillId));
          }
          if (testShiftIds.length) {
            await tx.delete(shifts).where(inArray(shifts.id, testShiftIds));
          }
          if (testPatientId !== undefined) {
            await tx.delete(patients).where(eq(patients.id, testPatientId));
          }
          await tx.update(users).set({ isActive: false }).where(inArray(users.id, testUserIds));
        });
      }
    } finally {
      await pool.end();
    }
  }, 120_000);

  it('never collects more than the bill due across 100 simultaneous requests', async () => {
    if (testBillId === undefined || testShiftIds.length !== CONCURRENT_REQUESTS) {
      throw new Error('Concurrency test fixtures were not created');
    }

    const service = new PaymentService(
      db,
      new AuditLogService(db),
      new ShiftService(db),
    );
    const results = await Promise.allSettled(
      testUserIds.map((userId, index) => service.create(
        { billId: testBillId!, amount: PAYMENT_AMOUNT },
        userId,
        testShiftIds[index],
      )),
    );

    const successful = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected');
    expect(results).toHaveLength(CONCURRENT_REQUESTS);
    expect(successful).toHaveLength(40);
    expect(rejected).toHaveLength(60);
    for (const result of rejected) {
      if (result.status === 'rejected') {
        expect(result.reason).toBeInstanceOf(BadRequestException);
      }
    }

    const [bill] = await db.select().from(bills).where(eq(bills.id, testBillId));
    const billPayments = await db.select().from(payments).where(eq(payments.billId, testBillId));
    const ledgerTotal = billPayments.reduce(
      (total: Money, payment: { amount: string }) => total.add(payment.amount),
      Money.of('0'),
    );

    expect(billPayments).toHaveLength(40);
    expect(ledgerTotal.toDb()).toBe(BILL_NET_AMOUNT);
    expect(Money.of(bill.totalPaid).isGreaterThan(BILL_NET_AMOUNT)).toBe(false);
    expect(bill.totalPaid).toBe(BILL_NET_AMOUNT);
    expect(Money.of(bill.dueAmount).isNegative()).toBe(false);
    expect(bill.dueAmount).toBe('0.00');
  // Hash-chain writes serialize inside PostgreSQL; remote test DB latency can exceed two minutes.
  }, 300_000);
});
