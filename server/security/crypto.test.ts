import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOtpAuthUri,
  decryptSecret,
  encryptSecret,
  generateTotpCode,
  generateTotpSecret,
  hashPassword,
  signToken,
  validatePasswordStrength,
  verifyPassword,
  verifyToken,
  verifyTotpCode,
} from './crypto.ts';

test('Password strength validator enforces strong policy', () => {
  assert.ok(validatePasswordStrength('short1!A'));
  assert.ok(validatePasswordStrength('alllowercase123!'));
  assert.ok(validatePasswordStrength('NoSpecialChar123'));
  assert.equal(validatePasswordStrength('Aramco#Safe2026!'), null);
});

test('scrypt password hashing verifies valid passwords and rejects wrong ones', () => {
  const hash = hashPassword('Aramco#Safe2026!');
  assert.equal(verifyPassword('Aramco#Safe2026!', hash), true);
  assert.equal(verifyPassword('WrongPassword#1', hash), false);
});

test('RFC 6238 TOTP 2FA generates and verifies 6-digit codes and encrypts secrets at rest', () => {
  const secret = generateTotpSecret();
  const uri = buildOtpAuthUri('admin@solasmarine.example', secret);
  assert.ok(uri.startsWith('otpauth://totp/'));

  const now = 1732800000000;
  const code = generateTotpCode(secret, now);
  assert.match(code, /^\d{6}$/);
  assert.equal(verifyTotpCode(secret, code, now), true);
  assert.equal(verifyTotpCode(secret, code, now + 29_000), true);
  assert.equal(verifyTotpCode(secret, '000000', now), code === '000000');

  const encrypted = encryptSecret(secret);
  assert.notEqual(encrypted, secret);
  assert.equal(decryptSecret(encrypted), secret);
});

test('HMAC-SHA256 session tokens verify untampered tokens and reject tampered/expired tokens', () => {
  const token = signToken({
    sub: 42,
    role: 'SUPER_ADMIN',
    email: 'admin@solasmarine.example',
    jti: 'test-jti',
    exp: Date.now() + 60_000,
    purpose: 'SESSION',
  });
  const decoded = verifyToken(token);
  assert.ok(decoded);
  assert.equal(decoded.sub, 42);
  assert.equal(decoded.role, 'SUPER_ADMIN');

  // Tampered token fails
  assert.equal(verifyToken(token + 'x'), null);

  // Expired token fails
  const expired = signToken({
    sub: 42,
    role: 'SUPER_ADMIN',
    email: 'admin@solasmarine.example',
    jti: 'expired-jti',
    exp: Date.now() - 1000,
    purpose: 'SESSION',
  });
  assert.equal(verifyToken(expired), null);
});
