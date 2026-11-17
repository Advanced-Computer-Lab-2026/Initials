import { DECISIONS, SETTLEMENT_OPTIONS, SETTLEMENT_STATUSES, optionLabel, statusLabel } from './extraHoursFormat'

export default function ExtraHoursFilters({ values, advisors, advisorsStatus, onChange, onClear, canClear }) {
  const advisorKnown = !values.advisor || advisors.some((a) => String(a.id) === values.advisor)

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
        gap: 12,
        alignItems: 'end',
      }}
    >
      <label className="field">
        Advisor
        <select
          
          value={values.advisor}
          onChange={(e) => onChange('advisor', e.target.value)}
          disabled={advisorsStatus === 'loading'}
        >
          <option value="">{advisorsStatus === 'loading' ? 'Loading advisors…' : 'All'}</option>
          {!advisorKnown && <option value={values.advisor}>Unknown advisor</option>}
          {advisors.map((advisor) => (
            <option key={advisor.id} value={advisor.id}>
              {advisor.fullName || advisor.email}
            </option>
          ))}
        </select>
        {advisorsStatus === 'error' && (
          <span className="text-danger" style={{ fontSize: 13, fontWeight: 400 }}>Could not load advisors.</span>
        )}
      </label>

      <label className="field">
        Decision
        <select  value={values.decision} onChange={(e) => onChange('decision', e.target.value)}>
          <option value="">All</option>
          {DECISIONS.map((decision) => (
            <option key={decision} value={decision}>
              {decision}
            </option>
          ))}
        </select>
      </label>

      <label className="field">
        Settlement option
        <select
          
          value={values.settlementOption}
          onChange={(e) => onChange('settlementOption', e.target.value)}
        >
          <option value="">All</option>
          {SETTLEMENT_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {optionLabel(option)}
            </option>
          ))}
        </select>
      </label>

      <label className="field">
        Settlement status
        <select
          
          value={values.settlementStatus}
          onChange={(e) => onChange('settlementStatus', e.target.value)}
        >
          <option value="">All</option>
          {SETTLEMENT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {statusLabel(status)}
            </option>
          ))}
        </select>
      </label>

      <button
        type="button"
        className="btn btn-secondary"
        onClick={onClear}
        disabled={!canClear}
      >
        Clear filters
      </button>
    </div>
  )
}
