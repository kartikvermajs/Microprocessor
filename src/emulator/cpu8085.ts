import { disassemble8085 } from './disassembler';
import { formatHex2, formatHex4 } from './memory';
import { CpuRegisters, setSzpFlags } from './registers';

export type { CpuRegisters } from './registers';
export { createInitialRegisters } from './registers';

export interface UnsupportedInstructionError {
  addr: number;
  opcode: number;
  mnemonic: string;
}

export interface CpuStepResult {
  regs: CpuRegisters;
  unsupported?: UnsupportedInstructionError;
}

export interface ExecutionTraceEntry {
  step: number;
  addr: number;
  mnemonic: string;
  bytes: number[];
  afterA: number;
  afterB: number;
  afterHL: number;
  afterPC: number;
  afterF: number;
  halted: boolean;
  error?: string;
}

function applyAdd(regs: CpuRegisters, val: number, carryIn: number): void {
  const sum = regs.A + val + carryIn;
  const ac = ((regs.A & 0x0f) + (val & 0x0f) + carryIn) > 0x0f ? 0x10 : 0;
  let f = setSzpFlags(regs.F, sum) & ~0x11;
  f |= ac;
  if (sum > 0xff) f |= 0x01;
  regs.F = f;
  regs.A = sum & 0xff;
}

function applySub(
  regs: CpuRegisters,
  val: number,
  carryIn: number,
  writeResult: boolean
): void {
  const diff = regs.A - val - carryIn;
  const ac = (regs.A & 0x0f) >= ((val & 0x0f) + carryIn) ? 0x10 : 0;
  let f = setSzpFlags(regs.F, diff) & ~0x11;
  f |= ac;
  if (diff < 0) f |= 0x01;
  regs.F = f;
  if (writeResult) {
    regs.A = diff & 0xff;
  }
}

function applyLogical(regs: CpuRegisters, res: number, setAc: boolean): void {
  let f = setSzpFlags(regs.F, res) & ~0x11;
  if (setAc) f |= 0x10;
  regs.F = f;
  regs.A = res & 0xff;
}

function getReg(regs: CpuRegisters, mem: Uint8Array, code: number): number {
  switch (code) {
    case 0: return regs.B;
    case 1: return regs.C;
    case 2: return regs.D;
    case 3: return regs.E;
    case 4: return regs.H;
    case 5: return regs.L;
    case 6: return mem[((regs.H << 8) | regs.L) & 0xffff];
    case 7: return regs.A;
    default: return 0;
  }
}

function setReg(regs: CpuRegisters, mem: Uint8Array, code: number, val: number): void {
  const v = val & 0xff;
  switch (code) {
    case 0: regs.B = v; break;
    case 1: regs.C = v; break;
    case 2: regs.D = v; break;
    case 3: regs.E = v; break;
    case 4: regs.H = v; break;
    case 5: regs.L = v; break;
    case 6: mem[((regs.H << 8) | regs.L) & 0xffff] = v; break;
    case 7: regs.A = v; break;
  }
}

function getPair(regs: CpuRegisters, rp: number): number {
  switch (rp) {
    case 0: return (regs.B << 8) | regs.C;
    case 1: return (regs.D << 8) | regs.E;
    case 2: return (regs.H << 8) | regs.L;
    case 3: return regs.SP;
    default: return 0;
  }
}

function setPair(regs: CpuRegisters, rp: number, val: number): void {
  const v = val & 0xffff;
  const hi = (v >> 8) & 0xff;
  const lo = v & 0xff;
  switch (rp) {
    case 0: regs.B = hi; regs.C = lo; break;
    case 1: regs.D = hi; regs.E = lo; break;
    case 2: regs.H = hi; regs.L = lo; break;
    case 3: regs.SP = v; break;
  }
}

