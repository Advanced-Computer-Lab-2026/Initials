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

// Picture for a slot where some teammates are busy: two of them are in class at the board,
// the free teammate waits beside a ticking clock. Decorative; motion stops with prefers-reduced-motion.
function Blob({ x, y, color, focused, sad, className, style }) {
  const eyeY = focused ? y - 10 : y - 7 // focused teammates look up at the board
  return (
    <g className={className} style={style}>
      <ellipse cx={x} cy={y} rx={19} ry={23} fill={color} />
      <circle cx={x - 6} cy={eyeY} r={2.4} className="eval-ill-ink" />
      <circle cx={x + 6} cy={eyeY} r={2.4} className="eval-ill-ink" />
      <circle cx={x - 11} cy={y} r={3} fill="#fff" opacity="0.35" />
      <circle cx={x + 11} cy={y} r={3} fill="#fff" opacity="0.35" />
      <path d={sad ? `M${x - 5} ${y + 3} q5 -5 10 0` : focused ? `M${x - 4} ${y + 1} h8` : `M${x - 5} ${y} q5 5 10 0`} className="eval-ill-ink-line" strokeWidth="2" strokeLinecap="round" fill="none" />
    </g>
  )
}

export function BusyIllustration() {
  return (
    <svg className="eval-ill eval-ill-busy" viewBox="0 0 320 180" width="280" height="158" aria-hidden="true" focusable="false">
      <ellipse cx="160" cy="170" rx="140" ry="8" className="eval-ill-ground" />

      {/* Classroom board with chalk lines being written */}
      <rect x="128" y="14" width="160" height="84" rx="12" className="eval-ill-board" />
      <path d="M148 40 h80" className="eval-ill-chalk" pathLength="1" />
      <path d="M148 58 h112" className="eval-ill-chalk" pathLength="1" style={{ animationDelay: '0.6s' }} />
      <path d="M148 76 h56" className="eval-ill-chalk" pathLength="1" style={{ animationDelay: '1.2s' }} />

      {/* Busy teammates in class, behind the desk */}
      <Blob x={180} y={132} color="#f2b84b" focused className="eval-ill-nod" />
      <Blob x={240} y={132} color="#e9897e" focused className="eval-ill-nod" style={{ animationDelay: '-0.9s' }} />
      <rect x="150" y="140" width="122" height="12" rx="6" className="eval-ill-desk" />
      <rect x="158" y="150" width="5" height="16" rx="2" className="eval-ill-desk" />
      <rect x="259" y="150" width="5" height="16" rx="2" className="eval-ill-desk" />

      {/* Free teammate waiting with a clock */}
      <g>
        <circle cx="62" cy="54" r="19" className="eval-ill-clock-face" />
        <line x1="62" y1="54" x2="62" y2="45" className="eval-ill-clock-hand is-slow" />
        <line x1="62" y1="54" x2="62" y2="40" className="eval-ill-clock-hand is-fast" />
        <circle cx="62" cy="54" r="2.2" className="eval-ill-clock-dot" />
      </g>
      <Blob x={62} y={144} color="#2f8f6b" className="eval-ill-bob" />
      <g>
        {[90, 101, 112].map((cx, i) => <circle key={cx} cx={cx} cy={112} r={3.5} className="eval-ill-wait-dot" style={{ animationDelay: `${i * 0.18}s` }} />)}
      </g>
    </svg>
  )
}

// Picture for "registration closed": the calendar's slots are greyed out, a padlock drops and
// clicks shut on it, and the team reacts. Decorative; motion stops with prefers-reduced-motion.
const CLOSED_COLUMNS = [98, 142, 186]
const CLOSED_ROWS = [74, 100, 126]

