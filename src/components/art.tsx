/**
 * Hand-drawn SVG art: Genie the dabbawala, food doodles, and the delivery street. Drawn here, not
 * downloaded, so there is nothing to license and nothing extra to load. Motion is CSS and stops under
 * prefers-reduced-motion. Genie's eyes follow --look-x and --look-y (-1 to 1), set by the page.
 */

function Defs({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={`${id}-steel`} x1="0" x2="1">
        <stop offset="0" stopColor="#7e8b89" />
        <stop offset=".22" stopColor="#dfe6e5" />
        <stop offset=".36" stopColor="#ffffff" />
        <stop offset=".55" stopColor="#c4ccca" />
        <stop offset=".82" stopColor="#97a3a1" />
        <stop offset="1" stopColor="#66726f" />
      </linearGradient>
      <linearGradient id={`${id}-rim`} x1="0" x2="1">
        <stop offset="0" stopColor="#5f6b69" />
        <stop offset=".35" stopColor="#f2f5f5" />
        <stop offset="1" stopColor="#56615f" />
      </linearGradient>
      <radialGradient id={`${id}-lid`} cx=".38" cy=".3" r=".8">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset=".5" stopColor="#cfd7d5" />
        <stop offset="1" stopColor="#7a8684" />
      </radialGradient>
      <radialGradient id={`${id}-skin`} cx=".4" cy=".35" r=".75">
        <stop offset="0" stopColor="#c98d5f" />
        <stop offset=".7" stopColor="#ad7247" />
        <stop offset="1" stopColor="#93603a" />
      </radialGradient>
      <linearGradient id={`${id}-kurta`} x1="0" x2="1">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset=".6" stopColor="#f4f4ee" />
        <stop offset="1" stopColor="#d9dcd2" />
      </linearGradient>
      <linearGradient id={`${id}-swirl`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ffd25e" />
        <stop offset=".6" stopColor="#ffc52e" stopOpacity=".7" />
        <stop offset="1" stopColor="#ffc52e" stopOpacity="0" />
      </linearGradient>
    </defs>
  );
}

/** One steel tier: a short cylinder seen slightly from above. */
function Tier({ cx = 200, w = 150, y, h, id }: { cx?: number; w?: number; y: number; h: number; id: string }) {
  const x = cx - w / 2, rx = w / 2, ry = w * 0.08;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill={`url(#${id}-steel)`} />
      <ellipse cx={cx} cy={y + h} rx={rx} ry={ry} fill={`url(#${id}-steel)`} />
      <rect x={x} y={y + h * 0.5 - 1.2} width={w} height="2.4" fill="#5f6b69" opacity=".35" />
      <ellipse cx={cx} cy={y} rx={rx} ry={ry} fill={`url(#${id}-rim)`} />
      <ellipse cx={cx} cy={y} rx={rx - 4} ry={ry - 2.5} fill="#8b9795" opacity=".55" />
    </g>
  );
}

/** Genie's face and Gandhi cap, centred on (0, 0). The cap rises to about y = -88. Used big and small. */
function Face({ id, mood = "smile" }: { id: string; mood?: "smile" | "open" }) {
  return (
    <g>
      {/* ears, then the long face */}
      <ellipse cx="-50" cy="8" rx="10" ry="15" fill="#93603a" />
      <ellipse cx="50" cy="8" rx="10" ry="15" fill="#93603a" />
      <path d="M-48 -30 C -50 20, -30 62, 0 62 C 30 62, 50 20, 48 -30 Z" fill={`url(#${id}-skin)`} />
      {/* black hair showing under the cap, above the ears */}
      <path d="M-49 -32 C -56 -16, -56 2, -50 10 L -45 8 C -48 -4, -47 -18, -42 -30 Z" fill="#1c1a19" />
      <path d="M49 -32 C 56 -16, 56 2, 50 10 L 45 8 C 48 -4, 47 -18, 42 -30 Z" fill="#1c1a19" />
      <g className="look">
        <ellipse cx="-18" cy="-2" rx="7" ry="9" fill="#16231e" />
        <ellipse cx="18" cy="-2" rx="7" ry="9" fill="#16231e" />
        <circle cx="-15.5" cy="-6" r="2.5" fill="#fff" />
        <circle cx="20.5" cy="-6" r="2.5" fill="#fff" />
      </g>
      <path d="M-30 -18 q 11 -7 22 -2 M8 -20 q 11 -5 22 2" fill="none" stroke="#1c1a19" strokeWidth="4" strokeLinecap="round" />
      <path d="M-2 4 C -6 14, -6 18, 2 19" fill="none" stroke="#7a4a2a" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="-30" cy="22" rx="8" ry="5" fill="#e06a4f" opacity=".35" />
      <ellipse cx="30" cy="22" rx="8" ry="5" fill="#e06a4f" opacity=".35" />
      {mood === "open"
        ? <path d="M-12 34 Q 0 50, 12 34 Z" fill="#7a2e22" stroke="#16231e" strokeWidth="3" strokeLinejoin="round" />
        : <path d="M-12 35 Q 0 45, 12 35" fill="none" stroke="#16231e" strokeWidth="3.5" strokeLinecap="round" />}
      {/* a thick black moustache */}
      <path d="M-28 30 C -20 18, -6 20, 0 25 C 6 20, 20 18, 28 30 C 20 32, 8 31, 0 29 C -8 31, -20 32, -28 30 Z" fill="#1c1a19" />
      {/* tilak */}
      <path d="M0 -36 C -3 -30, -3 -25, 0 -22 C 3 -25, 3 -30, 0 -36 Z" fill="#c62828" />
      {/* the folded white Gandhi cap every Mumbai dabbawala wears */}
      <path d="M-55 -30 C -54 -44, -50 -58, -42 -70 Q -20 -84, 0 -88 Q 20 -84, 42 -70 C 50 -58, 54 -44, 55 -30 C 20 -40, -20 -40, -55 -30 Z" fill="#ffffff" />
      <path d="M0 -88 Q 20 -84, 42 -70 C 50 -58, 54 -44, 55 -30 C 36 -36, 16 -39, 2 -39 C 3 -56, 2 -74, 0 -88 Z" fill="#e3e6e1" />
      <path d="M0 -88 C 2 -74, 3 -56, 2 -39" fill="none" stroke="#c9cdc6" strokeWidth="2.5" />
      <path d="M-55 -30 C -20 -40, 20 -40, 55 -30" fill="none" stroke="#c9cdc6" strokeWidth="4" />
    </g>
  );
}