function checkCondition(f: number, cond: number): boolean {
  const z = (f & 0x40) !== 0;
  const cy = (f & 0x01) !== 0;
  const p = (f & 0x04) !== 0;
  const s = (f & 0x80) !== 0;
  switch (cond) {
    case 0: return !z;
    case 1: return z;
    case 2: return !cy;
    case 3: return cy;
    case 4: return !p;
    case 5: return p;
    case 6: return !s;
    case 7: return s;
    default: return false;
  }
}

export function stepCpu8085(regs: CpuRegisters, mem: Uint8Array): CpuStepResult {
  const next: CpuRegisters = { ...regs };
  if (next.halted) return { regs: next };

  const opAddr = next.PC & 0xffff;
  const fetchByte = (): number => {
    const b = mem[next.PC & 0xffff];
    next.PC = (next.PC + 1) & 0xffff;
    return b;
  };
  const fetchWord = (): number => {
    const lo = fetchByte();
    const hi = fetchByte();
    return ((hi << 8) | lo) & 0xffff;
  };
  const pushWord = (w: number): void => {
    next.SP = (next.SP - 1) & 0xffff;
    mem[next.SP] = (w >> 8) & 0xff;
    next.SP = (next.SP - 1) & 0xffff;
    mem[next.SP] = w & 0xff;
  };
  const popWord = (): number => {
    const lo = mem[next.SP & 0xffff];
    next.SP = (next.SP + 1) & 0xffff;
    const hi = mem[next.SP & 0xffff];
    next.SP = (next.SP + 1) & 0xffff;
    return ((hi << 8) | lo) & 0xffff;
  };

  const op = fetchByte();

  if (op === 0x76) {
    next.halted = true;
    return { regs: next };
  }

  if ((op & 0xc0) === 0x40) {
    setReg(next, mem, (op >> 3) & 0x07, getReg(next, mem, op & 0x07));
    return { regs: next };
  }

  if ((op & 0xc0) === 0x80) {
    const aluOp = (op >> 3) & 0x07;
    const val = getReg(next, mem, op & 0x07);
    const cyIn = next.F & 0x01;
    switch (aluOp) {
      case 0: applyAdd(next, val, 0); break;
      case 1: applyAdd(next, val, cyIn); break;
      case 2: applySub(next, val, 0, true); break;
      case 3: applySub(next, val, cyIn, true); break;
      case 4: applyLogical(next, next.A & val, true); break;
      case 5: applyLogical(next, next.A ^ val, false); break;
      case 6: applyLogical(next, next.A | val, false); break;
      case 7: applySub(next, val, 0, false); break;
    }
    return { regs: next };
  }

  if ((op & 0xc7) === 0x06) {
    setReg(next, mem, (op >> 3) & 0x07, fetchByte());
    return { regs: next };
  }

  if ((op & 0xc7) === 0x04 || (op & 0xc7) === 0x05) {
    const reg = (op >> 3) & 0x07;
    const isInr = (op & 0x01) === 0;
    const oldVal = getReg(next, mem, reg);
    const res = isInr ? (oldVal + 1) & 0xff : (oldVal - 1) & 0xff;
    const cy = next.F & 0x01;
    const ac = isInr
      ? ((oldVal & 0x0f) + 1 > 0x0f ? 0x10 : 0)
      : ((oldVal & 0x0f) === 0 ? 0 : 0x10);
    next.F = (setSzpFlags(next.F, res) & ~0x11) | ac | cy;
    setReg(next, mem, reg, res);
    return { regs: next };
  }

  if ((op & 0xcf) === 0x01) {
    setPair(next, (op >> 4) & 0x03, fetchWord());
    return { regs: next };
  }
  if ((op & 0xcf) === 0x03) {
    const rp = (op >> 4) & 0x03;
    setPair(next, rp, (getPair(next, rp) + 1) & 0xffff);
    return { regs: next };
  }
  if ((op & 0xcf) === 0x0b) {
    const rp = (op >> 4) & 0x03;
    setPair(next, rp, (getPair(next, rp) - 1) & 0xffff);
    return { regs: next };
  }
  if ((op & 0xcf) === 0x09) {
    const rp = (op >> 4) & 0x03;
    const sum = getPair(next, 2) + getPair(next, rp);
    setPair(next, 2, sum & 0xffff);
    if (sum > 0xffff) next.F |= 0x01;
    else next.F &= ~0x01;
    return { regs: next };
  }

  switch (op) {
    case 0x00: return { regs: next };
    case 0x02: mem[getPair(next, 0)] = next.A; return { regs: next };
    case 0x0a: next.A = mem[getPair(next, 0)]; return { regs: next };
    case 0x12: mem[getPair(next, 1)] = next.A; return { regs: next };
    case 0x1a: next.A = mem[getPair(next, 1)]; return { regs: next };
    case 0x22: {
      const addr = fetchWord();
      mem[addr] = next.L;
      mem[(addr + 1) & 0xffff] = next.H;
      return { regs: next };
    }
    case 0x2a: {
      const addr = fetchWord();
      next.L = mem[addr];
      next.H = mem[(addr + 1) & 0xffff];
      return { regs: next };
    }
    case 0x32: mem[fetchWord()] = next.A; return { regs: next };
    case 0x3a: next.A = mem[fetchWord()]; return { regs: next };
    case 0x2f: next.A = (~next.A) & 0xff; return { regs: next };
    case 0x37: next.F |= 0x01; return { regs: next };
    case 0x3f: next.F ^= 0x01; return { regs: next };
    case 0x07: {
      const bit7 = (next.A >> 7) & 1;
      next.A = ((next.A << 1) | bit7) & 0xff;
      next.F = (next.F & ~0x01) | bit7;
      return { regs: next };
    }
    case 0x0f: {
      const bit0 = next.A & 1;
      next.A = ((next.A >> 1) | (bit0 << 7)) & 0xff;
      next.F = (next.F & ~0x01) | bit0;
      return { regs: next };
    }
    case 0x17: {
      const cy = next.F & 0x01;
      const bit7 = (next.A >> 7) & 1;
      next.A = ((next.A << 1) | cy) & 0xff;
      next.F = (next.F & ~0x01) | bit7;
      return { regs: next };
    }
    case 0x1f: {
      const cy = next.F & 0x01;
      const bit0 = next.A & 1;
      next.A = ((next.A >> 1) | (cy << 7)) & 0xff;
      next.F = (next.F & ~0x01) | bit0;
      return { regs: next };
    }
    case 0x27: {
      let adjust = 0;
      let cy = next.F & 0x01;
      const ac = (next.F & 0x10) !== 0;
      const lo = next.A & 0x0f;
      if (lo > 9 || ac) adjust += 0x06;
      const hi = (next.A + adjust) >> 4;
      if (hi > 9 || cy) {
        adjust += 0x60;
        cy = 1;
      }
      const nextAc = lo + (adjust & 0x0f) > 0x0f ? 0x10 : 0;
      const res = (next.A + adjust) & 0xff;
      next.A = res;
      next.F = (setSzpFlags(next.F, res) & ~0x11) | nextAc | cy;
      return { regs: next };
    }
    case 0xc3: next.PC = fetchWord(); return { regs: next };
    case 0xcd: {
      const target = fetchWord();
      pushWord(next.PC);
      next.PC = target;
      return { regs: next };
    }
    case 0xc9: next.PC = popWord(); return { regs: next };
    case 0xeb: {
      const tmpH = next.H; const tmpL = next.L;
      next.H = next.D; next.L = next.E;
      next.D = tmpH; next.E = tmpL;
      return { regs: next };
    }
    case 0xe9: next.PC = (next.H << 8) | next.L; return { regs: next };
    case 0xf9: next.SP = (next.H << 8) | next.L; return { regs: next };
    case 0xe3: {
      const lo = mem[next.SP];
      const hi = mem[(next.SP + 1) & 0xffff];
      mem[next.SP] = next.L;
      mem[(next.SP + 1) & 0xffff] = next.H;
      next.L = lo;
      next.H = hi;
      return { regs: next };
    }
    case 0xc6: applyAdd(next, fetchByte(), 0); return { regs: next };
    case 0xce: applyAdd(next, fetchByte(), next.F & 0x01); return { regs: next };
    case 0xd6: applySub(next, fetchByte(), 0, true); return { regs: next };
    case 0xde: applySub(next, fetchByte(), next.F & 0x01, true); return { regs: next };
    case 0xe6: applyLogical(next, next.A & fetchByte(), true); return { regs: next };
    case 0xee: applyLogical(next, next.A ^ fetchByte(), false); return { regs: next };
    case 0xf6: applyLogical(next, next.A | fetchByte(), false); return { regs: next };
    case 0xfe: applySub(next, fetchByte(), 0, false); return { regs: next };
    default: {
      if ((op & 0xc7) === 0xc2) {
        const addr = fetchWord();
        if (checkCondition(next.F, (op >> 3) & 0x07)) next.PC = addr;
        return { regs: next };
      }
      if ((op & 0xc7) === 0xc4) {
        const addr = fetchWord();
        if (checkCondition(next.F, (op >> 3) & 0x07)) {
          pushWord(next.PC);
          next.PC = addr;
        }
        return { regs: next };
      }
      if ((op & 0xc7) === 0xc0) {
        if (checkCondition(next.F, (op >> 3) & 0x07)) {
          next.PC = popWord();
        }
        return { regs: next };
      }
      if ((op & 0xcf) === 0xc5) {
        const rp = (op >> 4) & 0x03;
        const val = rp === 3 ? ((next.A << 8) | next.F) : getPair(next, rp);
        pushWord(val);
        return { regs: next };
      }
      if ((op & 0xcf) === 0xc1) {
        const rp = (op >> 4) & 0x03;
        const val = popWord();
        if (rp === 3) {
          next.A = (val >> 8) & 0xff;
          next.F = (val & 0xd5) | 0x02;
        } else {
          setPair(next, rp, val);
        }
        return { regs: next };
      }
      if ((op & 0xc7) === 0xc7) {
        pushWord(next.PC);
        next.PC = ((op >> 3) & 0x07) * 8;
        return { regs: next };
      }

      const dis = disassemble8085(mem, opAddr);
      return {
        regs: { ...regs, PC: opAddr, halted: true },
        unsupported: {
          addr: opAddr,
          opcode: op,
          mnemonic: dis.mnemonic,
        },
      };
    }
  }
}

