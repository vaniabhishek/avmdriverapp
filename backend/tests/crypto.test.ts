import { describe, expect, it } from 'vitest';
import { hashAccessKey, sha256Hex, verifyAccessKey } from '../src/shared/utils/crypto.js';

describe('crypto utils', () => {
  it('hashes and verifies admin access keys securely', async () => {
    const hash = await hashAccessKey('AnshulAdmin#2026');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(await verifyAccessKey('AnshulAdmin#2026', hash)).toBe(true);
    expect(await verifyAccessKey('WrongKey', hash)).toBe(false);
    expect(await verifyAccessKey('AnshulAdmin#2026', 'invalid-format')).toBe(false);
  });

  it('computes deterministic sha256 hex digest', () => {
    const digest = sha256Hex(Buffer.from('receipt-bytes'));
    expect(digest).toHaveLength(64);
    expect(digest).toBe(sha256Hex(Buffer.from('receipt-bytes')));
  });
});
