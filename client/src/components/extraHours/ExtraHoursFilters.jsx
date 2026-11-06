// Req 86: the four filter dropdowns plus 'Clear filters'. The page owns the values (they live
// in the URL); this component only shows them and reports changes.
import {
  DECISIONS,
  SETTLEMENT_OPTIONS,
  SETTLEMENT_STATUSES,
  disabledStyle,
  optionLabel,
  statusLabel,
  styles,
} from './extraHoursFormat'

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
      <label style={styles.label}>
        Advisor
        <select
          style={styles.input}
          value={values.advisor}
          onChange={(e) => onChange('advisor', e.target.value)}
          disabled={advisorsStatus === 'loading'}
        >
          <option value="">{advisorsStatus === 'loading' ? 'Loading advisors…' : 'All'}</option>
          {/* Keeps the dropdown honest if the URL holds an id that is not in the list. */}
          {!advisorKnown && <option value={values.advisor}>Unknown advisor</option>}
          {advisors.map((advisor) => (
            <option key={advisor.id} value={advisor.id}>
              {advisor.fullName || advisor.email}
            </option>
          ))}
        </select>
        {advisorsStatus === 'error' && (
          <span style={{ ...styles.errorText, fontSize: 13, fontWeight: 400 }}>Could not load advisors.</span>
        )}
      </label>

      <label style={styles.label}>
        Decision
        <select style={styles.input} value={values.decision} onChange={(e) => onChange('decision', e.target.value)}>
          <option value="">All</option>
          {DECISIONS.map((decision) => (
            <option key={decision} value={decision}>
              {decision}
            </option>
          ))}
        </select>
      </label>

      <label style={styles.label}>
        Settlement option
        <select
          style={styles.input}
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

      <label style={styles.label}>
        Settlement status
        <select
          style={styles.input}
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
        style={{ ...styles.secondaryButton, ...(canClear ? {} : disabledStyle) }}
        onClick={onClear}
        disabled={!canClear}
      >
        Clear filters
      </button>
    </div>
  )
}
