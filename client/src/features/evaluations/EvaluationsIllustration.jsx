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

// Pictures for the student's slot details. Same blobs and colours as the others; decorative only,
// and the motion stops with prefers-reduced-motion (the CSS then shows each story's last frame).
const TEAM_COLORS = ['#2f8f6b', '#f2b84b', '#e9897e', '#8fc3e0', '#b79be0']

// "Your team is booked here": a stamp presses a check onto the slot, sparkles pop and the team hops.
export function BookedIllustration() {
  return (
    <svg className="eval-ill eval-ill-booked" viewBox="0 0 320 190" width="300" height="178" aria-hidden="true" focusable="false">
      <ellipse cx="160" cy="180" rx="140" ry="8" className="eval-ill-ground" />

      {/* Calendar page with the team's slot */}
      <rect x="100" y="34" width="120" height="122" rx="14" className="eval-ill-card" />
      <path d="M100 48 a14 14 0 0 1 14 -14 h92 a14 14 0 0 1 14 14 v12 h-120 z" className="eval-ill-header" />
      <rect x="116" y="43" width="44" height="6" rx="3" fill="#fff" opacity="0.85" />
      <rect x="126" y="24" width="9" height="20" rx="4.5" className="eval-ill-ring" />
      <rect x="185" y="24" width="9" height="20" rx="4.5" className="eval-ill-ring" />
      <rect x="116" y="76" width="88" height="28" rx="14" className="eval-ill-booked-slot" />
      <path d="M152 90 l5 5 l10 -10" className="eval-ill-booked-check" pathLength="1" />
      <rect x="116" y="116" width="40" height="14" rx="7" className="eval-ill-slot" />
      <rect x="164" y="116" width="40" height="14" rx="7" className="eval-ill-slot" />
      <rect x="116" y="136" width="40" height="10" rx="5" className="eval-ill-slot" />

      {/* Stamp that comes down on the slot */}
      <g className="eval-ill-stamp">
        <circle cx="160" cy="44" r="9" className="eval-ill-stamp-handle" />
        <rect x="155" y="50" width="10" height="16" rx="3" className="eval-ill-stamp-handle" />
        <rect x="140" y="64" width="40" height="12" rx="4" className="eval-ill-stamp-base" />
      </g>

      {/* Sparkles when the stamp lifts */}
      <g className="eval-ill-pop">
        <path d="M106 70 l3 -9 l3 9 l9 3 l-9 3 l-3 9 l-3 -9 l-9 -3 z" />
        <path d="M212 66 l2 -6 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2 z" style={{ animationDelay: '0.1s' }} />
        <path d="M216 104 l2 -6 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2 z" style={{ animationDelay: '0.2s' }} />
      </g>

      {/* The team, hopping when the slot is stamped */}
      <g className="eval-ill-hop"><Blob x={44} y={156} color={TEAM_COLORS[0]} /></g>
      <g className="eval-ill-hop" style={{ animationDelay: '0.1s' }}><Blob x={78} y={160} color={TEAM_COLORS[1]} /></g>
      <g className="eval-ill-hop" style={{ animationDelay: '0.2s' }}><Blob x={268} y={158} color={TEAM_COLORS[2]} /></g>
    </svg>
  )
}

// "All N members are free": one blob per member holding hands; a green check pops above each in turn,
// then the whole team hops together.
export function AllFreeIllustration({ members = 3 }) {
  const count = Math.min(Math.max(members, 1), TEAM_COLORS.length)
  const gap = 58
  const xs = Array.from({ length: count }, (_, i) => 160 + (i - (count - 1) / 2) * gap)
  return (
    <svg className="eval-ill eval-ill-free" viewBox="0 60 320 120" width="300" height="113" aria-hidden="true" focusable="false">
      <ellipse cx="160" cy="170" rx="140" ry="8" className="eval-ill-ground" />
      {xs.map((x, i) => (
        <g key={x} className="eval-ill-hop-free">
          {i < count - 1 && <path d={`M${x + 17} ${150} q${gap / 2 - 17} 12 ${gap - 34} 0`} stroke={TEAM_COLORS[i]} strokeWidth="6" strokeLinecap="round" fill="none" />}
          <Blob x={x} y={146} color={TEAM_COLORS[i]} />
          <g className="eval-ill-free-tick" style={{ animationDelay: `${i * 0.3}s` }}>
            <path d={`M${x} 112 l-5 -8 h10 z`} className="eval-ill-free-bubble" />
            <circle cx={x} cy={92} r={14} className="eval-ill-free-bubble" />
            <path d={`M${x - 6} 92 l4 4 l8 -8`} className="eval-ill-free-check" />
          </g>
        </g>
      ))}
    </svg>
  )
}

