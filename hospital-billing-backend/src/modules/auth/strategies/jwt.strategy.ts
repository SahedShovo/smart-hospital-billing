import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';
import { DRIZZLE } from '../../../database/drizzle.provider';
import { users } from '../../../database/schema';

export interface JwtPayload {
  sub: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService, @Inject(DRIZZLE) private db: any) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload) {
    if (!Number.isInteger(payload.sub)) {
      throw new UnauthorizedException('লগইন সেশনটি বৈধ নয়');
    }

    const [user] = await this.db
      .select({
        id: users.id,
        username: users.username,
        role: users.role,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.id, payload.sub))
      .limit(1);

    if (!user?.isActive) {
      throw new UnauthorizedException('এই অ্যাকাউন্টটি পাওয়া যায়নি বা নিষ্ক্রিয়');
    }

    const { isActive, ...currentUser } = user;
    return currentUser;
  }
}
