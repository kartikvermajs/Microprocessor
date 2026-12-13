import React from 'react';

export interface StatusLEDProps {
  x: number;
  y: number;
  isOn: boolean;
  isRunning?: boolean;
  isActivityPulse?: boolean;
}

/**
 * Small green 3mm status LEDs positioned immediately to the right of the 16x2 LCD.
 */
export const StatusLED: React.FC<StatusLEDProps> = ({
  x,
  y,
  isOn,
  isRunning = false,
  isActivityPulse = false,
}) => {
  const leds = [
    { dy: 0, label: 'PWR', lit: isOn },
    { dy: 24, label: 'RUN', lit: isOn && (isRunning || isActivityPulse) },
  ];

  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: 34,
        height: 50,
        pointerEvents: 'none',
      }}
    >
      {leds.map((led, idx) => (
        <div
          key={idx}
          style={{
            position: 'absolute',
            left: 0,
            top: led.dy,
            display: 'flex',
            alignItems: 'center',
            gap: 5,
          }}
        >
          <div
            style={{
              width: 11,
              height: 11,
              borderRadius: '50%',
              background: led.lit
                ? 'radial-gradient(circle at 35% 32%, #eaffd6 0%, #5dff4f 45%, #00b82e 100%)'
                : 'radial-gradient(circle at 35% 32%, #3a5e3c 0%, #1b381d 70%, #0d210f 100%)',
              border: '1px solid #162e18',
              boxShadow: led.lit
                ? '0 0 12px 3px rgba(85, 255, 95, 0.85), inset 0 1px 1px rgba(255,255,255,0.8)'
                : 'inset 0 1px 2px rgba(0,0,0,0.65)',
              transition: 'all 120ms ease',
            }}
          />
          <span
            style={{
              fontSize: 7.5,
              fontFamily: 'monospace',
              fontWeight: 700,
              color: 'rgba(235, 248, 238, 0.8)',
            }}
          >
            {led.label}
          </span>
        </div>
      ))}
    </div>
  );
};
