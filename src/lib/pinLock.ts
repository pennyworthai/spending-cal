const PIN_KEY_PREFIX = 'rupeeflow_pin_hash_v1_';

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hash for non-HTTPS test environments without SubtleCrypto
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

export function hasPinConfigured(scope = 'local'): boolean {
  try {
    return Boolean(window.localStorage.getItem(`${PIN_KEY_PREFIX}${scope}`));
  } catch {
    return false;
  }
}

export async function setPinPasscode(pin: string, scope = 'local'): Promise<void> {
  const normalized = pin.trim();
  if (!/^\d{4}$/.test(normalized)) {
    throw new Error('PIN must be exactly 4 digits.');
  }
  const hash = await sha256Hex(`rupeeflow:${scope}:${normalized}`);
  window.localStorage.setItem(`${PIN_KEY_PREFIX}${scope}`, hash);
}

export async function verifyPinPasscode(pin: string, scope = 'local'): Promise<boolean> {
  const stored = window.localStorage.getItem(`${PIN_KEY_PREFIX}${scope}`);
  if (!stored) return true;
  const hash = await sha256Hex(`rupeeflow:${scope}:${pin.trim()}`);
  return hash === stored;
}

export function clearPinPasscode(scope = 'local'): void {
  try {
    window.localStorage.removeItem(`${PIN_KEY_PREFIX}${scope}`);
  } catch {
    // ignore
  }
}
