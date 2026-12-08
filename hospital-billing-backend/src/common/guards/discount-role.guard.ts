import { BadRequestException, CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '../enums/role.enum';
import { Money } from '../utils/money.util';

const DISCOUNT_FIELDS = new Set([
  'discountAmount',
  'itemDiscountAmount',
  'additionalDiscountAmount',
]);
function sumDiscounts(value: unknown): Money {
  if (Array.isArray(value)) {
    return value.reduce((total, item) => total.add(sumDiscounts(item)), Money.of('0'));
  }
  if (!value || typeof value !== 'object') return Money.of('0');

  return Object.entries(value).reduce((total, [key, child]) => {
    if (DISCOUNT_FIELDS.has(key)) {
      if (child === undefined || child === null) return total;
      const amount = String(child).trim();
      if (!/^\+?\d+(?:\.\d+)?$/.test(amount)) {
        throw new BadRequestException('ছাড়ের পরিমাণ সঠিক সংখ্যা হতে হবে');
      }
      const discount = Money.of(amount);
      if (discount.isNegative()) {
        throw new BadRequestException('ছাড়ের পরিমাণ ঋণাত্মক হতে পারবে না');
      }
      return total.add(discount);
    }
    return total.add(sumDiscounts(child));
  }, Money.of('0'));
}

/** Allows staff discounts up to the configured limit; Admin may exceed it. */
@Injectable()
export class DiscountRoleGuard implements CanActivate {
  constructor(private configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    if (request.user?.role === Role.ADMIN) return true;

    const requestedDiscount = sumDiscounts(request.body);
    const limit = Money.of(this.configService.getOrThrow<string>('STAFF_DISCOUNT_LIMIT'));
    if (!requestedDiscount.isGreaterThan(limit)) return true;

    throw new ForbiddenException('এই পরিমাণ ছাড় দিতে Admin-এর অনুমতি লাগবে');
  }
}
