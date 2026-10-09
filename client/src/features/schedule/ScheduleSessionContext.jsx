import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { api } from './api'
import { useStoredState } from './hooks/useStoredState'

// What every schedule screen needs to know: the selected term, and who is signed in.
// A student only ever sees their own data; a coordinator also gets the student list.
const ScheduleSessionContext = createContext(null);

export function ScheduleSessionProvider({ children }) {
  const { user } = useAuth();
  const isCoordinator = user.role === 'coordinator';
  const studentId = user.role === 'student' ? (user.id || user._id) : '';

  const [termId, setTermId] = useStoredState('schedule.termId', '');
  const [terms, setTerms] = useState([]);
  const [termsLoading, setTermsLoading] = useState(true);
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
          // Keep the term the user last chose; otherwise start on the current term.
          list.some((term) => term.id === current) ? current : ((list.find((term) => term.isCurrent) ?? list[0])?.id ?? ''),
        );
        setTermsLoading(false);
      })
      .catch((error) => {
        if (error.name === 'AbortError') return;
        setLookupError(error);
        setTermsLoading(false);
      });
    return () => controller.abort();
  }, [setTermId]);

  // Only the coordinator screens list students, and only a coordinator may load them.
  useEffect(() => {
    if (!isCoordinator) return undefined;
    const controller = new AbortController();
    const query = termId ? `?termId=${termId}` : '';
    api(`/schedule-lookups/students${query}`, { signal: controller.signal })
      .then(({ students: list }) => setStudents(list))
      .catch((error) => {
        if (error.name !== 'AbortError') setLookupError(error);
      });
    return () => controller.abort();
  }, [isCoordinator, termId, studentsNonce]);

  const reloadStudents = useCallback(() => setStudentsNonce((value) => value + 1), []);

  const value = useMemo(
    () => ({
      termId,
      setTermId,
      studentId,
      terms,
      termsLoading,
      students,
      term: terms.find((term) => term.id === termId) ?? null,
      lookupError,
      reloadStudents,
    }),
    [termId, setTermId, studentId, terms, termsLoading, students, lookupError, reloadStudents],
  );

  return <ScheduleSessionContext.Provider value={value}>{children}</ScheduleSessionContext.Provider>;
}

export function useScheduleSession() {
  const context = useContext(ScheduleSessionContext);
  if (!context) {
    throw new Error('useScheduleSession must be used inside <ScheduleSessionProvider>');
  }
  return context;
}
