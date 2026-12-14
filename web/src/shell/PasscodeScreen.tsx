import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, useSyncExternalStore, type SubmitEvent } from 'react';

import { savePasscode } from '../api/passcode';
import { Button } from '../ui/Button';
import styles from './PasscodeScreen.module.css';
import type { PasscodeGate } from './passcodeGate';

export function PasscodeScreen({ gate }: { gate: PasscodeGate }) {
  const state = useSyncExternalStore(gate.subscribe, gate.getState);
  const queryClient = useQueryClient();
  const [value, setValue] = useState('');
  const inputId = useId();
  const hintId = useId();

  if (!state.required) {
    return null;
  }

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    const passcode = value.trim();
    if (!passcode) {
      return;
    }
    savePasscode(passcode);
    setValue('');
    gate.satisfy();
    void queryClient.invalidateQueries();
  };

  return (
    <div className={styles.backdrop}>
      <form
        className={styles.panel}
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${inputId}-title`}
      >
        <h2 id={`${inputId}-title`} className={styles.title}>
          Passcode required
        </h2>
        <p id={hintId} className={styles.hint}>
          {state.rejected
            ? 'That passcode was not accepted. Check it and try again.'
            : 'This demo asks for a passcode before it changes anything. It is kept for this browser tab only.'}
        </p>
        <label htmlFor={inputId} className={styles.label}>
          Passcode
        </label>
        <input
          id={inputId}
          className={styles.input}
          type="password"
          autoComplete="current-password"
          // The gate interrupts whatever the user was doing, so the field should take focus.
          autoFocus
          aria-describedby={hintId}
          aria-invalid={state.rejected || undefined}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
          }}
        />
        <div className={styles.actions}>
          <Button variant="primary" type="submit" disabled={!value.trim()}>
            Continue
          </Button>
        </div>
      </form>
    </div>
  );
}
