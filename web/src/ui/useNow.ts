import { useEffect, useState } from 'react';

import { timing } from '../config';

// Re-renders relative times ("5m") without waiting for new data.
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => {
      setNow(Date.now());
    }, timing.clockTickMs);
    return () => {
      clearInterval(id);
    };
  }, []);
  return now;
}