/** Genie the dabbawala: waving, floating on a turmeric swirl, a three-tier tiffin in his other hand. */
export function GenieDabba({ className = "" }: { className?: string }) {
  const id = "gd";
  const T = { cx: 318, w: 112 };
  return (
    <svg className={`genie-dabba ${className}`} viewBox="20 20 420 500" role="img" aria-label="Genie, a little dabbawala in a white cap, waving and carrying a steel tiffin">
      <Defs id={id} />
      <ellipse className="gd-shadow" cx="220" cy="500" rx="110" ry="12" fill="#000" opacity=".2" />
      <g className="gd-float">
        <path className="gd-swirl" d="M182 330 C 130 380, 250 395, 200 440 S 140 468, 176 492" fill="none" stroke={`url(#${id}-swirl)`} strokeWidth="30" strokeLinecap="round" />
        <g className="gd-wave">
          <path d="M120 228 C 92 210, 80 180, 84 150" fill="none" stroke={`url(#${id}-kurta)`} strokeWidth="26" strokeLinecap="round" />
          <path d="M72 146 c -4 -14, 6 -24, 14 -20 c 2 -8, 14 -8, 14 2 c 6 2, 6 12, 0 16 c -6 10, -24 10, -28 2 Z" fill={`url(#${id}-skin)`} />
        </g>
        <path d="M112 250 C 112 186, 252 186, 252 250 L 240 334 C 220 356, 144 356, 124 334 Z" fill={`url(#${id}-kurta)`} />
        <path d="M124 334 C 144 356, 220 356, 240 334 L 238 324 C 214 344, 150 344, 126 324 Z" fill="#d9dcd2" />
        <path d="M160 200 C 168 214, 196 214, 204 200 L 200 196 C 192 206, 172 206, 164 196 Z" fill="#e3e6e1" />
        <path d="M182 210 L 182 330" stroke="#d6d9d2" strokeWidth="2.5" />
        <circle cx="182" cy="232" r="3.5" fill="#bfc4bb" /><circle cx="182" cy="256" r="3.5" fill="#bfc4bb" /><circle cx="182" cy="280" r="3.5" fill="#bfc4bb" />
        <g transform="translate(182 136)"><Face id={id} /></g>
        <g className="gd-tiffin">
          <path d={`M${T.cx - 50} 300 C ${T.cx - 50} 236, ${T.cx + 50} 236, ${T.cx + 50} 300`} fill="none" stroke={`url(#${id}-rim)`} strokeWidth="7" strokeLinecap="round" />
          <Tier {...T} y={368} h={34} id={id} />
          <Tier {...T} y={332} h={34} id={id} />
          <Tier {...T} y={296} h={34} id={id} />
          <ellipse cx={T.cx} cy="297" rx="50" ry="6.5" fill="#e9a23b" />
          <circle cx={T.cx - 18} cy="296" r="2.2" fill="#fff6dc" /><circle cx={T.cx + 6} cy="298" r="2.2" fill="#fff6dc" /><circle cx={T.cx + 22} cy="295.5" r="2" fill="#7a9a3a" />
          <g className="gd-steam" fill="none" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" opacity="0">
            <path d={`M${T.cx - 22} 288 c -10 -14, 10 -22, 0 -38`} />
            <path d={`M${T.cx} 282 c -10 -14, 10 -22, 0 -38`} />
            <path d={`M${T.cx + 22} 288 c -10 -14, 10 -22, 0 -38`} />
          </g>
          <g className="gd-lid">
            <path d={`M${T.cx - 57} 297 C ${T.cx - 50} 270, ${T.cx + 50} 270, ${T.cx + 57} 297 Z`} fill={`url(#${id}-lid)`} />
            <ellipse cx={T.cx} cy="297" rx="57" ry="7" fill={`url(#${id}-rim)`} opacity=".9" />
            <ellipse cx={T.cx} cy="275" rx="13" ry="4.5" fill={`url(#${id}-rim)`} />
          </g>
          <rect x={T.cx - 61} y="292" width="6" height="110" rx="3" fill={`url(#${id}-rim)`} />
          <rect x={T.cx + 55} y="292" width="6" height="110" rx="3" fill={`url(#${id}-rim)`} />
        </g>
        <path d="M244 232 C 268 236, 290 232, 306 246" fill="none" stroke={`url(#${id}-kurta)`} strokeWidth="26" strokeLinecap="round" />
        <path d="M300 236 c 4 -6, 16 -6, 18 2 c 6 0, 8 10, 2 14 c -2 8, -16 10, -20 2 c -6 -4, -6 -14, 0 -18 Z" fill={`url(#${id}-skin)`} />
      </g>
      <g className="gd-sparkles" fill="#ffc52e">
        <path d="M52 250 l 5 13 l 13 5 l -13 5 l -5 13 l -5 -13 l -13 -5 l 13 -5 Z" />
        <path d="M392 170 l 4 10 l 10 4 l -10 4 l -4 10 l -4 -10 l -10 -4 l 10 -4 Z" />
        <path d="M300 70 l 3 8 l 8 3 l -8 3 l -3 8 l -3 -8 l -8 -3 l 8 -3 Z" />
      </g>
    </svg>
  );
}

