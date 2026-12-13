import React from 'react';

export interface PCBConnectorProps {
  x: number;
  y: number;
  cols: number;
  rows?: number;
  orientation?: 'horizontal' | 'vertical';
  notchSide?: 'bottom' | 'left' | 'right';
}

/**
 * Shrouded black IDC box pin header (used along top edge and left edge of PCB).
 */
export const PCBConnector: React.FC<PCBConnectorProps> = ({
  x,
  y,
  cols,
  rows = 2,
  orientation = 'horizontal',
  notchSide = 'bottom',
}) => {
  const pitch = 8;
  const innerW = (orientation === 'horizontal' ? cols : rows) * pitch + 8;
  const innerH = (orientation === 'horizontal' ? rows : cols) * pitch + 8;
  const width = innerW + 10;
  const height = innerH + 10;

  const pinElements: React.ReactNode[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const px = orientation === 'horizontal' ? 9 + c * pitch : 9 + r * pitch;
      const py = orientation === 'horizontal' ? 9 + r * pitch : 9 + c * pitch;
      pinElements.push(
        <div
          key={`${r}-${c}`}
          style={{
            position: 'absolute',
            left: px,
            top: py,
            width: 3.4,
            height: 3.4,
            borderRadius: 0.6,
            background: 'linear-gradient(135deg, #f3e6b8 0%, #c4a75b 55%, #846c31 100%)',
            boxShadow: '0 0 2px rgba(0,0,0,0.85)',
          }}
        />
      );
    }
  }

  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width,
        height,
        borderRadius: 2.5,
        background: 'linear-gradient(160deg, #2c2f34 0%, #16181b 65%, #0e1012 100%)',
        border: '1px solid #383c42',
        boxShadow:
          '3px 4px 7px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255,255,255,0.1)',
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: 4,
          top: 4,
          right: 4,
          bottom: 4,
          background: '#090a0c',
          boxShadow: 'inset 0 2px 5px rgba(0,0,0,0.95)',
          border: '1px solid #22252a',
        }}
      />
      {notchSide === 'bottom' && (
        <div
          style={{
            position: 'absolute',
            bottom: 0,
            left: '50%',
            transform: 'translateX(-50%)',
            width: 16,
            height: 5,
            background: '#0a0b0d',
          }}
        />
      )}
      {notchSide === 'right' && (
        <div
          style={{
            position: 'absolute',
            right: 0,
            top: '50%',
            transform: 'translateY(-50%)',
            width: 5,
            height: 16,
            background: '#0a0b0d',
          }}
        />
      )}
      {pinElements}
    </div>
  );
};
