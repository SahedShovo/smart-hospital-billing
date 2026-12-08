export type ApplicationEnvironment = Record<string, unknown>;

/** Validate required settings before Nest creates providers that depend on them. */
export function validateEnvironment(environment: ApplicationEnvironment): ApplicationEnvironment {
  const jwtSecret = environment.JWT_SECRET;
  if (typeof jwtSecret !== 'string' || jwtSecret.trim().length < 32) {
    throw new Error('JWT_SECRET must be set to a secret with at least 32 characters');
  }

  const staffDiscountLimit = environment.STAFF_DISCOUNT_LIMIT;
  if (
    typeof staffDiscountLimit !== 'string' ||
    !/^\d+(?:\.\d{1,2})?$/.test(staffDiscountLimit.trim())
  ) {
    throw new Error('STAFF_DISCOUNT_LIMIT must be a non-negative amount with at most 2 decimal places');
  }

  return { ...environment, STAFF_DISCOUNT_LIMIT: staffDiscountLimit.trim() };
}