/** Genie peeking over the top edge of a card, hands on the edge. */
export function GeniePeek() {
  const id = "gp";
  return (
    <svg className="genie-peek" viewBox="-80 -112 160 132" aria-hidden="true">
      <Defs id={id} />
      <g className="peek-head"><Face id={id} mood="open" /></g>
      <path d="M-70 14 c -4 -14, 8 -22, 16 -16 c 6 -8, 18 -4, 16 6 c 2 8, -4 12, -10 12 h -18 c -4 0, -6 -2, -4 -2 Z" fill={`url(#${id}-skin)`} />
      <path d="M70 14 c 4 -14, -8 -22, -16 -16 c -6 -8, -18 -4, -16 6 c -2 8, 4 12, 10 12 h 18 c 4 0, 6 -2, 4 -2 Z" fill={`url(#${id}-skin)`} />
    </svg>
  );
}

/** Genie's head alone: next to his messages in the chat. */
export function GenieAvatar({ className = "" }: { className?: string }) {
  return (
    <svg className={`genie-avatar ${className}`} viewBox="-72 -110 144 176" aria-hidden="true">
      <Defs id="ga" />
      <Face id="ga" />
    </svg>
  );
}

/** Line drawings of Indian food, for wallpapers and floating decoration. Each fits a 48 by 48 box. */
export const DOODLES = {
  chilli: "M10 30 C 16 40, 34 40, 40 22 C 41 18, 37 16, 35 19 C 31 28, 20 31, 12 27 Z M38 19 C 40 13, 44 11, 46 12",
  samosa: "M24 7 L 42 38 Q 24 44, 6 38 Z M24 7 L 24 41 M15 30 l 3 -2 M31 30 l -3 -2",
  chai: "M13 15 H 35 L 31 41 H 17 Z M15 23 H 33 M20 11 c -2 -3, 2 -4, 0 -7 M28 11 c -2 -3, 2 -4, 0 -7",
  dosa: "M5 33 L 38 12 C 44 9, 47 18, 42 21 L 10 41 C 6 43, 2 37, 5 33 Z M38 12 C 36 15, 39 20, 42 21",
  leaf: "M7 41 C 7 19, 25 8, 42 7 C 42 25, 30 41, 7 41 Z M7 41 L 33 16 M18 30 l -1 -6 M25 23 l -1 -6 M23 31 l 6 0",
  jalebi: "M24 24 m -3 0 a 3 3 0 1 1 6 0 a 6 6 0 1 1 -12 0 a 9 9 0 1 1 18 0 a 12 12 0 1 1 -24 0 a 15 15 0 1 1 30 0",
  lemon: "M8 24 C 8 13, 40 13, 40 24 C 40 35, 8 35, 8 24 Z M40 24 h 5 M8 24 h -5 M17 21 l 4 4",
  onion: "M24 7 C 28 15, 39 21, 39 30 C 39 40, 9 40, 9 30 C 9 21, 20 15, 24 7 Z M24 14 C 20 22, 18 30, 20 39 M24 14 C 28 22, 30 30, 28 39",
  tiffin: "M13 17 h 22 v 8 h -22 z M13 27 h 22 v 8 h -22 z M13 37 h 22 v 6 h -22 z M16 17 C 16 6, 32 6, 32 17",
  thali: "M24 24 m -18 0 a 18 18 0 1 0 36 0 a 18 18 0 1 0 -36 0 M18 18 m -5 0 a 5 5 0 1 0 10 0 a 5 5 0 1 0 -10 0 M30 18 m -5 0 a 5 5 0 1 0 10 0 a 5 5 0 1 0 -10 0 M24 31 m -5 0 a 5 5 0 1 0 10 0 a 5 5 0 1 0 -10 0",
} as const;
export type DoodleKind = keyof typeof DOODLES;

