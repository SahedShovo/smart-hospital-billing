import { Reflector } from '@nestjs/core';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { Role } from '../src/common/enums/role.enum';
import { AdmissionController } from '../src/modules/admission/admission.controller';
import { AuditLogController } from '../src/modules/audit-log/audit-log.controller';
import { BillController } from '../src/modules/bill/bill.controller';
import { DashboardController } from '../src/modules/dashboard/dashboard.controller';
import { DoctorController } from '../src/modules/doctor/doctor.controller';
import { DuePaymentController } from '../src/modules/due-payment/due-payment.controller';
import { ExpenseController } from '../src/modules/expense/expense.controller';
import { PackageController } from '../src/modules/package/package.controller';
import { PatientController } from '../src/modules/patient/patient.controller';
import { PaymentController } from '../src/modules/payment/payment.controller';
import { RefundController } from '../src/modules/refund/refund.controller';
import { ShiftController } from '../src/modules/shift/shift.controller';
import { TestController } from '../src/modules/test/test.controller';
import { UserController } from '../src/modules/user/user.controller';

function canAccess(controller: Function, handlerName: string, role: Role): boolean {
  const guard = new RolesGuard(new Reflector());
  const context = {
    getHandler: () => controller.prototype[handlerName],
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
  };

  try {
    return guard.canActivate(context as never);
  } catch {
    return false;
  }
}

describe('Accountant permissions', () => {
  it('can create and read bills and use payment, refund, and due collection routes', () => {
    expect(canAccess(BillController, 'findPage', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(BillController, 'createDoctorVisit', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(BillController, 'createDiagnostic', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(BillController, 'createPackage', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(BillController, 'createEmergency', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(BillController, 'createMedicine', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(BillController, 'applyDiscount', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(PaymentController, 'create', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(PaymentController, 'findByBill', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(RefundController, 'create', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(DuePaymentController, 'create', Role.ACCOUNTANT)).toBe(true);
  });

  it('cannot cancel or delete bills', () => {
    expect(canAccess(BillController, 'cancel', Role.ACCOUNTANT)).toBe(false);
    expect(canAccess(BillController, 'deleteOne', Role.ACCOUNTANT)).toBe(false);
  });

  it('can read dashboard and expenses, but cannot create or edit expenses', () => {
    expect(canAccess(DashboardController, 'dailySummary', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(ExpenseController, 'findPage', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(ExpenseController, 'create', Role.ACCOUNTANT)).toBe(false);
    expect(canAccess(ExpenseController, 'update', Role.ACCOUNTANT)).toBe(false);
  });

  it('can view, open, and close shifts', () => {
    expect(canAccess(ShiftController, 'myCurrent', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(ShiftController, 'summary', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(ShiftController, 'open', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(ShiftController, 'close', Role.ACCOUNTANT)).toBe(true);
  });

  it('can use patient and admission workflows and read catalogues', () => {
    expect(canAccess(PatientController, 'findAll', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(PatientController, 'create', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(PatientController, 'update', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(AdmissionController, 'findAllActive', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(AdmissionController, 'admit', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(AdmissionController, 'discharge', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(DoctorController, 'findAll', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(TestController, 'findAll', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(PackageController, 'findAll', Role.ACCOUNTANT)).toBe(true);
  });

  it('cannot manage users/catalogues, view audit logs, or delete bills', () => {
    expect(canAccess(UserController, 'findAll', Role.ACCOUNTANT)).toBe(false);
    expect(canAccess(AuditLogController, 'findAll', Role.ACCOUNTANT)).toBe(false);
    expect(canAccess(AuditLogController, 'verify', Role.ACCOUNTANT)).toBe(false);
    expect(canAccess(DoctorController, 'create', Role.ACCOUNTANT)).toBe(false);
    expect(canAccess(TestController, 'create', Role.ACCOUNTANT)).toBe(false);
    expect(canAccess(PackageController, 'create', Role.ACCOUNTANT)).toBe(false);
    expect(canAccess(PatientController, 'remove', Role.ACCOUNTANT)).toBe(true);
    expect(canAccess(BillController, 'deleteOne', Role.ACCOUNTANT)).toBe(false);
  });

  it('preserves Receptionist access to front-desk workflows and shift management', () => {
    expect(canAccess(PatientController, 'findAll', Role.RECEPTIONIST)).toBe(true);
    expect(canAccess(AdmissionController, 'findAllActive', Role.RECEPTIONIST)).toBe(true);
    expect(canAccess(DoctorController, 'findAll', Role.RECEPTIONIST)).toBe(true);
    expect(canAccess(ShiftController, 'open', Role.RECEPTIONIST)).toBe(true);
    expect(canAccess(ShiftController, 'close', Role.RECEPTIONIST)).toBe(true);
  });

  it('keeps audit verification Admin-only', () => {
    expect(canAccess(AuditLogController, 'verify', Role.ADMIN)).toBe(true);
  });
});
