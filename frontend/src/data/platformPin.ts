export interface PlatformPinState {
  /** Demo-only hash. Real backend: bcrypt/scrypt. */
  hash: string;
  rotatedAt: string;
  rotatedBy: string;
  rotatedByName: string;
}

const PIN_KEY = 'chschool-platform-pin';

export function hashPin(pin: string): string {
  // Demo-only. Do NOT use in production.
  return btoa(`schoolos-pin-salt:${pin}`);
}

export function verifyPin(pin: string, state: PlatformPinState): boolean {
  return hashPin(pin) === state.hash;
}

export function loadPlatformPin(): PlatformPinState | null {
  try {
    const raw = localStorage.getItem(PIN_KEY);
    return raw ? (JSON.parse(raw) as PlatformPinState) : null;
  } catch {
    return null;
  }
}

export function savePlatformPin(state: PlatformPinState): void {
  localStorage.setItem(PIN_KEY, JSON.stringify(state));
}

export function generatePin(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}
