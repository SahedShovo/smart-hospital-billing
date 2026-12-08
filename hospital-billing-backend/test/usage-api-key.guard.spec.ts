import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UsageApiKeyGuard } from '../src/modules/usage/usage-api-key.guard';

function contextWithApiKey(apiKey?: string): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ headers: { 'x-api-key': apiKey } }) }),
  } as unknown as ExecutionContext;
}

describe('UsageApiKeyGuard', () => {
  const config = { getOrThrow: jest.fn().mockReturnValue('usage-test-key') };
  const guard = new UsageApiKeyGuard(config as unknown as ConfigService);

  it('allows the configured key', () => {
    expect(guard.canActivate(contextWithApiKey('usage-test-key'))).toBe(true);
  });

  it.each([undefined, '', 'wrong-key'])('rejects a missing or incorrect key: %s', (apiKey) => {
    expect(() => guard.canActivate(contextWithApiKey(apiKey))).toThrow(UnauthorizedException);
  });

  it('does not accept an array-valued key header', () => {
    const context = {
      switchToHttp: () => ({ getRequest: () => ({ headers: { 'x-api-key': ['usage-test-key'] } }) }),
    } as unknown as ExecutionContext;
    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
  });
});
