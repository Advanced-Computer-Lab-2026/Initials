import { courseLabel, formatEGP, formatNumber, statusLabel } from './extraHoursFormat'
import './ExtraHours.css'

export function Badge({ tone = 'neutral', children }) {
  return <span className={`badge badge-${tone}`}>{children}</span>
}

const DECISION_TONES = { Pending: 'warning', Approved: 'success', Rejected: 'danger', Withdrawn: 'neutral' }
const STATUS_TONES = {
  NotApplicable: 'neutral',
  AwaitingPaymentChoice: 'warning',
  Paid: 'success',
  DeferredToNextInstallment: 'neutral',
  Failed: 'danger',
  Cancelled: 'danger',
  Refunded: 'neutral',
}

export function DecisionBadge({ decision }) {
  return <Badge tone={DECISION_TONES[decision] || 'neutral'}>{decision}</Badge>
}

export function SettlementBadge({ status }) {
  return <Badge tone={STATUS_TONES[status] || 'neutral'}>{statusLabel(status)}</Badge>
}

export function CostTable({ courses = [], totalHours, totalCost }) {
  return (
    <div className="table-wrap extra-cost-table">
      <table className="data-table">
        <caption>Cost of the requested courses</caption>
        <thead>
          <tr>
            <th className="extra-cost-course">Course</th>
            <th className="num">Credit hours</th>
            <th className="num">Extra hours</th>
            <th>Type</th>
            <th className="num">Rate (EGP/h)</th>
            <th className="num">Subtotal (EGP)</th>
          </tr>
        </thead>
        <tbody>
          {courses.map((row, index) => (
            <tr key={`${row.courseId ?? row.course?.id ?? 'course'}-${index}`}>
              <td className="extra-cost-course"><strong>{row.courseCode ?? row.course?.courseCode ?? courseLabel(row)}</strong>
                {(row.name ?? row.course?.name) && <span>{row.name ?? row.course?.name}</span>}
              </td>
              <td className="num" data-label="Credit hours">{formatNumber(row.creditHours)}</td>
              <td className="num" data-label="Extra hours">{formatNumber(row.requestedHours ?? row.creditHours)}</td>
              <td data-label="Type">{row.isRepeat ? 'Repeat' : 'New'}</td>
              <td className="num" data-label="Rate (EGP/h)">{formatNumber(row.pricePerHour)}</td>
              <td className="num" data-label="Subtotal (EGP)">{formatNumber(row.subtotal)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td />
            <td className="num" data-label="Extra hours">{formatNumber(totalHours)}</td>
            <td />
            <td />
            <td className="num" data-label="Total cost"><strong>{formatEGP(totalCost)}</strong></td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

const yesNo = (value) => (value === true ? 'Yes' : value === false ? 'No' : '—')
const hours = (value) => (value != null ? `${value} hours` : '—')

export function EligibilitySummary({ eligibility }) {
  if (!eligibility) {
    return <p className="muted">No eligibility check was saved for this request.</p>
  }
  const rows = [
    ['Semester', formatNumber(eligibility.semester)],
    ['GPA', typeof eligibility.gpa === 'number' ? eligibility.gpa.toFixed(2) : '—'],
    ['On probation', yesNo(eligibility.onProbation)],
    ['Standard allowance', hours(eligibility.standardAllowance)],
    ...(eligibility.selectedHours != null ? [['Selected in saved draft', hours(eligibility.selectedHours)], ...(eligibility.projectedHours != null ? [['Total with requested courses', hours(eligibility.projectedHours)]] : []), ['Extra hours needed', hours(eligibility.extraHoursNeeded)], ['Requested extra hours', hours(eligibility.requestedHours)]] : []),
    ['Extra hours already active', hours(eligibility.currentExtraHours)],
    ['Graduating within one year', yesNo(eligibility.graduatingWithinYear)],
    ['Maximum total allowed', hours(eligibility.maxTotalAllowed)],
  ]
  return (
    <>
      <dl className="eh-facts">
        {rows.map(([term, value]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {eligibility.reasons?.length > 0 && (
        <ul className="eh-reasons">
          {eligibility.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
    </>
  )
}

export function StateMessage({ title, children, action, tone = 'neutral' }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={'state state-boxed' + (tone === 'error' ? ' is-error' : '')}>
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}
