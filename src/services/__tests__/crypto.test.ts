import { describe, expect, it } from 'vitest';
import { decryptJson, encryptJson, isEncryptedEnvelope } from '../crypto';

describe('crypto service (Web Crypto AES-GCM-256)', () => {
  it('encrypts and decrypts bilingual JSON payloads accurately', async () => {
    const sample = {
      user: 'miri',
      hebrewNote: 'פטור מאנגלית 134+',
      scores: [118, 129, 136],
    };
    const env = await encryptJson(sample, 'my-secret-passphrase');
    expect(isEncryptedEnvelope(env)).toBe(true);
    expect(env.ciphertext).not.toContain('miri');

    const decoded = await decryptJson<typeof sample>(env, 'my-secret-passphrase');
    expect(decoded).toEqual(sample);
  });

  it('produces unique salt & iv on every encryption', async () => {
    const a = await encryptJson({ x: 1 }, 'same-pass');
    const b = await encryptJson({ x: 1 }, 'same-pass');
    expect(a.salt).not.toBe(b.salt);
    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
  });

  it('rejects wrong passphrase and tampered ciphertext', async () => {
    const env = await encryptJson({ ok: true }, 'correct-pass');
    await expect(decryptJson(env, 'wrong-pass')).rejects.toThrow();

    const tampered = { ...env, ciphertext: env.ciphertext.slice(0, -4) + 'AAAA' };
    await expect(decryptJson(tampered, 'correct-pass')).rejects.toThrow();
  });

  it('identifies encrypted vs plain payloads with isEncryptedEnvelope', () => {
    expect(isEncryptedEnvelope({ version: 1, cards: [] })).toBe(false);
    expect(isEncryptedEnvelope(null)).toBe(false);
  });
});