export function ClosedIllustration() {
  return (
    <svg className="eval-ill eval-ill-closed" viewBox="0 0 320 200" width="260" height="163" aria-hidden="true" focusable="false">
      <ellipse cx="160" cy="190" rx="132" ry="8" className="eval-ill-ground" />

      {/* Calendar with every slot greyed out */}
      <rect x="80" y="28" width="160" height="128" rx="14" className="eval-ill-card" />
      <path d="M80 42 a14 14 0 0 1 14 -14 h132 a14 14 0 0 1 14 14 v16 h-160 z" className="eval-ill-header" />
      <rect x="98" y="40" width="52" height="6" rx="3" fill="#fff" opacity="0.85" />
      <rect x="112" y="18" width="9" height="20" rx="4.5" className="eval-ill-ring" />
      <rect x="199" y="18" width="9" height="20" rx="4.5" className="eval-ill-ring" />
      {CLOSED_ROWS.map((y) => CLOSED_COLUMNS.map((x) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="36" height="16" rx="8" className="eval-ill-slot is-busy" />
      )))}

      {/* Padlock that drops onto the calendar and clicks shut */}
      <g className="eval-ill-lock">
        <path d="M147 112 v-10 a13 13 0 0 1 26 0 v10" className="eval-ill-shackle" />
        <rect x="138" y="108" width="44" height="36" rx="9" className="eval-ill-lock-body" />
        <circle cx="160" cy="122" r="4" fill="#fff" />
        <rect x="158.5" y="124" width="3" height="9" rx="1.5" fill="#fff" />
      </g>

      {/* Clock: the deadline has passed */}
      <circle cx="268" cy="46" r="19" className="eval-ill-clock-face" />
      <line x1="268" y1="46" x2="268" y2="37" className="eval-ill-clock-hand is-slow" />
      <line x1="268" y1="46" x2="268" y2="32" className="eval-ill-clock-hand is-fast" />
      <circle cx="268" cy="46" r="2.2" className="eval-ill-clock-dot" />

      {/* The team: one is sad (with a sweat drop), one shrugs */}
      <Blob x={52} y={166} color="#e9897e" sad className="eval-ill-bob" />
      <path d="M70 134 q5 7 0 11 q-5 -4 0 -11 z" className="eval-ill-drop" />
      <Blob x={270} y={166} color="#f2b84b" focused className="eval-ill-nod" style={{ animationDelay: '-0.6s' }} />
    </svg>
  )
}

// Picture for an open slot nobody has booked yet: the TA has a coffee at the desk, an "OPEN" sign
// swings on the wall and the clock ticks while they wait for a team. Decorative; motion stops with prefers-reduced-motion.
export function RelaxIllustration() {
  return (
    <svg className="eval-ill eval-ill-relax" viewBox="0 0 320 190" width="280" height="166" aria-hidden="true" focusable="false">
      <ellipse cx="160" cy="178" rx="140" ry="8" className="eval-ill-ground" />

      {/* "OPEN" sign swinging on a nail */}
      <g className="eval-ill-sign">
        <path d="M60 14 L38 40 M60 14 L82 40" className="eval-ill-sign-string" />
        <rect x="28" y="38" width="64" height="28" rx="7" className="eval-ill-sign-board" />
        <text x="60" y="57" textAnchor="middle" className="eval-ill-sign-text">OPEN</text>
      </g>
      <circle cx="60" cy="14" r="3" className="eval-ill-ring" />

      {/* Wall clock */}
      <circle cx="268" cy="40" r="19" className="eval-ill-clock-face" />
      <line x1="268" y1="40" x2="268" y2="31" className="eval-ill-clock-hand is-slow" />
      <line x1="268" y1="40" x2="268" y2="26" className="eval-ill-clock-hand is-fast" />
      <circle cx="268" cy="40" r="2.2" className="eval-ill-clock-dot" />

      {/* The TA behind the desk, relaxed */}
      <g className="eval-ill-bob">
        <ellipse cx="162" cy="114" rx="24" ry="27" fill="#2f8f6b" />
        <path d="M150 104 q4 -3 8 0 M166 104 q4 -3 8 0" className="eval-ill-ink-line" strokeWidth="2" strokeLinecap="round" fill="none" />
        <circle cx="149" cy="114" r="3" fill="#fff" opacity="0.35" />
        <circle cx="175" cy="114" r="3" fill="#fff" opacity="0.35" />
        <path d="M156 116 q6 5 12 0" className="eval-ill-ink-line" strokeWidth="2" strokeLinecap="round" fill="none" />
      </g>

      {/* Coffee mug with rising steam */}
      <g className="eval-ill-steam">
        <path d="M110 108 q-5 -6 0 -12 q5 -6 0 -12" />
        <path d="M119 108 q-5 -6 0 -12 q5 -6 0 -12" style={{ animationDelay: '0.7s' }} />
      </g>
      <rect x="104" y="112" width="22" height="22" rx="5" className="eval-ill-mug" />
      <path d="M126 117 q9 0 9 7 q0 7 -9 7" className="eval-ill-mug-handle" />

      {/* Laptop with a blinking cursor */}
      <rect x="200" y="96" width="56" height="36" rx="5" className="eval-ill-ring" />
      <rect x="205" y="101" width="46" height="26" rx="2" className="eval-ill-screen" />
      <rect x="211" y="108" width="22" height="3" rx="1.5" className="eval-ill-screen-line" />
      <rect x="211" y="115" width="14" height="3" rx="1.5" className="eval-ill-screen-line" />
      <rect x="228" y="114" width="2" height="6" className="eval-ill-cursor" />
      <rect x="192" y="130" width="72" height="5" rx="2.5" className="eval-ill-desk" />

      {/* Desk */}
      <rect x="88" y="134" width="196" height="10" rx="5" className="eval-ill-ring" />
      <rect x="100" y="142" width="6" height="32" rx="3" className="eval-ill-ring" />
      <rect x="266" y="142" width="6" height="32" rx="3" className="eval-ill-ring" />
    </svg>
  )
}

