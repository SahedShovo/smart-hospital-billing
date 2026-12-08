import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';

@Injectable()
export class UsageApiKeyGuard implements CanActivate {
  constructor(private configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const expectedKey = this.configService.getOrThrow<string>('USAGE_API_KEY');
    const headerValue = context.switchToHttp().getRequest().headers['x-api-key'];
    const providedKey = typeof headerValue === 'string' ? headerValue : '';
    const expected = Buffer.from(expectedKey);
    const provided = Buffer.from(providedKey);

    if (expected.length === 0 || expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
      throw new UnauthorizedException('সিমুলেটরের API key সঠিক নয়');
    }
    return true;
  }
}
