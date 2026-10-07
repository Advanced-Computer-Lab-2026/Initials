import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from './api'
import { useStoredState } from './hooks/useStoredState'

// ============================================================
// TEMPORARY development session.
// Holds the selected term and "logged-in" student until the Auth
// team's login exists. Replace `studentId` with the real user from
// the auth context and delete the DevBar when that happens.
// ============================================================

const DevSessionContext = createContext(null);

export function DevSessionProvider({ children }) {
  const [termId, setTermId] = useStoredState('schedule.dev.termId', '');
  const [studentId, setStudentId] = useStoredState('schedule.dev.studentId', '');

  const [terms, setTerms] = useState([]);
  const [students, setStudents] = useState([]);
  const [lookupError, setLookupError] = useState(null);
  const [studentsNonce, setStudentsNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    api('/schedule-lookups/terms', { signal: controller.signal })
      .then(({ terms: list }) => {
        setTerms(list);
        setLookupError(null);
        setTermId((current) =>
          list.some((term) => term.id === current) ? current : (list[0]?.id ?? ''),
        );
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setLookupError(error);
      });

    return () => controller.abort();
  }, [setTermId]);

  useEffect(() => {
    const controller = new AbortController();
    const query = termId ? `?termId=${termId}` : '';

    api(`/schedule-lookups/students${query}`, { signal: controller.signal })
      .then(({ students: list }) => {
        setStudents(list);
        setStudentId((current) =>
          list.some((student) => student.id === current) ? current : (list[0]?.id ?? ''),
        );
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setLookupError(error);
      });

    return () => controller.abort();
  }, [termId, studentsNonce, setStudentId]);

  const reloadStudents = useCallback(() => setStudentsNonce((value) => value + 1), []);

  const value = useMemo(
    () => ({
      termId,
      setTermId,
      studentId,
      setStudentId,
      terms,
      students,
      term: terms.find((term) => term.id === termId) ?? null,
      student: students.find((student) => student.id === studentId) ?? null,
      lookupError,
      reloadStudents,
    }),
    [termId, setTermId, studentId, setStudentId, terms, students, lookupError, reloadStudents],
  );

  return <DevSessionContext.Provider value={value}>{children}</DevSessionContext.Provider>;
}

export function useDevSession() {
  const context = useContext(DevSessionContext);
  if (!context) {
    throw new Error('useDevSession must be used inside <DevSessionProvider>');
  }
  return context;
}
