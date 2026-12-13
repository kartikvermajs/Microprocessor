/**
 * Intel 8085 CPU Register & Flag Model.
 */

export interface CpuRegisters {
  A: number;
  B: number;
  C: number;
  D: number;
  E: number;
  H: number;
  L: number;
  SP: number;
  PC: number;
  /** Flags byte: S(7) Z(6) 0 AC(4) 0 P(2) 1 CY(0) */
  F: number;
  halted: boolean;
}

export function createInitialRegisters(pc = 0x2000): CpuRegisters {
  return {
    A: 0,
    B: 0,
    C: 0,
    D: 0,
    E: 0,
    H: 0,
    L: 0,
    SP: 0xffff,
    PC: pc & 0xffff,
    F: 0x02,
    halted: false,
  };
}

export function parityBit(val: number): number {
  let v = val & 0xff;
  let ones = 0;
  for (let i = 0; i < 8; i++) {
    ones += v & 1;
    v >>= 1;
  }
  return ones % 2 === 0 ? 1 : 0;
}

export function setSzpFlags(f: number, res: number): number {
  const v = res & 0xff;
  let nf = f & ~0xc4; // clear S(0x80), Z(0x40), P(0x04)
  if (v & 0x80) nf |= 0x80;
  if (v === 0) nf |= 0x40;
  if (parityBit(v)) nf |= 0x04;
  return nf | 0x02;
}

export function getFlagsDecoded(f: number) {
  return {
    S: (f >> 7) & 1,
    Z: (f >> 6) & 1,
    AC: (f >> 4) & 1,
    P: (f >> 2) & 1,
    CY: f & 1,
  };
}
