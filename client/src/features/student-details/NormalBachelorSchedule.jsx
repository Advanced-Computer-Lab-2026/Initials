import { useState } from 'react'
import AdvisingDraftCard from './AdvisingDraftCard'
import BachelorProjectCard from './BachelorProjectCard'
import BachelorStatusNotice from './BachelorStatusNotice'

export default function NormalBachelorSchedule({ student, onSaved }) {
  const [eligible, setEligible] = useState(false)
  const inactive = String(student.accountStatus).toLowerCase() === 'inactive'

  return <section className="panel advising-workspace">
    <div className="panel-header"><div><h2>Bachelor and coursework semesters</h2><p>Take the project in semester 8, or move it to semester 10 and take semester-10 coursework in semester 8.</p></div></div>
    {inactive ? <div className="panel-body">
      <BachelorStatusNotice title="Activate this account to start scheduling" hint="Ask an administrator to reactivate the student’s account, then return here.">
        Bachelor scheduling is unavailable while this student’s account is inactive.
      </BachelorStatusNotice>
    </div> : <>
      <BachelorProjectCard studentId={student.id} onSaved={onSaved} onEligibilityChange={setEligible} />
      {eligible && <AdvisingDraftCard studentId={student.id} />}
    </>}
  </section>
}
