import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { useDevSession } from '../DevSessionContext'

/**
 * Fetches `path` whenever it changes. Pass `null` to skip fetching.
 * With { asStudent: true } the request is sent as the selected dev student.
 */
export function useApiQuery(path, { asStudent = false } = {}) {
  const { studentId } = useDevSession();
  const actingStudent = asStudent ? studentId : null;

  const [state, setState] = useState({
    data: null,
    error: null,
    loading: Boolean(path),
  });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!path) {
      setState({ data: null, error: null, loading: false });
      return undefined;
    }

    const controller = new AbortController();
    setState((previous) => ({ data: previous.data, error: null, loading: true }));

    api(path, { signal: controller.signal, studentId: actingStudent })
      .then((data) => setState({ data, error: null, loading: false }))
      .catch((error) => {
        if (error.name === 'AbortError') return;
        setState({ data: null, error, loading: false });
      });

    return () => controller.abort();
  }, [path, actingStudent, nonce]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);

  return { ...state, reload };
}
