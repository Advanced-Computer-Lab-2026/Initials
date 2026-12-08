// Empty-state picture for Feature 5: a calendar of evaluation slots is scanned one by one,
// one slot turns green with a check (a time when everyone is free) and the team cheers.
// Purely decorative; colours come from the theme, motion stops with prefers-reduced-motion.
const SLOT_COLUMNS = [86, 137, 188]
const SLOT_ROWS = [80, 108, 136]
const TARGET = '188-108'                       // the slot that is "found"
const BUSY = new Set(['137-80', '86-136'])     // grey: someone in the team has a class
const SCAN_ORDER = ['86-80', '188-80', '86-108', '137-108', '137-136', '188-136']

const BUDDIES = [
  { x: 44, color: '#2f8f6b', delay: '0s', bob: '0s' },
  { x: 86, color: '#f2b84b', delay: '0.08s', bob: '-0.8s' },
  { x: 274, color: '#e9897e', delay: '0.16s', bob: '-1.6s', waves: true },
]

function Buddy({ x, color, delay, bob, waves }) {
  return (
    <g className="eval-ill-cheer" style={{ animationDelay: delay }}>
      <g className="eval-ill-bob" style={{ animationDelay: bob }}>
        {waves && <path className="eval-ill-wave" d={`M${x + 14} 176 q12 -10 10 -26`} stroke={color} strokeWidth="7" strokeLinecap="round" fill="none" />}
        <ellipse cx={x} cy={182} rx={19} ry={23} fill={color} />
        <circle cx={x - 6} cy={175} r={2.4} className="eval-ill-ink" />
        <circle cx={x + 6} cy={175} r={2.4} className="eval-ill-ink" />
        <circle cx={x - 11} cy={182} r={3} fill="#fff" opacity="0.35" />
        <circle cx={x + 11} cy={182} r={3} fill="#fff" opacity="0.35" />
        <path d={`M${x - 5} 182 q5 5 10 0`} className="eval-ill-ink-line" strokeWidth="2" strokeLinecap="round" fill="none" />
      </g>
    </g>
  )
}

export default function EvaluationsIllustration() {
  return (
    <svg className="eval-ill" viewBox="0 0 320 220" width="300" height="206" aria-hidden="true" focusable="false">
      <ellipse cx="160" cy="207" rx="140" ry="9" className="eval-ill-ground" />

      {/* Calendar card */}
      <rect x="70" y="30" width="180" height="146" rx="16" className="eval-ill-card" />
      <path d="M70 46 a16 16 0 0 1 16 -16 h148 a16 16 0 0 1 16 16 v18 h-180 z" className="eval-ill-header" />
      <rect x="90" y="43" width="58" height="7" rx="3.5" fill="#fff" opacity="0.85" />
      <rect x="154" y="43" width="22" height="7" rx="3.5" fill="#fff" opacity="0.5" />
      <rect x="108" y="20" width="9" height="20" rx="4.5" className="eval-ill-ring" />
      <rect x="203" y="20" width="9" height="20" rx="4.5" className="eval-ill-ring" />

      {SLOT_ROWS.map((y) => SLOT_COLUMNS.map((x) => {
        const key = `${x}-${y}`
        if (key === TARGET) return null
        const order = SCAN_ORDER.indexOf(key)
        return (
          <rect key={key} x={x} y={y} width="46" height="20" rx="10"
            className={BUSY.has(key) ? 'eval-ill-slot is-busy' : 'eval-ill-slot is-scan'}
            style={order >= 0 ? { animationDelay: `${order * 0.32}s` } : undefined} />
        )
      }))}

      {/* The slot that works for everyone */}
      <rect x="188" y="108" width="46" height="20" rx="10" className="eval-ill-slot is-found" />
      <path d="M202 118 l6 6 l12 -12" className="eval-ill-check" pathLength="1" />
      <g className="eval-ill-sparkles">
        <path d="M244 96 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 z" />
        <path d="M182 100 l1.5 3.5 l3.5 1.5 l-3.5 1.5 l-1.5 3.5 l-1.5 -3.5 l-3.5 -1.5 l3.5 -1.5 z" />
        <path d="M240 134 l1.2 2.8 l2.8 1.2 l-2.8 1.2 l-1.2 2.8 l-1.2 -2.8 l-2.8 -1.2 l2.8 -1.2 z" />
      </g>

      {/* Ticking clock */}
      <g className="eval-ill-clock">
        <circle cx="268" cy="40" r="19" className="eval-ill-clock-face" />
        <line x1="268" y1="40" x2="268" y2="31" className="eval-ill-clock-hand is-slow" />
        <line x1="268" y1="40" x2="268" y2="26" className="eval-ill-clock-hand is-fast" />
        <circle cx="268" cy="40" r="2.2" className="eval-ill-clock-dot" />
      </g>

      {BUDDIES.map((buddy) => <Buddy key={buddy.x} {...buddy} />)}
    </svg>
  )
}
