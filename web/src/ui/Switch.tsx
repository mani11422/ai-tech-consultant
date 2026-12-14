import type { InputHTMLAttributes } from 'react';

import styles from './Switch.module.css';

// A native checkbox drawn as a switch, so keyboard, labels and forms work unchanged.
export function Switch(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'role'>) {
  return <input type="checkbox" role="switch" className={styles.switch} {...props} />;
}
