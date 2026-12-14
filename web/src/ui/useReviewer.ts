import { useState } from 'react';

const storageKey = 'atc.reviewer';

// The reviewer's name goes on every review, autonomy change and scope approval. It is remembered across
// sessions in this browser because it is not a secret.
export function useReviewer(): [string, (name: string) => void] {
  const [name, setName] = useState(() => localStorage.getItem(storageKey) ?? '');
  return [
    name,
    (next) => {
      setName(next);
      localStorage.setItem(storageKey, next);
    },
  ];
}
