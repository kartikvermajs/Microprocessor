import React from 'react';

/**
 * Renders realistic under-solder-mask copper PCB traces, bus lines, vias,
 * solder pads, unpopulated IC footprints, and white silkscreen component outlines
 * inside the 970x676 inner green PCB coordinate space.
 */
export const PcbTraces: React.FC = () => {
  const emptyUpperPads = Array.from({ length: 14 }, (_, i) => i);
  const emptyLowerLeftPads = Array.from({ length: 16 }, (_, i) => i);

  return (
    <svg
      className="inner-pcb-border-svg"
      viewBox="0 0 970 676"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        {/* Copper trace color under green solder mask */}
        <linearGradient id="traceGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2aa85c" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#1e8f4b" stopOpacity="0.55" />
        </linearGradient>
        <radialGradient id="solderPad" cx="40%" cy="35%" r="60%">
          <stop offset="0%" stopColor="#f5f8fa" />
          <stop offset="55%" stopColor="#bcc5cc" />
          <stop offset="100%" stopColor="#7a848c" />
        </radialGradient>
      </defs>

      {/* Chamfered PCB silkscreen outline */}
      <polygon
        points="28,3 942,3 967,28 967,648 942,673 28,673 3,648 3,28"
        fill="none"
        stroke="rgba(215, 245, 224, 0.38)"
        strokeWidth="1.5"
      />

      {/* ========== COPPER PCB TRACES (BUSES & SIGNAL LINES) ========== */}
      <g stroke="#28a55a" strokeWidth="2.1" fill="none" strokeLinecap="round" strokeLinejoin="round" opacity="0.55">
        {/* Address/Data bus between left IDC header (J1) and 8085 CPU (IC1) */}
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <path
            key={`j1-ic1-${i}`}
            d={`M 68 ${110 + i * 18} L 106 ${110 + i * 18} L 122 ${126 + i * 18} L 146 ${126 + i * 18}`}
          />
        ))}

        {/* Bus lines from 8085 (IC1) across to Latch (IC2), 8255 #1 (IC3), 8255 #2 (IC4) */}
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <path
            key={`bus-top-${i}`}
            d={`M 206 ${135 + i * 16} L 245 ${135 + i * 16} L 258 ${148 + i * 16} L 548 ${148 + i * 16}`}
          />
        ))}

        {/* Traces from top IDC headers down to large ICs */}
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <path
            key={`hdr-down-${i}`}
            d={`M ${390 + i * 14} 52 L ${390 + i * 14} 84 L ${402 + i * 14} 96 L ${402 + i * 14} 118`}
          />
        ))}
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <path
            key={`hdr3-down-${i}`}
            d={`M ${545 + i * 15} 52 L ${545 + i * 15} 86 L ${530 + i * 15} 101 L ${530 + i * 15} 118`}
          />
        ))}

        {/* Horizontal main bus channel between upper ICs and middle 74LS row */}
        {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
          <path
            key={`mid-bus-${i}`}
            d={`M 145 ${312 + i * 5} L 680 ${312 + i * 5}`}
          />
        ))}

        {/* Vertical drops into 6 middle logic ICs */}
        {[332, 390, 448, 504, 562, 620].map((cx, idx) => (
          <g key={`logic-drop-${idx}`}>
            <path d={`M ${cx - 8} 314 L ${cx - 8} 348`} />
            <path d={`M ${cx} 318 L ${cx} 348`} />
            <path d={`M ${cx + 8} 322 L ${cx + 8} 348`} />
            <path d={`M ${cx - 6} 436 L ${cx - 6} 468`} />
            <path d={`M ${cx + 6} 436 L ${cx + 6} 468`} />
          </g>
        ))}

        {/* Bus routing down to EPROM & SRAM on lower-left */}
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <path
            key={`mem-bus-${i}`}
            d={`M 185 ${312 + i * 6} L 185 ${395 + i * 6} L ${140 + i * 14} ${425 + i * 4} L ${140 + i * 14} 465`}
          />
        ))}

        {/* LCD 16-pin interface traces from middle logic ICs & 8255 */}
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <path
            key={`lcd-bus-${i}`}
            d={`M ${340 + i * 16} 440 L ${340 + i * 16} 454 L 268 ${454 + i * 12} L 268 ${472 + i * 14} L 285 ${472 + i * 14}`}
          />
        ))}

        {/* Serial & USB traces on right side */}
        {[0, 1, 2, 3].map((i) => (
          <path
            key={`ser-bus-${i}`}
            d={`M ${768 + i * 12} 435 L ${768 + i * 12} 465 L 872 ${465 + i * 8}`}
          />
        ))}
        <path d="M 800 442 L 800 505 L 866 505" />
        <path d="M 812 442 L 812 515 L 866 515" />

        {/* Power rails around perimeter */}
        <path d="M 24 44 L 24 636 L 940 636" strokeWidth="3.2" opacity="0.45" />
        <path d="M 946 38 L 946 626" strokeWidth="2.8" opacity="0.42" />
      </g>

      {/* Scattered PCB Vias */}
      {[
        [135, 110], [238, 124], [250, 178], [372, 112], [492, 108], [620, 112],
        [278, 304], [322, 304], [412, 306], [472, 306], [534, 306], [596, 306],
        [652, 308], [712, 336], [744, 398], [755, 488], [848, 398], [855, 492],
        [104, 412], [116, 424], [256, 434], [268, 535], [278, 610], [728, 560],
      ].map(([vx, vy], i) => (
        <g key={`via-${i}`}>
          <circle cx={vx} cy={vy} r="3.2" fill="#89a892" opacity="0.7" />
          <circle cx={vx} cy={vy} r="1.4" fill="#0c3a1f" />
        </g>
      ))}

      {/* ========== UNPOPULATED UPPER-RIGHT DIP FOOTPRINT ========== */}
      <g transform="translate(656, 126)">
        <rect
          x="0"
          y="0"
          width="58"
          height="164"
          rx="2"
          fill="none"
          stroke="rgba(236, 248, 240, 0.72)"
          strokeWidth="1.4"
        />
        <path
          d="M 22 0 A 7 7 0 0 0 36 0"
          fill="none"
          stroke="rgba(236, 248, 240, 0.78)"
          strokeWidth="1.4"
        />
        {emptyUpperPads.map((idx) => {
          const py = 10 + idx * 11;
          return (
            <g key={`up-pad-${idx}`}>
              <circle cx="8" cy={py} r="3.6" fill="url(#solderPad)" />
              <circle cx="8" cy={py} r="1.4" fill="#17241c" />
              <circle cx="50" cy={py} r="3.6" fill="url(#solderPad)" />
              <circle cx="50" cy={py} r="1.4" fill="#17241c" />
            </g>
          );
        })}
      </g>

      {/* ========== UNPOPULATED LOWER-LEFT VERTICAL FOOTPRINT ========== */}
      <g transform="translate(46, 464)">
        <rect
          x="0"
          y="0"
          width="46"
          height="176"
          rx="2"
          fill="none"
          stroke="rgba(236, 248, 240, 0.75)"
          strokeWidth="1.4"
        />
        {emptyLowerLeftPads.map((idx) => {
          const py = 10 + idx * 10.4;
          return (
            <g key={`ll-pad-${idx}`}>
              <circle cx="9" cy={py} r="3.4" fill="url(#solderPad)" />
              <circle cx="9" cy={py} r="1.3" fill="#17241c" />
              <circle cx="37" cy={py} r="3.4" fill="url(#solderPad)" />
              <circle cx="37" cy={py} r="1.3" fill="#17241c" />
            </g>
          );
        })}
      </g>

      {/* ========== SILKSCREEN COMPONENT OUTLINES & BOXES ========== */}
      <g stroke="rgba(235, 248, 238, 0.65)" strokeWidth="1.2" fill="none">
        {/* Small empty outline under IC1/IC2 (matches small rectangle above resistors in photo) */}
        <rect x="206" y="302" width="52" height="24" rx="2" />
        {/* Silkscreen markings near upper-right resistor column */}
        <circle cx="826" cy="146" r="10" />
        <line x1="820" y1="146" x2="832" y2="146" />
        <circle cx="826" cy="176" r="10" />
        <line x1="820" y1="176" x2="832" y2="176" />
        <circle cx="826" cy="242" r="9" />
        <circle cx="826" cy="268" r="9" />
      </g>

      {/* PCB Silkscreen Text Labels */}
      <g fill="rgba(236, 248, 240, 0.85)" fontFamily="monospace" fontSize="9.5" fontWeight="700">
        <text x="150" y="300">U1 8085A</text>
        <text x="275" y="294">U2</text>
        <text x="394" y="302">U3 8255</text>
        <text x="526" y="302">U4 8255</text>
        <text x="668" y="302">U5 (OPT)</text>

        <text x="116" y="644">U6 EPROM</text>
        <text x="184" y="644">U7 SRAM</text>

        <text x="342" y="343">U8</text>
        <text x="400" y="343">U9</text>
        <text x="456" y="365">U10</text>
        <text x="512" y="365">U11</text>
        <text x="570" y="343">U12</text>
        <text x="628" y="343">U13</text>

        <text x="748" y="340">U14</text>
        <text x="804" y="340">U15</text>

        <text x="888" y="136" fontSize="9">OFF</text>
        <text x="888" y="186" fontSize="9">ON</text>
        <text x="858" y="234" fontSize="9">JP1</text>
        <text x="866" y="324" fontSize="9">RS-232</text>
        <text x="884" y="492" fontSize="8.5" transform="rotate(-90 884 492)">USB-UART</text>
      </g>
    </svg>
  );
};
