import React from 'react';

/**
 * Silver metallic HC-49U Crystal Oscillator
 */
export const CrystalOscillator: React.FC<{
  x: number;
  y: number;
  vertical?: boolean;
  label?: string;
}> = ({ x, y, vertical = false, label }) => {
  const w = vertical ? 20 : 46;
  const h = vertical ? 46 : 20;
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: w,
        height: h,
        pointerEvents: 'none',
      }}
    >
      {/* Silkscreen outline */}
      <div
        style={{
          position: 'absolute',
          inset: -2,
          borderRadius: 12,
          border: '1px solid rgba(235, 248, 238, 0.55)',
        }}
      />
      {/* Metallic base flange */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          borderRadius: 11,
          background: 'linear-gradient(145deg, #f3f6f8 0%, #b5bec4 45%, #7b848b 100%)',
          border: '1px solid #636b72',
          boxShadow: '2px 3px 5px rgba(0, 0, 0, 0.52), inset 0 1px 1px rgba(255,255,255,0.75)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* Raised inner can */}
        <div
          style={{
            width: vertical ? 13 : 36,
            height: vertical ? 36 : 13,
            borderRadius: 8,
            background: 'linear-gradient(135deg, #e7ecef 0%, #c6cfd4 52%, #9aa3aa 100%)',
            border: '1px solid rgba(255,255,255,0.65)',
            boxShadow: '0 1px 2px rgba(0,0,0,0.35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {label && (
            <span
              style={{
                fontSize: 6.5,
                fontFamily: 'monospace',
                fontWeight: 700,
                color: 'rgba(55,62,68,0.65)',
                transform: vertical ? 'rotate(-90deg)' : undefined,
                whiteSpace: 'nowrap',
              }}
            >
              {label}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

/**
 * Blue DB9 RS-232 Serial Connector with metal D-sub flange and hex standoffs
 */
export const Db9Connector: React.FC<{ x: number; y: number }> = ({ x, y }) => {
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: 58,
        height: 112,
        pointerEvents: 'none',
      }}
    >
      {/* Silver steel mounting flange */}
      <div
        style={{
          position: 'absolute',
          left: 10,
          top: 0,
          width: 38,
          height: 112,
          borderRadius: 4,
          background: 'linear-gradient(90deg, #dce2e6 0%, #b4bdc4 55%, #848d94 100%)',
          border: '1px solid #677077',
          boxShadow: '3px 4px 8px rgba(0,0,0,0.55), inset 1px 0 1px rgba(255,255,255,0.75)',
        }}
      >
        {/* Top & Bottom Hex Standoff / Mounting Screws */}
        {[8, 90].map((topPos, idx) => (
          <div
            key={idx}
            style={{
              position: 'absolute',
              left: 11,
              top: topPos,
              width: 14,
              height: 14,
              borderRadius: '50%',
              background: 'radial-gradient(circle at 35% 35%, #eef2f5, #9aa2a9 70%, #5e666d)',
              border: '1px solid #596168',
              boxShadow: 'inset 0 1px 2px rgba(255,255,255,0.65), 0 1px 2px rgba(0,0,0,0.5)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: '#22262a',
              }}
            />
          </div>
        ))}
      </div>

      {/* Blue D-sub plastic shell */}
      <div
        style={{
          position: 'absolute',
          left: 16,
          top: 26,
          width: 28,
          height: 60,
          borderRadius: 5,
          background: 'linear-gradient(90deg, #2d6cd6 0%, #1c50ad 65%, #143b82 100%)',
          border: '2px solid #cfd6dc',
          boxShadow: 'inset 2px 2px 5px rgba(0,0,0,0.6), 2px 2px 4px rgba(0,0,0,0.45)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* 9 pin holes (5 on outer column, 4 on inner column) */}
        <svg width="20" height="48" viewBox="0 0 20 48">
          {[0, 1, 2, 3, 4].map((i) => (
            <circle key={`col1-${i}`} cx="6" cy={6 + i * 9} r="2.1" fill="#0d172b" stroke="#8ab4f8" strokeWidth="0.5" />
          ))}
          {[0, 1, 2, 3].map((i) => (
            <circle key={`col2-${i}`} cx="14" cy={10.5 + i * 9} r="2.1" fill="#0d172b" stroke="#8ab4f8" strokeWidth="0.5" />
          ))}
        </svg>
      </div>

      {/* Rear black plastic housing on PCB side */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 24,
          width: 14,
          height: 64,
          borderRadius: '2px 0 0 2px',
          background: 'linear-gradient(180deg, #292c30 0%, #141619 100%)',
          border: '1px solid #35393e',
        }}
      />
    </div>
  );
};

/**
 * Silver USB Type-A Port + Plugged Black USB Connector & Cable exiting right
 */
export const UsbPortAndCable: React.FC<{ x: number; y: number }> = ({ x, y }) => {
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: 260,
        height: 76,
        pointerEvents: 'none',
      }}
    >
      {/* USB Type-A Metallic Receptacle Cage */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 10,
          width: 64,
          height: 54,
          borderRadius: 2,
          background: 'linear-gradient(180deg, #e7ecef 0%, #c1c8ce 45%, #8d959c 100%)',
          border: '1px solid #6c747a',
          boxShadow: '2px 4px 8px rgba(0,0,0,0.55), inset 0 1px 1px rgba(255,255,255,0.85)',
        }}
      >
        {/* Top metal shield cutouts characteristic of USB-A */}
        <div
          style={{
            position: 'absolute',
            left: 16,
            top: 11,
            width: 14,
            height: 9,
            borderRadius: 1,
            background: '#2c3135',
            borderTop: '2px solid #7f878e',
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: 16,
            bottom: 11,
            width: 14,
            height: 9,
            borderRadius: 1,
            background: '#2c3135',
            borderBottom: '2px solid #7f878e',
          }}
        />
        {/* Metallic seam line */}
        <div
          style={{
            position: 'absolute',
            right: 6,
            top: 4,
            bottom: 4,
            width: 2,
            background: 'rgba(80, 88, 94, 0.35)',
          }}
        />
      </div>

      {/* Inserted Black USB Plug Boot */}
      <div
        style={{
          position: 'absolute',
          left: 60,
          top: 14,
          width: 66,
          height: 46,
          borderRadius: '2px 5px 5px 2px',
          background: 'linear-gradient(180deg, #2d3035 0%, #17191c 55%, #0c0d0f 100%)',
          border: '1px solid #393d43',
          boxShadow: '3px 5px 10px rgba(0,0,0,0.68), inset 0 1px 0 rgba(255,255,255,0.1)',
        }}
      >
        {/* Molded grip ridges */}
        {[12, 20, 28].map((rx) => (
          <div
            key={rx}
            style={{
              position: 'absolute',
              left: rx,
              top: 7,
              bottom: 7,
              width: 3,
              borderRadius: 1,
              background: 'rgba(0,0,0,0.55)',
              borderRight: '1px solid rgba(255,255,255,0.06)',
            }}
          />
        ))}
      </div>

      {/* Strain relief neck */}
      <div
        style={{
          position: 'absolute',
          left: 124,
          top: 23,
          width: 28,
          height: 28,
          borderRadius: '0 4px 4px 0',
          background: 'linear-gradient(180deg, #272a2e 0%, #121417 65%, #090a0c 100%)',
          boxShadow: '2px 4px 7px rgba(0,0,0,0.65)',
        }}
      />

      {/* Curved Black USB Cable exiting right off the board */}
      <svg
        width="140"
        height="76"
        viewBox="0 0 140 76"
        style={{ position: 'absolute', left: 148, top: 0, overflow: 'visible' }}
      >
        <defs>
          <linearGradient id="usbCableGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#34383e" />
            <stop offset="35%" stopColor="#17191c" />
            <stop offset="100%" stopColor="#090a0c" />
          </linearGradient>
        </defs>
        {/* Cable drop shadow */}
        <path
          d="M 0 42 C 45 42, 75 46, 130 50"
          fill="none"
          stroke="rgba(0,0,0,0.55)"
          strokeWidth="18"
          strokeLinecap="round"
        />
        {/* Main cable body */}
        <path
          d="M 0 37 C 45 37, 75 41, 130 45"
          fill="none"
          stroke="url(#usbCableGrad)"
          strokeWidth="15"
          strokeLinecap="round"
        />
        {/* Specular highlight */}
        <path
          d="M 2 33 C 45 33, 75 37, 128 41"
          fill="none"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
};

