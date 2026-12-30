import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import {
  SESSION_TOKEN_TYPE,
  type JwtTokenPayload,
  type UserPayload,
} from './jwt-payload.dto.js';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('secrets.jwt'),
      algorithms: ['HS256'],
    });
  }

  validate(token: JwtTokenPayload): UserPayload {
    if (!this.isSessionToken(token)) {
      throw new UnauthorizedException();
    }

    return token.payload;
  }

  private isSessionToken({ type, jti, sub, payload }: JwtTokenPayload) {
    const hasSessionClaims = !!jti && !!sub && !!payload?.uuid;
    const hasAction = !!payload?.action;
    // Sessions issued before the type claim existed do not have it
    const isAnotherTokenType =
      type !== undefined && type !== SESSION_TOKEN_TYPE;

    return hasSessionClaims && !hasAction && !isAnotherTokenType;
  }
}