// "Another team booked this slot": the other team sits behind a TAKEN card, chatting,
// while your team looks on puzzled.
export function TakenIllustration() {
  return (
    <svg className="eval-ill eval-ill-taken" viewBox="0 56 320 134" width="300" height="126" aria-hidden="true" focusable="false">
      <ellipse cx="160" cy="180" rx="140" ry="8" className="eval-ill-ground" />

      {/* The other team, chatting behind their table */}
      <Blob x={196} y={116} color="#8fc3e0" className="eval-ill-nod" />
      <Blob x={258} y={116} color="#b79be0" className="eval-ill-nod" style={{ animationDelay: '-0.9s' }} />
      <path d="M212 70 h36 a8 8 0 0 1 8 8 v10 a8 8 0 0 1 -8 8 h-24 l-8 7 v-7 h-4 a8 8 0 0 1 -8 -8 v-10 a8 8 0 0 1 8 -8 z" className="eval-ill-card" />
      {[222, 232, 242].map((cx, i) => <circle key={cx} cx={cx} cy={83} r={3} className="eval-ill-wait-dot" style={{ animationDelay: `${i * 0.18}s` }} />)}
      <rect x="160" y="130" width="138" height="10" rx="5" className="eval-ill-ring" />
      <rect x="170" y="138" width="6" height="36" rx="3" className="eval-ill-ring" />
      <rect x="282" y="138" width="6" height="36" rx="3" className="eval-ill-ring" />

      {/* TAKEN card on the table */}
      <g className="eval-ill-taken-card">
        <path d="M206 130 l5 -24 h28 l5 24 z" className="eval-ill-taken-sign" />
        <text x="225" y="123" textAnchor="middle" className="eval-ill-taken-text">TAKEN</text>
      </g>

      {/* Your team, puzzled */}
      <Blob x={56} y={156} color="#2f8f6b" sad className="eval-ill-bob" />
      <Blob x={100} y={160} color="#f2b84b" focused className="eval-ill-bob" style={{ animationDelay: '-1.2s' }} />
      <text x="70" y="118" className="eval-ill-question">?</text>
      <text x="114" y="124" className="eval-ill-question" style={{ animationDelay: '0.5s' }}>?</text>
    </svg>
  )
}

// "Register your team first": empty dashed seats fill one by one as teammates pop in,
// then a calendar beside them unlocks its slots. Decorative; motion stops with prefers-reduced-motion.
const SEATS = [92, 148, 204]

export function TeamUpIllustration() {
  return (
    <svg className="eval-ill eval-ill-teamup" viewBox="0 20 320 170" width="300" height="159" aria-hidden="true" focusable="false">
      <ellipse cx="160" cy="180" rx="140" ry="8" className="eval-ill-ground" />

      {/* Small calendar whose slots appear once the team is complete */}
      <rect x="232" y="40" width="64" height="62" rx="10" className="eval-ill-card" />
      <path d="M232 50 a10 10 0 0 1 10 -10 h44 a10 10 0 0 1 10 10 v8 h-64 z" className="eval-ill-header" />
      <rect x="246" y="32" width="6" height="14" rx="3" className="eval-ill-ring" />
      <rect x="276" y="32" width="6" height="14" rx="3" className="eval-ill-ring" />
      {[70, 84].map((y) => [242, 268].map((x) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="18" height="9" rx="4.5" className="eval-ill-teamup-slot" />
      )))}

      {/* Dashed seats, each filled by a teammate in turn */}
      {SEATS.map((x, i) => (
        <g key={x}>
          <ellipse cx={x} cy={150} rx={17} ry={21} className="eval-ill-seat" />
          <g className="eval-ill-arrive" style={{ animationDelay: `${i * 0.45}s` }}>
            <Blob x={x} y={150} color={TEAM_COLORS[i]} />
          </g>
        </g>
      ))}

      {/* Plus signs hinting "add teammates" */}
      <g className="eval-ill-plus">
        <path d="M60 96 h10 M65 91 v10" />
        <path d="M120 84 h8 M124 80 v8" style={{ animationDelay: '0.4s' }} />
        <path d="M178 92 h10 M183 87 v10" style={{ animationDelay: '0.8s' }} />
      </g>
    </svg>
  )
}

// "No time works for the whole team": a magnifying glass checks the slots one by one, each turns
// red as it fails, the glass shakes "no" and the team is disappointed. Decorative; motion stops with prefers-reduced-motion.
const SEARCH_SLOTS = [88, 128, 168, 208]