// Picture for "every registered team has booked": a checklist ticks itself off row by row,
// then the team jumps for joy in party hats while confetti falls. Decorative; motion stops with prefers-reduced-motion.
const CHECK_ROWS = [70, 100, 130]
const CONFETTI = [
  { x: 24, color: '#f2b84b', delay: 0, speed: 3.2 }, { x: 46, color: '#e9897e', delay: 1.1, speed: 3.8 },
  { x: 70, color: '#2f8f6b', delay: 0.4, speed: 3.4 }, { x: 98, color: '#8fc3e0', delay: 1.8, speed: 4 },
  { x: 126, color: '#f2b84b', delay: 0.9, speed: 3.6 }, { x: 150, color: '#e9897e', delay: 2.4, speed: 3.1 },
  { x: 176, color: '#2f8f6b', delay: 0.2, speed: 3.9 }, { x: 200, color: '#8fc3e0', delay: 1.5, speed: 3.3 },
  { x: 224, color: '#f2b84b', delay: 2.1, speed: 3.7 }, { x: 248, color: '#e9897e', delay: 0.6, speed: 3.5 },
  { x: 272, color: '#2f8f6b', delay: 1.3, speed: 4.1 }, { x: 296, color: '#8fc3e0', delay: 2.7, speed: 3.2 },
]

function PartyBuddy({ x, color, hat, delay, arms }) {
  const y = 168
  return (
    <g className="eval-ill-jump" style={{ animationDelay: delay }}>
      {arms && <>
        <path d={`M${x - 16} ${y - 6} q-12 -10 -10 -26`} stroke={color} strokeWidth="7" strokeLinecap="round" fill="none" />
        <path d={`M${x + 16} ${y - 6} q12 -10 10 -26`} stroke={color} strokeWidth="7" strokeLinecap="round" fill="none" />
      </>}
      <ellipse cx={x} cy={y} rx={19} ry={23} fill={color} />
      <path d={`M${x - 10} ${y - 20} L${x} ${y - 44} L${x + 10} ${y - 20} z`} fill={hat} />
      <circle cx={x} cy={y - 45} r={3.5} fill="#fff" />
      <path d={`M${x - 8} ${y - 9} q2.5 -3 5 0 M${x + 3} ${y - 9} q2.5 -3 5 0`} className="eval-ill-ink-line" strokeWidth="2" strokeLinecap="round" fill="none" />
      <circle cx={x - 11} cy={y} r={3} fill="#fff" opacity="0.35" />
      <circle cx={x + 11} cy={y} r={3} fill="#fff" opacity="0.35" />
      <path d={`M${x - 6} ${y - 1} q6 8 12 0 z`} className="eval-ill-ink" />
    </g>
  )
}

export function AllBookedIllustration() {
  return (
    <svg className="eval-ill eval-ill-allbooked" viewBox="0 0 320 200" width="320" height="200" aria-hidden="true" focusable="false">
      <ellipse cx="160" cy="191" rx="142" ry="8" className="eval-ill-ground" />

      {/* Clipboard whose rows tick themselves off one by one */}
      <rect x="112" y="36" width="96" height="124" rx="12" className="eval-ill-card" />
      <rect x="138" y="27" width="44" height="17" rx="6" className="eval-ill-ring" />
      {CHECK_ROWS.map((y, i) => (
        <g key={y}>
          <circle cx="134" cy={y} r="10" className="eval-ill-tick-dot" style={{ animationDelay: `${i * 0.45}s` }} />
          <path d={`M129 ${y} l3.5 3.5 l7 -7`} className="eval-ill-tick" pathLength="1" style={{ animationDelay: `${i * 0.45}s` }} />
          <rect x="152" y={y - 3} width={i === 1 ? 32 : 42} height="6" rx="3" className="eval-ill-slot" />
        </g>
      ))}

      {/* The team celebrating */}
      <PartyBuddy x={50} color="#2f8f6b" hat="#f2b84b" delay="0s" />
      <PartyBuddy x={86} color="#f2b84b" hat="#e9897e" delay="0.12s" />
      <PartyBuddy x={262} color="#e9897e" hat="#2f8f6b" delay="0.24s" arms />

      {/* Confetti */}
      <g className="eval-ill-confetti">
        {CONFETTI.map((c, i) => (
          <rect key={c.x} x={c.x} y="-12" width={i % 3 === 0 ? 5 : 7} height={i % 3 === 0 ? 9 : 5} rx="1.5" fill={c.color}
            style={{ animationDelay: `${c.delay}s`, animationDuration: `${c.speed}s` }} />
        ))}
      </g>
    </svg>
  )
}
