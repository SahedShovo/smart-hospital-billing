import { BadRequestException } from '@nestjs/common';
import { PaymentService } from '../src/modules/payment/payment.service';

function createService(bill: Record<string, unknown>) {
  const returnedPayment = { id: 91, billId: bill.id, amount: '25.00' };
  const query = {
    from: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    for: jest.fn().mockResolvedValue([bill]),
  };
  const insertBuilder = {
    values: jest.fn().mockReturnThis(),
    returning: jest.fn().mockResolvedValue([returnedPayment]),
  };
  const updateBuilder = {
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockResolvedValue(undefined),
  };
  const tx = {
    select: jest.fn().mockReturnValue(query),
    insert: jest.fn().mockReturnValue(insertBuilder),
    update: jest.fn().mockReturnValue(updateBuilder),
  };
  const db = {
    transaction: jest.fn((callback: (transaction: typeof tx) => unknown) => callback(tx)),
  };
  const shiftService = { lockOpenShift: jest.fn().mockResolvedValue(undefined) };
  const auditLog = { log: jest.fn().mockResolvedValue(undefined) };
  const service = new PaymentService(db as never, auditLog as never, shiftService as never);

  return { service, db, tx, insertBuilder, updateBuilder, shiftService, auditLog, returnedPayment };
}

describe('PaymentService.create', () => {
  const activeBill = {
    id: 7,
    netAmount: '100.00',
    totalPaid: '40.00',
    status: 'ACTIVE',
  };

  it('records an allowed payment and updates the cached bill balance', async () => {
    const harness = createService(activeBill);

    await expect(harness.service.create({ billId: 7, amount: '25.00' }, 3, 5))
      .resolves.toEqual(harness.returnedPayment);

    expect(harness.db.transaction).toHaveBeenCalledTimes(1);
    expect(harness.shiftService.lockOpenShift).toHaveBeenCalledWith(harness.tx, 5, 3);
    expect(harness.insertBuilder.values).toHaveBeenCalledWith({
      billId: 7,
      receivedBy: 3,
      shiftId: 5,
      amount: '25.00',
    });
    expect(harness.updateBuilder.set).toHaveBeenCalledWith(expect.objectContaining({
      totalPaid: '65.00',
      dueAmount: '35.00',
    }));
    expect(harness.auditLog.log).toHaveBeenCalledTimes(1);
    expect(harness.auditLog.log).toHaveBeenCalledWith(harness.tx, expect.any(Object));
  });

  it('rejects a payment larger than the remaining due', async () => {
    const harness = createService(activeBill);

    await expect(harness.service.create({ billId: 7, amount: '60.01' }, 3, 5))
      .rejects.toBeInstanceOf(BadRequestException);

    expect(harness.tx.insert).not.toHaveBeenCalled();
    expect(harness.tx.update).not.toHaveBeenCalled();
    expect(harness.auditLog.log).not.toHaveBeenCalled();
  });

  it('rejects payments against a cancelled bill', async () => {
    const harness = createService({ ...activeBill, status: 'CANCELLED' });

    await expect(harness.service.create({ billId: 7, amount: '1.00' }, 3, 5))
      .rejects.toBeInstanceOf(BadRequestException);

    expect(harness.tx.insert).not.toHaveBeenCalled();
    expect(harness.tx.update).not.toHaveBeenCalled();
  });
});
