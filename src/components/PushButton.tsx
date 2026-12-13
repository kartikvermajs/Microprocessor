import React, { useState } from 'react';

export interface PushButtonProps {
  x: number;
  y: number;
  labelTop: string;
  labelBottom?: string;
  hotkeyHint?: string;
  externalPressed?: boolean;
  onPress?: () => void;
}

/**
 * Physical 12x12mm square metal-framed tactile push button with round black plunger
 * and PCB silkscreen label underneath.
 */
export const PushButton: React.FC<PushButtonProps> = ({
  x,
  y,
  labelTop,
  labelBottom,
  hotkeyHint,
  externalPressed = false,
  onPress,
}) => {
  const [localPressed, setLocalPressed] = useState(false);
  const isPressed = localPressed || externalPressed;

  const triggerPress = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setLocalPressed(true);
    onPress?.();
    window.setTimeout(() => setLocalPressed(false), 130);
  };

  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: 62,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
      }}
    >
      <button
        type="button"
        onClick={triggerPress}
        aria-label={labelBottom ? `${labelTop} ${labelBottom}` : labelTop}
        title={hotkeyHint ? `${labelTop}${labelBottom ? ' ' + labelBottom : ''} (${hotkeyHint})` : labelTop}
        className={`tactile-btn-wrap ${isPressed ? 'is-pressed' : ''}`}
        style={{
          position: 'relative',
          width: 44,
          height: 44,
          padding: 0,
          borderRadius: 4,
          border: '1px solid #757d84',
          background: 'linear-gradient(145deg, #d7dde2 0%, #a5adb4 55%, #7d858c 100%)',
          boxShadow: isPressed
            ? '1px 2px 3px rgba(0, 0, 0, 0.7), 0 0 10px rgba(155, 255, 110, 0.4)'
            : '2px 4px 7px rgba(0, 0, 0, 0.62), inset 0 1px 0 rgba(255,255,255,0.8)',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'box-shadow 70ms ease',
        }}
      >
        {[
          { left: 3, top: 3 },
          { right: 3, top: 3 },
          { left: 3, bottom: 3 },
          { right: 3, bottom: 3 },
        ].map((pos, idx) => (
          <div
            key={idx}
            style={{
              position: 'absolute',
              ...pos,
              width: 5,
              height: 5,
              borderRadius: '50%',
              background: '#2a2e33',
              boxShadow: 'inset 0 1px 1px rgba(0,0,0,0.8)',
            }}
          />
        ))}

        <div
          style={{
            width: 30,
            height: 30,
            borderRadius: 3,
            background: 'linear-gradient(145deg, #f3f1e8 0%, #d4d0c3 100%)',
            boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            className="tactile-btn-plunger"
            style={{
              width: 21,
              height: 21,
              borderRadius: '50%',
              background: isPressed
                ? 'radial-gradient(circle at 42% 40%, #2b2e33 0%, #141619 70%, #070809 100%)'
                : 'radial-gradient(circle at 38% 35%, #45494f 0%, #1c1e21 62%, #0c0d0f 100%)',
              border: '1px solid #090a0b',
              transform: isPressed ? 'translateY(1.8px) scale(0.94)' : 'none',
              boxShadow: isPressed
                ? 'inset 0 2px 4px rgba(0,0,0,0.9), 0 1px 1px rgba(0,0,0,0.5)'
                : '0 3px 4px rgba(0,0,0,0.65), inset 0 1px 1px rgba(255,255,255,0.2)',
            }}
          />
        </div>
      </button>

      <div
        style={{
          marginTop: 5,
          textAlign: 'center',
          color: 'rgba(238, 249, 241, 0.9)',
          fontFamily: 'monospace',
          fontSize: 8.5,
          fontWeight: 700,
          lineHeight: 1.15,
          letterSpacing: '0.3px',
          pointerEvents: 'none',
          whiteSpace: 'nowrap',
        }}
      >
        <div>{labelTop}</div>
        {labelBottom && <div>{labelBottom}</div>}
      </div>
    </div>
  );
};
