export type ApplicationEnvironment = Record<string, unknown>;

/** Validate required settings before Nest creates providers that depend on them. */
export function validateEnvironment(environment: ApplicationEnvironment): ApplicationEnvironment {
  const jwtSecret = environment.JWT_SECRET;
  if (typeof jwtSecret !== 'string' || jwtSecret.trim().length < 32) {
    throw new Error('JWT_SECRET must be set to a secret with at least 32 characters');
  }

  return environment;
}
