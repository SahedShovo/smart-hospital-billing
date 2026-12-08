import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Role } from '../enums/role.enum';

const DISCOUNT_FIELDS = new Set([
  'discountAmount',
  'itemDiscountAmount',
  'additionalDiscountAmount',
]);
const ZERO_AMOUNT = /^[+-]?0+(?:\.0+)?$/;

function containsNonZeroDiscount(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsNonZeroDiscount);
  if (!value || typeof value !== 'object') return false;

  return Object.entries(value).some(([key, child]) => {
    if (DISCOUNT_FIELDS.has(key)) {
      if (child === undefined || child === null) return false;
      return !ZERO_AMOUNT.test(String(child).trim());
    }
    return containsNonZeroDiscount(child);
  });
}

/** Allows front-desk bill creation, but reserves non-zero discounts for Admins. */
@Injectable()
export class DiscountRoleGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    if (request.user?.role === Role.ADMIN || !containsNonZeroDiscount(request.body)) {
      return true;
    }

    throw new ForbiddenException('ছাড় দেওয়ার অনুমতি শুধু Admin-এর আছে');
  }
}
