import React from 'react';

export interface ICChipProps {
  x: number;
  y: number;
  width: number;
  height: number;
  pins: number;
  label?: string;
  sublabel?: string;
  rotation?: number;
}

/**
 * Realistic black plastic Dual In-line Package (DIP) IC with metallic gull/bent
 * leads protruding on both left and right sides into PCB solder pads.
 */
export const ICChip: React.FC<ICChipProps> = ({
  x,
  y,
  width,
  height,
  pins,
  label,
  sublabel,
  rotation = 0,
}) => {
  const pinsPerSide = Math.floor(pins / 2);
  const pinPaddingTop = 10;
  const usableH = height - pinPaddingTop * 2;
  const step = pinsPerSide > 1 ? usableH / (pinsPerSide - 1) : 0;

  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width,
        height,
        transform: rotation ? `rotate(${rotation}deg)` : undefined,
        pointerEvents: 'none',
      }}
    >
      {Array.from({ length: pinsPerSide }, (_, idx) => {
        const py = pinPaddingTop + idx * step;
        return (
          <React.Fragment key={idx}>
            <div
              style={{
                position: 'absolute',
                left: -9,
                top: py - 3,
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: 'radial-gradient(circle at 35% 35%, #eef3f7, #9aa4ad 70%, #5a636b)',
                boxShadow: '0 0 1px rgba(0,0,0,0.6)',
              }}
            />
            <div
              style={{
                position: 'absolute',
                left: -6,
                top: py - 1.6,
                width: 7,
                height: 3.2,
                borderRadius: '1px 0 0 1px',
                background: 'linear-gradient(180deg, #f2f5f7 0%, #aeb7bf 45%, #69727a 100%)',
                boxShadow: '0 1px 1px rgba(0,0,0,0.55)',
              }}
            />
            <div
              style={{
                position: 'absolute',
                right: -9,
                top: py - 3,
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: 'radial-gradient(circle at 35% 35%, #eef3f7, #9aa4ad 70%, #5a636b)',
                boxShadow: '0 0 1px rgba(0,0,0,0.6)',
              }}
            />
            <div
              style={{
                position: 'absolute',
                right: -6,
                top: py - 1.6,
                width: 7,
                height: 3.2,
                borderRadius: '0 1px 1px 0',
                background: 'linear-gradient(180deg, #f2f5f7 0%, #aeb7bf 45%, #69727a 100%)',
                boxShadow: '0 1px 1px rgba(0,0,0,0.55)',
              }}
            />
          </React.Fragment>
        );
      })}

      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          borderRadius: 3,
          background: 'linear-gradient(135deg, #2b2d31 0%, #181a1d 42%, #101113 100%)',
          border: '1px solid #35383e',
          boxShadow:
            '3px 5px 8px rgba(0, 0, 0, 0.62), inset 1px 1px 1px rgba(255, 255, 255, 0.1), inset -2px -2px 3px rgba(0, 0, 0, 0.7)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: '3px 4px',
            borderRadius: 2,
            border: '1px solid rgba(255,255,255,0.04)',
            background: 'linear-gradient(180deg, rgba(255,255,255,0.04) 0%, transparent 18%, rgba(0,0,0,0.22) 100%)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: -1,
            left: '50%',
            transform: 'translateX(-50%)',
            width: Math.min(14, width * 0.34),
            height: 7,
            borderRadius: '0 0 8px 8px',
            background: '#0c0d0f',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            boxShadow: 'inset 0 2px 3px rgba(0,0,0,0.9)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: 7,
            left: 6,
            width: 4,
            height: 4,
            borderRadius: '50%',
            background: '#2c2f34',
            boxShadow: 'inset 0 1px 1px rgba(0,0,0,0.8)',
          }}
        />
        {(label || sublabel) && (
          <div
            style={{
              transform: 'rotate(-90deg)',
              whiteSpace: 'nowrap',
              textAlign: 'center',
              color: 'rgba(195, 202, 208, 0.42)',
              fontFamily: 'monospace',
              letterSpacing: '0.7px',
              lineHeight: 1.15,
            }}
          >
            {label && (
              <div style={{ fontSize: width > 45 ? 10.5 : 8, fontWeight: 700 }}>{label}</div>
            )}
            {sublabel && (
              <div style={{ fontSize: width > 45 ? 8 : 6.5, opacity: 0.8 }}>{sublabel}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
