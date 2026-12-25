/**
 * Hand-drawn SVG art: Genie the dabbawala and his steel tiffin. Drawn here, not downloaded, so there is
 * nothing to license and nothing extra to load. All motion is CSS and stops under prefers-reduced-motion.
 */

/** Brushed steel, lit from the upper left. */
function SteelDefs({ id }: { id: string }) {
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
      <linearGradient id={`${id}-swirl`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ffc52e" />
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

/** Genie the dabbawala: waving, floating on a turmeric swirl, a three-tier tiffin in his other hand. */
export function GenieDabba({ className = "" }: { className?: string }) {
  const id = "gd";
  const T = { cx: 318, w: 112 }; // the tiffin
  return (
    <svg className={`genie-dabba ${className}`} viewBox="20 20 420 500" role="img" aria-label="Genie, a little dabbawala in a white cap, waving and carrying a steel tiffin">
      <SteelDefs id={id} />
      <ellipse className="gd-shadow" cx="220" cy="500" rx="110" ry="12" fill="#000" opacity=".2" />
      <g className="gd-float">
        {/* the swirl he floats on, instead of legs */}
        <path className="gd-swirl" d="M182 330 C 130 380, 250 395, 200 440 S 140 468, 176 492" fill="none" stroke={`url(#${id}-swirl)`} strokeWidth="30" strokeLinecap="round" />

        {/* waving arm, behind the body */}
        <g className="gd-wave">
          <path d="M120 228 C 92 210, 80 180, 84 150" fill="none" stroke="#f7f7f2" strokeWidth="26" strokeLinecap="round" />
          <circle cx="84" cy="140" r="15" fill="#b0754a" />
        </g>

        {/* body: white kurta, turmeric scarf */}
        <path d="M112 250 C 112 186, 252 186, 252 250 L 240 334 C 220 356, 144 356, 124 334 Z" fill="#f7f7f2" />
        <path d="M132 212 C 162 238, 202 238, 232 212 L 226 230 C 200 254, 164 254, 138 230 Z" fill="#ffc52e" />
        <path d="M212 234 l 16 62 l -14 4 l -12 -58 Z" fill="#f0b315" />
        <circle cx="182" cy="282" r="3.5" fill="#d6dbd6" /><circle cx="182" cy="304" r="3.5" fill="#d6dbd6" />

        {/* head */}
        <circle cx="182" cy="140" r="58" fill="#b0754a" />
        <ellipse cx="126" cy="146" rx="9" ry="13" fill="#9c6640" />
        <ellipse cx="238" cy="146" rx="9" ry="13" fill="#9c6640" />
        <g className="gd-eyes">
          <ellipse cx="162" cy="142" rx="7.5" ry="9.5" fill="#16231e" />
          <ellipse cx="204" cy="142" rx="7.5" ry="9.5" fill="#16231e" />
          <circle cx="164.5" cy="138" r="2.6" fill="#fff" />
          <circle cx="206.5" cy="138" r="2.6" fill="#fff" />
        </g>
        <ellipse cx="146" cy="164" rx="10" ry="6" fill="#e06a4f" opacity=".45" />
        <ellipse cx="220" cy="164" rx="10" ry="6" fill="#e06a4f" opacity=".45" />
        <path d="M166 168 Q 183 186, 200 168" fill="#7a2e22" stroke="#16231e" strokeWidth="4" strokeLinejoin="round" />
        <circle cx="182" cy="108" r="4" fill="#b3261e" />

        {/* the white Gandhi cap every Mumbai dabbawala wears */}
        <path d="M120 104 C 130 58, 234 58, 244 104 L 236 112 C 202 99, 162 99, 128 112 Z" fill="#ffffff" />
        <path d="M128 112 C 162 99, 202 99, 236 112" fill="none" stroke="#d6dbd6" strokeWidth="3" />
        <path d="M182 64 C 178 80, 178 94, 182 102" fill="none" stroke="#e2e6e1" strokeWidth="3" />

        {/* the tiffin, hanging from his right hand */}
        <g className="gd-tiffin">
          <path d={`M${T.cx - 50} 300 C ${T.cx - 50} 236, ${T.cx + 50} 236, ${T.cx + 50} 300`} fill="none" stroke={`url(#${id}-rim)`} strokeWidth="7" strokeLinecap="round" />
          <Tier {...T} y={368} h={34} id={id} />
          <Tier {...T} y={332} h={34} id={id} />
          <Tier {...T} y={296} h={34} id={id} />
          {/* what is inside the top tier: dal and rice */}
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

        {/* right arm, in front, holding the handle */}
        <path d="M244 232 C 268 236, 290 232, 306 246" fill="none" stroke="#f7f7f2" strokeWidth="26" strokeLinecap="round" />
        <circle cx={T.cx - 6} cy="246" r="15" fill="#b0754a" />
      </g>
      {/* sparkles: he is still a genie */}
      <g className="gd-sparkles" fill="#ffc52e">
        <path d="M52 250 l 5 13 l 13 5 l -13 5 l -5 13 l -5 -13 l -13 -5 l 13 -5 Z" />
        <path d="M392 170 l 4 10 l 10 4 l -10 4 l -4 10 l -4 -10 l -10 -4 l 10 -4 Z" />
        <path d="M300 70 l 3 8 l 8 3 l -8 3 l -3 8 l -3 -8 l -8 -3 l 8 -3 Z" />
      </g>
    </svg>
  );
}

/** A small tiffin whose tiers stack one by one: shown while Genie works. */
export function PackingTiffin() {
  const id = "pt";
  return (
    <svg className="packing-tiffin" viewBox="110 270 180 180" width="44" height="44" aria-hidden="true">
      <SteelDefs id={id} />
      <g className="pt-3"><Tier y={392} h={40} id={id} /></g>
      <g className="pt-2"><Tier y={350} h={40} id={id} /></g>
      <g className="pt-1">
        <Tier y={310} h={38} id={id} />
        <path d="M128 310 C 135 284, 265 284, 272 310 Z" fill={`url(#${id}-lid)`} />
      </g>
    </svg>
  );
}

/** Genie's head in his cap: rides the scooter on the tracking route. */
function RiderHead() {
  return (
    <g>
      <circle cx="0" cy="0" r="7" fill="#b0754a" />
      <path d="M-8 -3 C -7 -11, 7 -11, 8 -3 Z" fill="#fff" />
      <circle cx="2.5" cy="0" r="1.2" fill="#16231e" />
    </g>
  );
}

/** A scooter with a tiffin strapped on the back, drawn around (0, 0). */
export function Scooter() {
  return (
    <g className="scooter">
      <circle cx="-13" cy="9" r="6" fill="#16231e" /><circle cx="-13" cy="9" r="2.5" fill="#c4ccca" />
      <circle cx="13" cy="9" r="6" fill="#16231e" /><circle cx="13" cy="9" r="2.5" fill="#c4ccca" />
      <path d="M-18 5 C -18 -4, -4 -4, 0 2 L 10 2 L 14 -12 L 18 -12" fill="none" stroke="#0f4a38" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M-20 6 L 20 6 C 20 -2, 8 -2, 4 3 L -6 3 C -8 -3, -20 -3, -20 6 Z" fill="#ffc52e" />
      <rect x="-22" y="-12" width="11" height="12" rx="2" fill="#c4ccca" stroke="#7e8b89" strokeWidth="1" />
      <path d="M-22 -8 h 11 M-22 -4 h 11" stroke="#7e8b89" strokeWidth="1" />
      <g transform="translate(-1 -14)"><RiderHead /></g>
    </g>
  );
}

/** The restaurant's pot. Steams while the food is cooking. */
export function Kitchen({ cooking }: { cooking: boolean }) {
  return (
    <g className={`kitchen${cooking ? " cooking" : ""}`}>
      <g className="kitchen-steam" fill="none" stroke="#7e8b89" strokeWidth="2.2" strokeLinecap="round">
        <path d="M-7 -20 c -4 -5, 4 -8, 0 -14" /><path d="M1 -22 c -4 -5, 4 -8, 0 -14" /><path d="M9 -20 c -4 -5, 4 -8, 0 -14" />
      </g>
      <path d="M-16 -12 h 32 l -3 20 c -1 5, -25 5, -26 0 Z" fill="#16231e" />
      <rect x="-19" y="-15" width="38" height="5" rx="2.5" fill="#16231e" />
      <path d="M-22 -6 h 4 M 18 -6 h 4" stroke="#16231e" strokeWidth="3" strokeLinecap="round" />
    </g>
  );
}

/** The customer's home. Lights up on delivery. */
export function Home({ arrived }: { arrived: boolean }) {
  return (
    <g className={`home${arrived ? " arrived" : ""}`}>
      <path d="M-18 -2 L 0 -18 L 18 -2" fill="none" stroke="#16231e" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M-13 -4 v 18 h 26 v -18" fill="#ffffff" stroke="#16231e" strokeWidth="3" strokeLinejoin="round" />
      <rect className="home-door" x="-4" y="3" width="8" height="11" fill="#16231e" />
    </g>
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