export function NoMatchIllustration() {
  return (
    <svg className="eval-ill eval-ill-nomatch" viewBox="0 18 320 172" width="300" height="161" aria-hidden="true" focusable="false">
      <ellipse cx="160" cy="180" rx="140" ry="8" className="eval-ill-ground" />

      {/* Calendar card with one row of slots */}
      <rect x="72" y="38" width="176" height="96" rx="14" className="eval-ill-card" />
      <path d="M72 52 a14 14 0 0 1 14 -14 h148 a14 14 0 0 1 14 14 v10 h-176 z" className="eval-ill-header" />
      <rect x="88" y="46" width="48" height="6" rx="3" fill="#fff" opacity="0.85" />
      <rect x="104" y="28" width="9" height="20" rx="4.5" className="eval-ill-ring" />
      <rect x="207" y="28" width="9" height="20" rx="4.5" className="eval-ill-ring" />
      {SEARCH_SLOTS.map((x, i) => (
        <rect key={x} x={x} y="80" width="28" height="16" rx="8" className="eval-ill-search-slot" style={{ animationDelay: `${i * 0.6}s` }} />
      ))}
      <rect x="88" y="108" width="60" height="8" rx="4" className="eval-ill-slot" />
      <rect x="156" y="108" width="40" height="8" rx="4" className="eval-ill-slot" />

      {/* Magnifying glass moving across the slots, then shaking "no" */}
      <g className="eval-ill-glass">
        <line x1="112" y1="98" x2="124" y2="112" className="eval-ill-glass-handle" />
        <circle cx="102" cy="88" r="15" className="eval-ill-glass-lens" />
      </g>

      {/* The team, disappointed */}
      <Blob x={40} y={158} color="#2f8f6b" sad className="eval-ill-bob" />
      <path d="M58 126 q5 7 0 11 q-5 -4 0 -11 z" className="eval-ill-drop" />
      <Blob x={280} y={158} color="#f2b84b" sad className="eval-ill-bob" style={{ animationDelay: '-1.2s' }} />
    </svg>
  )
}

// "Slot closed by the staff": a striped barrier stands in front of the calendar, the slot behind it is
// struck through, a CLOSED sign swings above and the TA nods. Decorative; motion stops with prefers-reduced-motion.
export function ClosedSlotIllustration() {
  return (
    <svg className="eval-ill eval-ill-closedslot" viewBox="0 0 320 190" width="300" height="178" aria-hidden="true" focusable="false">
      <ellipse cx="160" cy="180" rx="140" ry="8" className="eval-ill-ground" />

      {/* Calendar behind the barrier; its slot gets struck through */}
      <rect x="96" y="40" width="128" height="96" rx="14" className="eval-ill-card" />
      <path d="M96 54 a14 14 0 0 1 14 -14 h100 a14 14 0 0 1 14 14 v10 h-128 z" className="eval-ill-header" />
      <rect x="120" y="30" width="9" height="20" rx="4.5" className="eval-ill-ring" />
      <rect x="191" y="30" width="9" height="20" rx="4.5" className="eval-ill-ring" />
      <rect x="114" y="78" width="92" height="20" rx="10" className="eval-ill-closedslot-pill" />
      <path d="M120 88 h80" className="eval-ill-strike" pathLength="1" />

      {/* CLOSED sign swinging from a nail */}
      <circle cx="160" cy="8" r="3" className="eval-ill-ring" />
      <g className="eval-ill-closedslot-sign">
        <path d="M160 8 L140 24 M160 8 L180 24" className="eval-ill-sign-string" />
        <rect x="126" y="22" width="68" height="22" rx="6" className="eval-ill-taken-sign" />
        <text x="160" y="37" textAnchor="middle" className="eval-ill-closedslot-text">CLOSED</text>
      </g>

      {/* Striped barrier on two legs */}
      <rect x="104" y="134" width="6" height="40" rx="3" className="eval-ill-ring" />
      <rect x="210" y="134" width="6" height="40" rx="3" className="eval-ill-ring" />
      <clipPath id="eval-ill-barrier-clip"><rect x="92" y="118" width="136" height="20" rx="5" /></clipPath>
      <g clipPath="url(#eval-ill-barrier-clip)">
        <rect x="92" y="118" width="136" height="20" fill="#fff" />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <path key={i} d={`M${84 + i * 22} 138 l14 -20 h11 l-14 20 z`} className="eval-ill-stripe" />)}
      </g>
      <rect x="92" y="118" width="136" height="20" rx="5" className="eval-ill-barrier-edge" />

      {/* Traffic cones */}
      <path d="M58 174 l9 -30 h6 l9 30 z" className="eval-ill-cone" />
      <rect x="62" y="156" width="16" height="5" fill="#fff" />
      <rect x="52" y="172" width="36" height="5" rx="2" className="eval-ill-cone" />

      {/* The TA, nodding: it is handled */}
      <Blob x={270} y={158} color="#2f8f6b" focused className="eval-ill-nod" />
    </svg>
  )
}
