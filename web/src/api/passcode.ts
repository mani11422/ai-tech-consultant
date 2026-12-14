export const passcodeHeader = 'X-Demo-Passcode';

const storageKey = 'atc.passcode';

export function readPasscode(): string | null {
  return sessionStorage.getItem(storageKey);
}

export function savePasscode(value: string): void {
  sessionStorage.setItem(storageKey, value);
}

export function clearPasscode(): void {
  sessionStorage.removeItem(storageKey);
}
