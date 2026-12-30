import { describe, it, expect, beforeEach } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from './jwt.strategy.js';
import type { JwtTokenPayload } from './jwt-payload.dto.js';
import { newUserPayload } from '../../../test/fixtures.js';

const newSessionToken = (
  attributes?: Partial<JwtTokenPayload>,
): JwtTokenPayload => {
  const payload = newUserPayload();
  const now = Math.floor(Date.now() / 1000);

  return {
    type: 'session',
    jti: 'token-id',
    sub: payload.uuid,
    payload,
    iat: now,
    exp: now + 3600,
    ...attributes,
  };
};

describe('JwtStrategy', () => {
  let strategy: JwtStrategy;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        JwtStrategy,
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: () => 'test-jwt-secret',
          },
        },
      ],
    }).compile();

    strategy = module.get<JwtStrategy>(JwtStrategy);
  });

  describe('validate', () => {
    it('When the token belongs to a session, then the user is returned', () => {
      const token = newSessionToken();

      const result = strategy.validate(token);

      expect(result).toEqual(token.payload);
    });

    it('When the session was issued without type, then the user is returned', () => {
      const token = newSessionToken({ type: undefined });

      const result = strategy.validate(token);

      expect(result).toEqual(token.payload);
    });

    it.each([
      ['has another type', { type: 'other' }],
      ['has an empty type', { type: '' }],
      ['has no id', { jti: undefined }],
      ['has no subject', { sub: undefined }],
      ['has no user', { payload: undefined }],
      [
        'has a text instead of a user',
        { payload: 'text' as unknown as JwtTokenPayload['payload'] },
      ],
      [
        'was issued for a specific action',
        { payload: { ...newUserPayload(), action: 'any-action' } },
      ],
    ])('When the token %s, then it is rejected', (_, attributes) => {
      const token = newSessionToken(attributes);

      expect(() => strategy.validate(token)).toThrow(UnauthorizedException);
    });
  });
});
