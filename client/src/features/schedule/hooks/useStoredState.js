import { useEffect, useState } from 'react'

// useState that survives a page refresh (used for the dev identity only).
export function useStoredState(key, initialValue) {
  const [value, setValue] = useState(() => {
    try {
      const stored = window.localStorage.getItem(key);
      return stored !== null ? JSON.parse(stored) : initialValue;
    } catch {
      return initialValue;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage unavailable; the value still works for this session.
    }
  }, [key, value]);

  return [value, setValue];
}