/**
 * Axial Resistor (blue metal-film or tan carbon-film)
 */
export const AxialResistor: React.FC<{
  x: number;
  y: number;
  vertical?: boolean;
  variant?: 'blue' | 'tan';
}> = ({ x, y, vertical = false, variant = 'blue' }) => {
  const w = vertical ? 10 : 28;
  const h = vertical ? 28 : 10;
  const bodyColor =
    variant === 'blue'
      ? 'linear-gradient(135deg, #4f8bd6 0%, #2b62a8 55%, #1c4478 100%)'
      : 'linear-gradient(135deg, #dfbf95 0%, #c19a6b 55%, #947147 100%)';

  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: w,
        height: h,
        display: 'flex',
        flexDirection: vertical ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none',
      }}
    >
      {/* Leads */}
      <div
        style={{
          position: 'absolute',
          ...(vertical
            ? { width: 2, height: '100%', top: 0 }
            : { height: 2, width: '100%', left: 0 }),
          background: '#c9d1d6',
        }}
      />
      {/* Body */}
      <div
        style={{
          position: 'relative',
          width: vertical ? 9 : 18,
          height: vertical ? 18 : 9,
          borderRadius: 3,
          background: bodyColor,
          boxShadow: '1px 2px 3px rgba(0,0,0,0.45)',
          overflow: 'hidden',
        }}
      >
        {/* Color bands */}
        <div
          style={{
            position: 'absolute',
            ...(vertical
              ? { left: 0, right: 0, top: 3, height: 2 }
              : { top: 0, bottom: 0, left: 3, width: 2 }),
            background: '#a63429',
          }}
        />
        <div
          style={{
            position: 'absolute',
            ...(vertical
              ? { left: 0, right: 0, top: 8, height: 2 }
              : { top: 0, bottom: 0, left: 8, width: 2 }),
            background: '#1e2124',
          }}
        />
        <div
          style={{
            position: 'absolute',
            ...(vertical
              ? { left: 0, right: 0, bottom: 3, height: 2 }
              : { top: 0, bottom: 0, right: 3, width: 2 }),
            background: '#d4a638',
          }}
        />
      </div>
    </div>
  );
};