export function formatUnsupportedError(err: UnsupportedInstructionError): string {
  return `${formatHex4(err.addr)}:${err.mnemonic} (${formatHex2(err.opcode)})`;
}

export function runCpu8085(
  startRegs: CpuRegisters,
  mem: Uint8Array,
  maxSteps = 50000
): {
  regs: CpuRegisters;
  steps: number;
  timedOut: boolean;
  unsupported?: UnsupportedInstructionError;
  trace: ExecutionTraceEntry[];
} {
  let regs = { ...startRegs, halted: false };
  let steps = 0;
  const trace: ExecutionTraceEntry[] = [];

  while (!regs.halted && steps < maxSteps) {
    const pcBefore = regs.PC & 0xffff;
    const dis = disassemble8085(mem, pcBefore);
    const stepRes = stepCpu8085(regs, mem);
    regs = stepRes.regs;
    steps++;

    if (trace.length >= 200) trace.shift();
    trace.push({
      step: steps,
      addr: pcBefore,
      mnemonic: dis.mnemonic,
      bytes: dis.bytes,
      afterA: regs.A,
      afterB: regs.B,
      afterHL: ((regs.H << 8) | regs.L) & 0xffff,
      afterPC: regs.PC,
      afterF: regs.F,
      halted: regs.halted,
      error: stepRes.unsupported
        ? formatUnsupportedError(stepRes.unsupported)
        : undefined,
    });

    if (stepRes.unsupported) {
      return {
        regs,
        steps,
        timedOut: false,
        unsupported: stepRes.unsupported,
        trace,
      };
    }
  }
  return { regs, steps, timedOut: !regs.halted, trace };
}
