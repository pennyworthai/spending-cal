import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearPinPasscode,
  hasPinConfigured,
  setPinPasscode,
  verifyPinPasscode,
} from '../pinLock';

describe('4-digit PIN lock', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('stores salted hash and verifies matching vs wrong PIN', async () => {
    expect(hasPinConfigured('user_1')).toBe(false);
    await setPinPasscode('2580', 'user_1');
    expect(hasPinConfigured('user_1')).toBe(true);

    expect(await verifyPinPasscode('2580', 'user_1')).toBe(true);
    expect(await verifyPinPasscode('0000', 'user_1')).toBe(false);

    clearPinPasscode('user_1');
    expect(hasPinConfigured('user_1')).toBe(false);
  });

  it('rejects non-4-digit PINs', async () => {
    await expect(setPinPasscode('12a', 'local')).rejects.toThrow(/4 digits/i);
  });
});