/**
 * Small Electrolytic / Radial Capacitor
 */
export const ElectrolyticCap: React.FC<{ x: number; y: number; size?: number }> = ({
  x,
  y,
  size = 16,
}) => (
  <div
    style={{
      position: 'absolute',
      left: x,
      top: y,
      width: size,
      height: size,
      borderRadius: '50%',
      background: 'radial-gradient(circle at 35% 32%, #484d54 0%, #1b1d21 62%, #0e0f12 100%)',
      border: '1px solid #596068',
      boxShadow: '2px 3px 5px rgba(0,0,0,0.58)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      pointerEvents: 'none',
    }}
  >
    <div
      style={{
        width: size * 0.62,
        height: size * 0.62,
        borderRadius: '50%',
        background: 'linear-gradient(135deg, #c7cfd4 0%, #8e979e 100%)',
        opacity: 0.78,
      }}
    />
  </div>
);

/**
 * White 3-pin JST / Header Connector (upper right of PCB)
 */
export const WhiteHeaderConnector: React.FC<{ x: number; y: number }> = ({ x, y }) => (
  <div
    style={{
      position: 'absolute',
      left: x,
      top: y,
      width: 26,
      height: 46,
      borderRadius: 2.5,
      background: 'linear-gradient(160deg, #f7f9fa 0%, #dde2e5 65%, #bfc6cb 100%)',
      border: '1px solid #9da5ab',
      boxShadow: '2px 3px 6px rgba(0,0,0,0.48), inset 0 1px 0 rgba(255,255,255,0.9)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'space-around',
      padding: '6px 0',
      pointerEvents: 'none',
    }}
  >
    {[0, 1, 2].map((i) => (
      <div
        key={i}
        style={{
          width: 7,
          height: 5,
          borderRadius: 1,
          background: 'linear-gradient(135deg, #e7edf2 0%, #99a2aa 100%)',
          border: '1px solid #6b737a',
        }}
      />
    ))}
  </div>
);

/**
 * 2x3 Jumper Pin Header with black shunt cap
 */
export const JumperHeader: React.FC<{ x: number; y: number }> = ({ x, y }) => (
  <div
    style={{
      position: 'absolute',
      left: x,
      top: y,
      width: 22,
      height: 32,
      background: '#16181b',
      border: '1px solid #30343a',
      borderRadius: 2,
      boxShadow: '1px 2px 4px rgba(0,0,0,0.5)',
      padding: 3,
      display: 'grid',
      gridTemplateColumns: '1fr 1fr',
      gap: 4,
      placeItems: 'center',
      pointerEvents: 'none',
    }}
  >
    {[0, 1, 2, 3, 4, 5].map((i) => (
      <div
        key={i}
        style={{
          width: 4,
          height: 4,
          background: 'linear-gradient(135deg, #f2e19c, #b5953c)',
        }}
      />
    ))}
    {/* Black shunt cap over top two pins */}
    <div
      style={{
        position: 'absolute',
        left: 2,
        top: 2,
        right: 2,
        height: 11,
        borderRadius: 1.5,
        background: 'linear-gradient(180deg, #32363d, #191b1f)',
        border: '1px solid #494e57',
      }}
    />
  </div>
);

/**
 * Metallic Corner Mounting Screw
 */
export const MountingScrew: React.FC<{ x: number; y: number; size?: number }> = ({
  x,
  y,
  size = 13,
}) => (
  <div
    style={{
      position: 'absolute',
      left: x,
      top: y,
      width: size,
      height: size,
      borderRadius: '50%',
      background: 'radial-gradient(circle at 35% 35%, #d6b667 0%, #9e7e36 65%, #5c471b 100%)',
      border: '1px solid #473614',
      boxShadow: '1px 2px 4px rgba(0,0,0,0.55), inset 0 1px 1px rgba(255,245,210,0.5)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      pointerEvents: 'none',
    }}
  >
    <div
      style={{
        width: size * 0.65,
        height: 1.6,
        background: '#3d2e11',
        transform: 'rotate(-28deg)',
      }}
    />
  </div>
);
