// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { encryptSecret, decryptSecret } from '../server/utils/crypto';
import {
  checkRateLimit,
  recordRateLimitFailure,
  resetRateLimit,
  clearAllRateLimits,
} from '../server/utils/rateLimit';
import { validateExternalDbInput } from '../server/utils/externalDbValidation';

describe('Security Utilities', () => {
  describe('crypto (AES-256-GCM)', () => {
    const origEncKey = process.env.EXTERNAL_DB_ENCRYPTION_KEY;
    const origJwt = process.env.JWT_SECRET;

    beforeEach(() => {
      process.env.EXTERNAL_DB_ENCRYPTION_KEY =
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
      process.env.JWT_SECRET = 'test-jwt-secret-that-is-at-least-32-chars-long';
    });

    afterEach(() => {
      if (origEncKey === undefined) delete process.env.EXTERNAL_DB_ENCRYPTION_KEY;
      else process.env.EXTERNAL_DB_ENCRYPTION_KEY = origEncKey;

      if (origJwt === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = origJwt;
    });

    it('should encrypt and decrypt round-trip correctly', () => {
      const plaintext = 's3cr3t!HOSxP#Password';
      const encrypted = encryptSecret(plaintext);
      expect(encrypted.startsWith('enc:v1:')).toBe(true);
      expect(encrypted).not.toContain(plaintext);
      expect(decryptSecret(encrypted)).toBe(plaintext);
    });

    it('should produce a unique IV on every encryption call', () => {
      const first = encryptSecret('same-secret');
      const second = encryptSecret('same-secret');
      expect(first).not.toBe(second);
      expect(decryptSecret(first)).toBe('same-secret');
      expect(decryptSecret(second)).toBe('same-secret');
    });

    it('should reject tampered ciphertext or auth tag', () => {
      const encrypted = encryptSecret('sensitive-db-pass');
      const parts = encrypted.split(':');
      const tamperedData = Buffer.from(parts[4]!, 'base64');
      tamperedData[0] = (tamperedData[0]! ^ 0xff) & 0xff;
      parts[4] = tamperedData.toString('base64');
      expect(() => decryptSecret(parts.join(':'))).toThrow();

      const partsTag = encrypted.split(':');
      const tamperedTag = Buffer.from(partsTag[3]!, 'base64');
      tamperedTag[0] = (tamperedTag[0]! ^ 0xff) & 0xff;
      partsTag[3] = tamperedTag.toString('base64');
      expect(() => decryptSecret(partsTag.join(':'))).toThrow();
    });

    it('should pass through legacy plaintext values unchanged', () => {
      expect(decryptSecret('legacy-plain-password')).toBe('legacy-plain-password');
    });

    it('should reject malformed enc:v1 payloads', () => {
      expect(() => decryptSecret('enc:v1:bad:payload')).toThrow();
    });

    it('should derive key from JWT_SECRET when EXTERNAL_DB_ENCRYPTION_KEY is absent', () => {
      delete process.env.EXTERNAL_DB_ENCRYPTION_KEY;
      const encrypted = encryptSecret('fallback-secret');
      expect(decryptSecret(encrypted)).toBe('fallback-secret');
    });
  });

  describe('rateLimit', () => {
    beforeEach(() => {
      clearAllRateLimits();
    });

    it('should allow attempts below threshold and block once reached', () => {
      const key = 'login:user:1.2.3.4:admin';
      const windowMs = 60_000;

      expect(checkRateLimit(key, 3, windowMs).allowed).toBe(true);
      recordRateLimitFailure(key, windowMs);
      recordRateLimitFailure(key, windowMs);
      expect(checkRateLimit(key, 3, windowMs)).toMatchObject({ allowed: true, remaining: 1 });

      recordRateLimitFailure(key, windowMs);
      const blocked = checkRateLimit(key, 3, windowMs);
      expect(blocked.allowed).toBe(false);
      expect(blocked.remaining).toBe(0);
      expect(blocked.retryAfterSec).toBeGreaterThan(0);
    });

    it('should reset failure count on success', () => {
      const key = 'login:user:1.2.3.4:alice';
      const windowMs = 60_000;
      recordRateLimitFailure(key, windowMs);
      recordRateLimitFailure(key, windowMs);
      resetRateLimit(key);
      expect(checkRateLimit(key, 2, windowMs)).toMatchObject({ allowed: true, remaining: 2 });
    });

    it('should bound stored entries by evicting oldest entries', () => {
      const windowMs = 60_000;
      for (let i = 0; i < 5005; i++) {
        recordRateLimitFailure(`ip:${i}`, windowMs);
      }
      // Earliest keys should have been evicted
      expect(checkRateLimit('ip:0', 1, windowMs).allowed).toBe(true);
      // Most recent key should still be tracked
      expect(checkRateLimit('ip:5004', 1, windowMs).allowed).toBe(false);
    });
  });

  describe('validateExternalDbInput', () => {
    it('should accept valid mysql and postgres configurations', () => {
      expect(
        validateExternalDbInput({
          type: 'mysql',
          host: ' 10.0.0.10 ',
          port: 3306,
          username: ' hosxp_ro ',
          database: ' hos ',
        })
      ).toEqual({
        type: 'mysql',
        host: '10.0.0.10',
        port: 3306,
        username: 'hosxp_ro',
        database: 'hos',
      });

      expect(
        validateExternalDbInput({
          type: { value: 'postgres' },
          host: 'db.internal',
          port: '5432',
          username: 'reader',
          database: 'mis',
        })
      ).toEqual({
        type: 'postgres',
        host: 'db.internal',
        port: 5432,
        username: 'reader',
        database: 'mis',
      });
    });

    it('should reject invalid type, port, and host/username/database', () => {
      expect(() =>
        validateExternalDbInput({
          type: 'sqlite',
          host: '127.0.0.1',
          port: 3306,
          username: 'u',
          database: 'd',
        })
      ).toThrow();

      for (const badPort of [0, -1, 70000, 3306.5, Number.NaN]) {
        expect(() =>
          validateExternalDbInput({
            type: 'mysql',
            host: '127.0.0.1',
            port: badPort,
            username: 'u',
            database: 'd',
          })
        ).toThrow();
      }

      expect(() =>
        validateExternalDbInput({
          type: 'mysql',
          host: '127.0.0.1 bad',
          port: 3306,
          username: 'u',
          database: 'd',
        })
      ).toThrow();

      expect(() =>
        validateExternalDbInput({
          type: 'mysql',
          host: '',
          port: 3306,
          username: 'u',
          database: 'd',
        })
      ).toThrow();

      expect(() =>
        validateExternalDbInput({
          type: 'mysql',
          host: '127.0.0.1',
          port: 3306,
          username: '   ',
          database: 'd',
        })
      ).toThrow();

      expect(() =>
        validateExternalDbInput({
          type: 'mysql',
          host: '127.0.0.1',
          port: 3306,
          username: 'u',
          database: '',
        })
      ).toThrow();
    });
  });
});
