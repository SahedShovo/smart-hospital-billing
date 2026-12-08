import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BillCalculationService } from '../src/modules/bill/bill-calculation.service';
import { BillService } from '../src/modules/bill/bill.service';
import { DiscountMode } from '../src/common/enums/discount-mode.enum';
import { Role } from '../src/common/enums/role.enum';

function createService() {
  const bill = {
    id: 3,
    billType: 'EMERGENCY',
    status: 'ACTIVE',
    totalPaid: '0.00',
  };
  const item = {
    id: 8,
    billId: 3,
    unitPrice: '200.00',
    quantity: 1,
    itemDiscountValue: '0.00',
    itemDiscountPercent: '0.00',
  };
  const billQuery = {
    from: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    for: jest.fn().mockResolvedValue([bill]),
  };
  const itemQuery = {
    from: jest.fn().mockReturnThis(),
    where: jest.fn().mockResolvedValue([item]),
  };
  const updatedBill = { ...bill, discountAmount: '100.00', netAmount: '100.00' };
  const updateBuilder = {
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnValue({
      returning: jest.fn().mockResolvedValue([updatedBill]),
    }),
  };
  const tx = {
    select: jest.fn()
      .mockReturnValueOnce(billQuery)
      .mockReturnValueOnce(itemQuery),
    update: jest.fn().mockReturnValue(updateBuilder),
  };
  const db = {
    transaction: jest.fn((callback: (transaction: typeof tx) => unknown) => callback(tx)),
  };
  const auditLog = { log: jest.fn().mockResolvedValue(undefined) };
  const configService = {
    getOrThrow: jest.fn().mockReturnValue('100.00'),
  };
  const service = new BillService(
    db as never,
    new BillCalculationService(),
    auditLog as never,
    configService as unknown as ConfigService,
  );

  return { service, db, tx, updateBuilder, auditLog, configService, bill, item };
}

describe('BillService.applyDiscount staff limit', () => {
  it.each([Role.RECEPTIONIST, Role.ACCOUNTANT])(
    'allows %s to apply a bill discount equal to the configured limit',
    async (role) => {
      const harness = createService();

      await expect(harness.service.applyDiscount(
        3,
        { discountMode: DiscountMode.BILL, discountAmount: '100.00' },
        12,
        role,
      )).resolves.toMatchObject({ discountAmount: '100.00' });
      expect(harness.auditLog.log).toHaveBeenCalledTimes(1);
    },
  );

  it('rejects a non-admin discount above the limit before writing', async () => {
    const harness = createService();

    await expect(harness.service.applyDiscount(
      3,
      { discountMode: DiscountMode.BILL, discountAmount: '100.01' },
      12,
      Role.ACCOUNTANT,
    )).rejects.toBeInstanceOf(ForbiddenException);
    expect(harness.updateBuilder.set).not.toHaveBeenCalled();
    expect(harness.auditLog.log).not.toHaveBeenCalled();
  });

  it('lets Admin exceed the configured limit', async () => {
    const harness = createService();

    await expect(harness.service.applyDiscount(
      3,
      { discountMode: DiscountMode.BILL, discountAmount: '150.00' },
      1,
      Role.ADMIN,
    )).resolves.toBeDefined();
  });

  it('checks the effective saved item discount when switching to item mode', async () => {
    const harness = createService();
    harness.item.itemDiscountValue = '110.00';

    await expect(harness.service.applyDiscount(
      3,
      { discountMode: DiscountMode.ITEM, discountAmount: '0.00' },
      12,
      Role.ACCOUNTANT,
    )).rejects.toBeInstanceOf(ForbiddenException);
    expect(harness.updateBuilder.set).not.toHaveBeenCalled();
  });
});
