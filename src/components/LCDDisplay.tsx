import React, { useEffect, useState } from 'react';

const FONT_5X7: Record<string, number[]> = {
  ' ': [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
  '!': [0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04],
  '"': [0x0a, 0x0a, 0x00, 0x00, 0x00, 0x00, 0x00],
  '#': [0x0a, 0x0a, 0x1f, 0x0a, 0x1f, 0x0a, 0x0a],
  '$': [0x04, 0x0f, 0x14, 0x0e, 0x05, 0x1e, 0x04],
  '%': [0x18, 0x19, 0x02, 0x04, 0x08, 0x13, 0x03],
  '&': [0x0c, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0d],
  "'": [0x06, 0x04, 0x08, 0x00, 0x00, 0x00, 0x00],
  '(': [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ')': [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  '*': [0x00, 0x04, 0x15, 0x0e, 0x15, 0x04, 0x00],
  '+': [0x00, 0x04, 0x04, 0x1f, 0x04, 0x04, 0x00],
  ',': [0x00, 0x00, 0x00, 0x00, 0x0c, 0x04, 0x08],
  '-': [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00],
  '.': [0x00, 0x00, 0x00, 0x00, 0x00, 0x0c, 0x0c],
  '/': [0x01, 0x02, 0x02, 0x04, 0x08, 0x08, 0x10],
  '0': [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  '1': [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  '2': [0x0e, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1f],
  '3': [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  '4': [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  '5': [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  '6': [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  '7': [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  '8': [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  '9': [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  ':': [0x00, 0x0c, 0x0c, 0x00, 0x0c, 0x0c, 0x00],
  ';': [0x00, 0x0c, 0x0c, 0x00, 0x0c, 0x04, 0x08],
  '<': [0x02, 0x04, 0x08, 0x10, 0x08, 0x04, 0x02],
  '=': [0x00, 0x00, 0x1f, 0x00, 0x1f, 0x00, 0x00],
  '>': [0x10, 0x08, 0x04, 0x02, 0x04, 0x08, 0x10],
  '?': [0x0e, 0x11, 0x01, 0x02, 0x04, 0x00, 0x04],
  '@': [0x0e, 0x11, 0x17, 0x15, 0x17, 0x10, 0x0f],
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1c, 0x12, 0x11, 0x11, 0x11, 0x12, 0x1c],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x11, 0x19, 0x15, 0x13, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x15, 0x0a],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  '[': [0x0e, 0x08, 0x08, 0x08, 0x08, 0x08, 0x0e],
  ']': [0x0e, 0x02, 0x02, 0x02, 0x02, 0x02, 0x0e],
  '^': [0x04, 0x0a, 0x11, 0x00, 0x00, 0x00, 0x00],
  '_': [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
};

export function computeVisibleLcdRow(
  text: string,
  autoScrollTick: number,
  manualOffset = 0
): { visible: string; offset: number; hasLeft: boolean; hasRight: boolean } {
  const clean = text.toUpperCase();
  if (clean.length <= 16) {
    return {
      visible: clean.padEnd(16, ' '),
      offset: 0,
      hasLeft: false,
      hasRight: false,
    };
  }

  const maxOffset = clean.length - 16;
  let offset = manualOffset;
  if (manualOffset === 0) {
    const pause = 3;
    const cycle = maxOffset + pause * 2;
    const step = autoScrollTick % cycle;
    offset = Math.min(maxOffset, Math.max(0, step - pause));
  } else {
    offset = Math.min(maxOffset, Math.max(0, manualOffset));
  }

  return {
    visible: clean.slice(offset, offset + 16).padEnd(16, ' '),
    offset,
    hasLeft: offset > 0,
    hasRight: offset < maxOffset,
  };
}

export interface LCDDisplayProps {
  x: number;
  y: number;
  isOn: boolean;
  line1: string;
  line2: string;
  cursorPos?: { row: 0 | 1; col: number } | null;
  scrollOffset1?: number;
  scrollOffset2?: number;
}

/**
 * Physically mounted 16x2 Green Backlit HD44780 Character LCD Module.
 */
export const LCDDisplay: React.FC<LCDDisplayProps> = ({
  x,
  y,
  isOn,
  line1,
  line2,
  cursorPos = null,
  scrollOffset1,
  scrollOffset2,
}) => {
  const [cursorBlinkOn, setCursorBlinkOn] = useState(true);
  const [autoScrollTick, setAutoScrollTick] = useState(0);

  useEffect(() => {
    if (!isOn || !cursorPos) {
      setCursorBlinkOn(false);
      return;
    }
    setCursorBlinkOn(true);
    const id = window.setInterval(() => {
      setCursorBlinkOn((prev) => !prev);
    }, 500);
    return () => window.clearInterval(id);
  }, [isOn, cursorPos?.row, cursorPos?.col, line1, line2]);

  useEffect(() => {
    setAutoScrollTick(0);
    const needsAutoScroll =
      isOn &&
      ((line1.length > 16 && scrollOffset1 === undefined) ||
        (line2.length > 16 && scrollOffset2 === undefined));
    if (!needsAutoScroll) return;

    const id = window.setInterval(() => {
      setAutoScrollTick((t) => t + 1);
    }, 340);
    return () => window.clearInterval(id);
  }, [isOn, line1, line2, scrollOffset1, scrollOffset2]);

  const computeRowWithCursor = (
    raw: string,
    rowIndex: 0 | 1,
    explicitOffset: number | undefined
  ) => {
    if (explicitOffset !== undefined) {
      return computeVisibleLcdRow(raw, autoScrollTick, explicitOffset);
    }
    if (cursorPos && cursorPos.row === rowIndex && raw.length > 15) {
      const targetOffset = Math.max(0, cursorPos.col - 14);
      const maxOff = Math.max(0, raw.length - 15);
      const clamped = Math.min(maxOff, targetOffset);
      return {
        visible: raw.toUpperCase().slice(clamped, clamped + 16).padEnd(16, ' '),
        offset: clamped,
        hasLeft: clamped > 0,
        hasRight: clamped + 16 < raw.length,
      };
    }
    return computeVisibleLcdRow(raw, autoScrollTick, 0);
  };

  const row0 = computeRowWithCursor(line1, 0, scrollOffset1);
  const row1 = computeRowWithCursor(line2, 1, scrollOffset2);
  const rows = [row0, row1];
  const headerPins = Array.from({ length: 16 }, (_, i) => i);

  return (
    <div
      className="lcd-module-root"
      style={{ left: x, top: y }}
      data-testid="lcd-display"
      data-lcd-line1={row0.visible}
      data-lcd-line2={row1.visible}
    >
      <div className="lcd-ribbon-header">
        {headerPins.map((p) => (
          <div
            key={p}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              height: 5,
            }}
          >
            <div
              style={{
                width: 8,
                height: 3.5,
                borderRadius: 1,
                background: 'linear-gradient(180deg, #f3f6f8, #9aa3ab)',
              }}
            />
            <div
              style={{
                width: 12,
                height: 4,
                borderRadius: 0.5,
                background: 'linear-gradient(180deg, #e5eaee, #adb5bc)',
              }}
            />
          </div>
        ))}
      </div>

      <div className={`lcd-daughterboard ${isOn ? 'is-on' : ''}`}>
        {[
          { left: 7, top: 7 },
          { right: 7, top: 7 },
          { left: 7, bottom: 7 },
          { right: 7, bottom: 7 },
        ].map((pos, idx) => (
          <div
            key={idx}
            style={{
              position: 'absolute',
              ...pos,
              width: 14,
              height: 14,
              borderRadius: '50%',
              background: 'radial-gradient(circle at 35% 35%, #ebd183 0%, #ad8b36 65%, #664e15 100%)',
              border: '1px solid #4a370c',
              boxShadow: '1px 2px 3px rgba(0,0,0,0.6)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                width: 9,
                height: 1.8,
                background: '#3d2d08',
                transform: `rotate(${idx * 35 - 20}deg)`,
              }}
            />
          </div>
        ))}

        <div className={`lcd-backlight-bleed ${isOn ? 'is-on' : ''}`} />

        <div className="lcd-metal-bezel">
          <div className={`lcd-glass-window ${isOn ? 'is-on' : ''}`}>
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background:
                  'linear-gradient(135deg, rgba(255,255,255,0.12) 0%, transparent 40%, rgba(0,0,0,0.06) 100%)',
                pointerEvents: 'none',
              }}
            />
            <svg width="302" height="96" viewBox="0 0 302 96">
              {rows.map((rowData, rIdx) => {
                const rowStr = rowData.visible;
                return Array.from({ length: 16 }, (_, cIdx) => {
                  const ch = (rowStr[cIdx] || ' ').toUpperCase();
                  const glyph = FONT_5X7[ch] ?? FONT_5X7[' '];
                  const isUnderlineChar = ch === '_';
                  const visibleCursorCol =
                    cursorPos && cursorPos.row === rIdx
                      ? cursorPos.col - rowData.offset
                      : -1;
                  const hasCursor =
                    isOn && cursorBlinkOn && visibleCursorCol === cIdx;
                  const cellX = 4 + cIdx * 18.6;
                  const cellY = 6 + rIdx * 46;

                  return (
                    <g key={`${rIdx}-${cIdx}`} transform={`translate(${cellX}, ${cellY})`}>
                      {Array.from({ length: 8 }, (_, py) => {
                        const rowBits =
                          py < 7
                            ? glyph[py]
                            : isUnderlineChar || hasCursor
                              ? 0x1f
                              : 0x00;

                        return Array.from({ length: 5 }, (_, px) => {
                          const bitOn = isOn && ((rowBits >> (4 - px)) & 1) === 1;
                          return (
                            <rect
                              key={`${px}-${py}`}
                              x={px * 3.1}
                              y={py * 4.5}
                              width={2.6}
                              height={3.9}
                              rx={0.25}
                              fill={
                                bitOn
                                  ? '#182c04'
                                  : isOn
                                    ? 'rgba(30, 62, 5, 0.11)'
                                    : 'rgba(20, 32, 12, 0.16)'
                              }
                            />
                          );
                        });
                      })}
                    </g>
                  );
                });
              })}
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
};