export function Doodle({ kind, className = "" }: { kind: DoodleKind; className?: string }) {
  return (
    <svg className={`doodle ${className}`} viewBox="0 0 48 48" aria-hidden="true">
      <path d={DOODLES[kind]} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A shield with a tick: shown when a rule stopped something. */
export function Shield() {
  return (
    <svg className="shield" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path d="M12 2 L 20 5 V 11 C 20 16.5, 16.5 20.5, 12 22 C 7.5 20.5, 4 16.5, 4 11 V 5 Z" fill="currentColor" />
      <path d="M8.5 12 l 2.5 2.5 l 4.5 -5" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A yellow scooter in the old Indian style, facing right. Its wheels spin and it puffs while moving. */
export function Scooter({ moving = false }: { moving?: boolean }) {
  const line = { stroke: "#16231e", strokeWidth: 2.2, strokeLinejoin: "round" as const };
  return (
    <svg className={`scooter${moving ? " moving" : ""}`} viewBox="-6 0 124 78" aria-hidden="true">
      <g className="ride">
        <g className="exhaust" fill="#c3cecb"><circle cx="6" cy="62" r="4" /><circle cx="-1" cy="58" r="3" /><circle cx="-6" cy="53" r="2" /></g>
        <g transform="translate(30 62)"><g className="wheel"><circle r="11" fill="#2b2f3a" {...line} /><circle r="5.5" fill="#ffc52e" /><path d="M-5 0 h10 M0 -5 v10" stroke="#16231e" strokeWidth="1.6" /></g></g>
        <g transform="translate(96 62)"><g className="wheel"><circle r="11" fill="#2b2f3a" {...line} /><circle r="5.5" fill="#ffc52e" /><path d="M-5 0 h10 M0 -5 v10" stroke="#16231e" strokeWidth="1.6" /></g></g>
        <path d="M12 56 C 8 38, 22 28, 44 29 L 62 31 C 68 42, 66 52, 60 58 L 16 60 Z" fill="#ffc52e" {...line} />
        <path d="M18 54 C 16 44, 24 38, 36 38" fill="none" stroke="#fff3c4" strokeWidth="3" strokeLinecap="round" />
        <path d="M30 46 h 14 M31 50 h 13 M32 54 h 11" stroke="#16231e" strokeWidth="1.4" strokeLinecap="round" />
        <path d="M56 55 L 86 54 L 88 59 L 54 61 Z" fill="#e0a800" {...line} />
        <path d="M80 57 C 82 42, 86 28, 92 18 L 99 18 C 97 30, 95 44, 97 57 Z" fill="#ffc52e" {...line} />
        <path d="M84 58 C 88 48, 104 47, 109 57" fill="#ffc52e" {...line} />
        <path d="M24 26 C 26 19, 56 19, 59 26 L 57 31 L 26 31 Z" fill="#1f5f6b" {...line} />
        <path d="M94 18 L 86 12" stroke="#16231e" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="86" cy="11" r="2.4" fill="#ffc52e" {...line} />
        <path d="M95 12 h 10 a 6 6 0 0 1 0 12 h -10 Z" fill="#ffc52e" {...line} />
        <circle cx="106" cy="18" r="4" fill="#e8f4f8" stroke="#16231e" strokeWidth="1.6" />
        <ellipse cx="11" cy="45" rx="3" ry="5" fill="#d93a2b" {...line} />
        <ellipse cx="104" cy="40" rx="3" ry="4.5" fill="#d93a2b" {...line} />
        <path d="M20 26 h 6" stroke="#c4ccca" strokeWidth="2.5" strokeLinecap="round" />
      </g>
    </svg>
  );
}
