import { useDevSession } from '../DevSessionContext'
import { placementLabel } from '../utils/groups'

// TEMPORARY: stands in for login. Delete once authentication exists.
export default function DevBar() {
  const { terms, termId, setTermId, students, studentId, setStudentId, lookupError } = useDevSession();

  const selectClass =
    'rounded-md border border-white/20 bg-white/10 px-2 py-1 text-sm text-white [&>option]:text-ink';

  return (
    <div className="bg-ink text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2 sm:px-6">
        <p className="text-xs text-white/70">Development mode: pick who you are until login is ready</p>

        {lookupError ? (
          <p className="text-sm text-red-200">
            {lookupError.message} Start the server with <code>npm run dev</code> inside <code>server</code>.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-2 text-sm">
              Term
              <select className={selectClass} value={termId} onChange={(event) => setTermId(event.target.value)}>
                {terms.length === 0 && <option value="">No terms</option>}
                {terms.map((term) => (
                  <option key={term.id} value={term.id}>
                    {term.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-2 text-sm">
              Student
              <select className={selectClass} value={studentId} onChange={(event) => setStudentId(event.target.value)}>
                {students.length === 0 && <option value="">No students</option>}
                {students.map((student) => (
                  <option key={student.id} value={student.id}>
                    {student.fullName} ({student.studentType}
                    {student.currentGroup ? `, ${placementLabel(student.currentGroup).toLowerCase()}` : ', no schedule'})
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
