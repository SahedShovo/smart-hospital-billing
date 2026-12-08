import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { validateEnvironment } from '../src/config/env.config';
import { DiscountRoleGuard } from '../src/common/guards/discount-role.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { Role } from '../src/common/enums/role.enum';
import { BillController } from '../src/modules/bill/bill.controller';
import { JwtStrategy } from '../src/modules/auth/strategies/jwt.strategy';

function createExecutionContext(role: Role | null, body: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user: role ? { role } : null, body }) }),
    getHandler: () => BillController.prototype.applyDiscount,
    getClass: () => BillController,
  } as unknown as ExecutionContext;
}

describe('startup environment validation', () => {
  it('accepts a sufficiently long JWT secret', () => {
    const environment = { JWT_SECRET: 'a'.repeat(32), PORT: '4002' };
    expect(validateEnvironment(environment)).toBe(environment);
  });

  it.each([undefined, '', 'short'])('rejects a missing or short JWT secret: %s', (secret) => {
    expect(() => validateEnvironment({ JWT_SECRET: secret })).toThrow(/JWT_SECRET/);
  });
});

describe('JWT request user validation', () => {
  const jwtSecret = 'test-only-secret-with-at-least-32-characters';
  const config = { getOrThrow: jest.fn().mockReturnValue(jwtSecret) };

  function createStrategy(userRows: Array<{ id: number; username: string; role: string; isActive: boolean }>) {
    const query = {
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue(userRows),
    };
    const db = { select: jest.fn().mockReturnValue(query) };
    return { strategy: new JwtStrategy(config as never, db as never), db };
  }

  it('loads the active user and current role from the database, ignoring stale token fields', async () => {
    const { strategy, db } = createStrategy([
      { id: 12, username: 'current-name', role: Role.RECEPTIONIST, isActive: true },
    ]);

    await expect(strategy.validate({ sub: 12 }))
      .resolves.toEqual({ id: 12, username: 'current-name', role: Role.RECEPTIONIST });
    expect(db.select).toHaveBeenCalledTimes(1);
  });

  it('rejects a user who was deactivated after the token was issued', async () => {
    const { strategy } = createStrategy([
      { id: 12, username: 'inactive', role: Role.ADMIN, isActive: false },
    ]);

    await expect(strategy.validate({ sub: 12 })).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a user that no longer exists', async () => {
    const { strategy } = createStrategy([]);

    await expect(strategy.validate({ sub: 12 })).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects an invalid subject without querying the database', async () => {
    const { strategy, db } = createStrategy([]);

    await expect(strategy.validate({ sub: Number.NaN })).rejects.toBeInstanceOf(UnauthorizedException);
    expect(db.select).not.toHaveBeenCalled();
  });
});

describe('discount authorization', () => {
  const discountGuard = new DiscountRoleGuard();

  it('allows Receptionist bill creation when all discounts are zero', () => {
    expect(discountGuard.canActivate(createExecutionContext(Role.RECEPTIONIST, {
      discountAmount: '0.00',
      items: [{ itemDiscountAmount: '0' }],
    }))).toBe(true);
  });

  it('blocks non-admin bill creation with a non-zero nested item discount', () => {
    expect(() => discountGuard.canActivate(createExecutionContext(Role.RECEPTIONIST, {
      discountMode: 'ITEM',
      items: [{ itemDiscountAmount: '1.00' }],
    }))).toThrow(ForbiddenException);
  });

  it('allows Admin bill creation with a discount', () => {
    expect(discountGuard.canActivate(createExecutionContext(Role.ADMIN, {
      additionalDiscountAmount: '5.00',
    }))).toBe(true);
  });

  it('restricts applying a discount to Admin at the bill route', () => {
    const rolesGuard = new RolesGuard(new Reflector());
    expect(rolesGuard.canActivate(createExecutionContext(Role.ADMIN, {}))).toBe(true);
    expect(() => rolesGuard.canActivate(createExecutionContext(Role.RECEPTIONIST, {})))
      .toThrow(ForbiddenException);
  });
});
