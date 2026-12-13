import React from 'react';

export interface PowerSwitchProps {
  isOn: boolean;
  onToggle: () => void;
}

/**
 * Top-right red illuminated rocker power switch mounted in the green panel.
 */
export const PowerSwitch: React.FC<PowerSwitchProps> = ({ isOn, onToggle }) => {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.currentTarget.blur();
        onToggle();
      }}
      aria-label={isOn ? 'Turn trainer board power off' : 'Turn trainer board power on'}
      aria-pressed={isOn}
      className="power-rocker-btn"
      title={isOn ? 'Power: ON (Click to switch OFF)' : 'Power: OFF (Click to switch ON)'}
      style={{
        position: 'absolute',
        right: 92,
        top: 12,
        width: 44,
        height: 58,
        padding: 4,
        borderRadius: 4,
        border: '1px solid #35393e',
        background: 'linear-gradient(160deg, #272a2f 0%, #121417 100%)',
        boxShadow: isOn
          ? '0 3px 8px rgba(0,0,0,0.6), 0 0 22px rgba(255, 45, 30, 0.35)'
          : '0 3px 8px rgba(0,0,0,0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          borderRadius: 2.5,
          overflow: 'hidden',
          border: isOn ? '1px solid #ff6a5e' : '1px solid #6b1515',
          background: isOn
            ? 'radial-gradient(circle at 50% 58%, #ff9b82 0%, #ff2e22 38%, #bd0d0d 85%, #8a0707 100%)'
            : 'linear-gradient(180deg, #871616 0%, #5c0c0c 55%, #420707 100%)',
          boxShadow: isOn
            ? 'inset 0 2px 6px rgba(255, 220, 195, 0.75), 0 0 14px rgba(255, 40, 25, 0.85)'
            : 'inset 0 2px 4px rgba(255, 160, 160, 0.16), inset 0 -3px 5px rgba(0,0,0,0.65)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '5px 0',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: '48%',
            height: 2,
            background: isOn ? 'rgba(130, 10, 10, 0.45)' : 'rgba(0, 0, 0, 0.5)',
          }}
        />
        <span
          style={{
            fontSize: 9,
            fontWeight: 800,
            color: isOn ? 'rgba(255, 240, 235, 0.85)' : 'rgba(255, 190, 190, 0.4)',
            lineHeight: 1,
          }}
        >
          I
        </span>
        <span
          style={{
            fontSize: 9,
            fontWeight: 800,
            color: isOn ? 'rgba(255, 220, 210, 0.65)' : 'rgba(255, 190, 190, 0.45)',
            lineHeight: 1,
          }}
        >
          O
        </span>
      </div>
    </button>
  );
};
