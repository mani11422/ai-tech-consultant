import { clearPasscode, readPasscode } from '../api/passcode';

export interface GateState {
  required: boolean;
  // A stored passcode was sent and the server still answered 401.
  rejected: boolean;
}

export interface PasscodeGate {
  getState: () => GateState;
  subscribe: (listener: () => void) => () => void;
  require: () => void;
  satisfy: () => void;
}

export function createPasscodeGate(): PasscodeGate {
  let state: GateState = { required: false, rejected: false };
  const listeners = new Set<() => void>();
  const set = (next: GateState) => {
    state = next;
    listeners.forEach((listener) => {
      listener();
    });
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    require() {
      if (state.required) {
        return;
      }
      const rejected = readPasscode() !== null;
      if (rejected) {
        clearPasscode();
      }
      set({ required: true, rejected });
    },
    satisfy() {
      set({ required: false, rejected: false });
    },
  };
}
