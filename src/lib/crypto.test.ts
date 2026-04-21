import { describe, it, expect, beforeEach, vi } from 'vitest';

// Set env before importing module (module caches getKey result per call, so this is fine)
beforeEach(() => {
  // 32 random bytes base64-encoded
  process.env.TOKEN_ENCRYPTION_KEY = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
});

// Dynamic import so env is set before module runs getKey()
async function getCrypto() {
  vi.resetModules();
  return import('./crypto');
}

describe('encryptToken / decryptToken', () => {
  it('round-trips ASCII plaintext', async () => {
    const { encryptToken, decryptToken } = await getCrypto();
    const plain = 'ya29.access_token_example';
    expect(decryptToken(encryptToken(plain))).toBe(plain);
  });

  it('round-trips unicode plaintext', async () => {
    const { encryptToken, decryptToken } = await getCrypto();
    const plain = 'refresh_🔑_token';
    expect(decryptToken(encryptToken(plain))).toBe(plain);
  });

  it('round-trips a long token string', async () => {
    const { encryptToken, decryptToken } = await getCrypto();
    const plain = 'a'.repeat(512);
    expect(decryptToken(encryptToken(plain))).toBe(plain);
  });

  it('produces different ciphertexts for the same plaintext (IV randomness)', async () => {
    const { encryptToken } = await getCrypto();
    const plain = 'same-plaintext';
    expect(encryptToken(plain)).not.toBe(encryptToken(plain));
  });

  it('throws when ciphertext is tampered', async () => {
    const { encryptToken, decryptToken } = await getCrypto();
    const ct = encryptToken('secret');
    const buf = Buffer.from(ct, 'base64');
    buf[buf.length - 1] ^= 0xff;
    expect(() => decryptToken(buf.toString('base64'))).toThrow();
  });

  it('throws when TOKEN_ENCRYPTION_KEY is missing', async () => {
    delete process.env.TOKEN_ENCRYPTION_KEY;
    const { encryptToken } = await getCrypto();
    expect(() => encryptToken('x')).toThrow('TOKEN_ENCRYPTION_KEY is not set');
  });

  it('throws when TOKEN_ENCRYPTION_KEY is wrong length', async () => {
    process.env.TOKEN_ENCRYPTION_KEY = Buffer.from('short').toString('base64');
    const { encryptToken } = await getCrypto();
    expect(() => encryptToken('x')).toThrow('must be 32 bytes');
  });
});
