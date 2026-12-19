import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import {
  constantTimeEquals,
  createSessionToken,
  hashPasswordSha256,
  verifySessionToken,
} from '../src/middleware/auth';

describe('Keamanan Sesi & Kriptografi Autentikasi', () => {
  before(() => {
    process.env.SESSION_SECRET = 'test-klinik-dompu-secret-key-2026-min32';
  });

  it('menghasilkan hash SHA-256 deterministik sepanjang 64 karakter hex', () => {
    const h1 = hashPasswordSha256('klinik-dompu-2026');
    const h2 = hashPasswordSha256('klinik-dompu-2026');
    const h3 = hashPasswordSha256('berbeda');
    assert.equal(h1.length, 64);
    assert.equal(h1, h2);
    assert.notEqual(h1, h3);
    assert.match(h1, /^[0-9a-f]{64}$/);
  });

  it('membandingkan string secara constant-time untuk panjang sama maupun berbeda', () => {
    assert.equal(constantTimeEquals('abc123', 'abc123'), true);
    assert.equal(constantTimeEquals('abc123', 'abc124'), false);
    assert.equal(constantTimeEquals('abc', 'abcd'), false);
    assert.equal(constantTimeEquals('', ''), true);
  });

  it('membuat dan memverifikasi token sesi HMAC-SHA256 serta menolak token rusak/kedaluwarsa', async () => {
    const { token, expiresAt } = await createSessionToken('petugas-klinik', 60_000);
    assert.ok(token.includes('.'));
    assert.ok(expiresAt > Date.now());

    const verified = await verifySessionToken(token);
    assert.ok(verified);
    assert.equal(verified.sub, 'petugas-klinik');
    assert.equal(verified.exp, expiresAt);

    // Ubah signature
    const [payloadB64, sigB64] = token.split('.');
    const flippedSig = (sigB64[0] === 'a' ? 'b' : 'a') + sigB64.slice(1);
    assert.equal(await verifySessionToken(`${payloadB64}.${flippedSig}`), null);

    // Ubah payload tanpa tanda tangan ulang
    const forgedPayload = Buffer.from(JSON.stringify({ sub: 'admin-palsu', iat: Date.now(), exp: Date.now() + 60_000 }))
      .toString('base64url');
    assert.equal(await verifySessionToken(`${forgedPayload}.${sigB64}`), null);

    // Token format salah
    assert.equal(await verifySessionToken(''), null);
    assert.equal(await verifySessionToken('invalid-token-no-dot'), null);

    // Token kedaluwarsa (TTL negatif)
    const expired = await createSessionToken('petugas-klinik', -5_000);
    assert.equal(await verifySessionToken(expired.token), null);
  });
});
