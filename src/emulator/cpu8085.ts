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

export interface MemoryAccessEvent {
  addr: number;
  value: number;
}

export interface CpuStepResult {
  regs: CpuRegisters;
  opcode: number;
  operandInfo: string;
  prevA: number;
  prevF: number;
  carryGenerated: boolean;
  memReads: MemoryAccessEvent[];
  memWrites: MemoryAccessEvent[];
  unsupported?: UnsupportedInstructionError;
}

export interface ExecutionTraceEntry {
  step: number;
  addr: number;
  opcode: number;
  mnemonic: string;
  bytes: number[];
  operandInfo: string;
  prevA: number;
  afterA: number;
  afterB: number;
  afterHL: number;
  afterPC: number;
  prevF: number;
  afterF: number;
  carryGenerated: boolean;
  memReads: MemoryAccessEvent[];
  memWrites: MemoryAccessEvent[];
  halted: boolean;
  error?: string;
}

const REG_LABELS = ['B', 'C', 'D', 'E', 'H', 'L', 'M', 'A'] as const;
const RP_LABELS = ['BC', 'DE', 'HL', 'SP'] as const;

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
  const prevA = regs.A & 0xff;
  const prevF = regs.F & 0xff;
  const memReads: MemoryAccessEvent[] = [];
  const memWrites: MemoryAccessEvent[] = [];

  const finish = (
    opcode: number,
    operandInfo: string,
    unsupported?: UnsupportedInstructionError
  ): CpuStepResult => ({
    regs: next,
    opcode,
    operandInfo,
    prevA,
    prevF,
    carryGenerated: (next.F & 0x01) !== 0,
    memReads,
    memWrites,
    unsupported,
  });

  if (next.halted) {
    return finish(0x76, 'HALTED');
  }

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
  const readData = (addr: number): number => {
    const a = addr & 0xffff;
    const val = mem[a];
    memReads.push({ addr: a, value: val });
    return val;
  };
  const writeData = (addr: number, val: number): void => {
    const a = addr & 0xffff;
    const v = val & 0xff;
    mem[a] = v;
    memWrites.push({ addr: a, value: v });
  };
  const getReg = (code: number): number => {
    switch (code) {
      case 0: return next.B;
      case 1: return next.C;
      case 2: return next.D;
      case 3: return next.E;
      case 4: return next.H;
      case 5: return next.L;
      case 6: return readData((next.H << 8) | next.L);
      case 7: return next.A;
      default: return 0;
    }
  };
  const setReg = (code: number, val: number): void => {
    const v = val & 0xff;
    switch (code) {
      case 0: next.B = v; break;
      case 1: next.C = v; break;
      case 2: next.D = v; break;
      case 3: next.E = v; break;
      case 4: next.H = v; break;
      case 5: next.L = v; break;
      case 6: writeData((next.H << 8) | next.L, v); break;
      case 7: next.A = v; break;
    }
  };
  const pushWord = (w: number): void => {
    next.SP = (next.SP - 1) & 0xffff;
    writeData(next.SP, (w >> 8) & 0xff);
    next.SP = (next.SP - 1) & 0xffff;
    writeData(next.SP, w & 0xff);
  };
  const popWord = (): number => {
    const lo = readData(next.SP);
    next.SP = (next.SP + 1) & 0xffff;
    const hi = readData(next.SP);
    next.SP = (next.SP + 1) & 0xffff;
    return ((hi << 8) | lo) & 0xffff;
  };

  const op = fetchByte();

  if (op === 0x76) {
    next.halted = true;
    return finish(op, 'CPU HALT');
  }

  if ((op & 0xc0) === 0x40) {
    const dst = (op >> 3) & 0x07;
    const src = op & 0x07;
    const val = getReg(src);
    setReg(dst, val);
    return finish(op, `${REG_LABELS[dst]}=${formatHex2(val)}`);
  }

  if ((op & 0xc0) === 0x80) {
    const aluOp = (op >> 3) & 0x07;
    const src = op & 0x07;
    const val = getReg(src);
    const cyIn = next.F & 0x01;
    const srcText =
      src === 6
        ? `[${formatHex4((next.H << 8) | next.L)}]=${formatHex2(val)}`
        : `${REG_LABELS[src]}=${formatHex2(val)}`;
    switch (aluOp) {
      case 0: applyAdd(next, val, 0); return finish(op, srcText);
      case 1: applyAdd(next, val, cyIn); return finish(op, `${srcText} CY=${cyIn}`);
      case 2: applySub(next, val, 0, true); return finish(op, srcText);
      case 3: applySub(next, val, cyIn, true); return finish(op, `${srcText} CY=${cyIn}`);
      case 4: applyLogical(next, next.A & val, true); return finish(op, srcText);
      case 5: applyLogical(next, next.A ^ val, false); return finish(op, srcText);
      case 6: applyLogical(next, next.A | val, false); return finish(op, srcText);
      case 7: applySub(next, val, 0, false); return finish(op, srcText);
    }
  }

  if ((op & 0xc7) === 0x06) {
    const dst = (op >> 3) & 0x07;
    const imm = fetchByte();
    setReg(dst, imm);
    return finish(op, `${REG_LABELS[dst]}=${formatHex2(imm)}`);
  }

  if ((op & 0xc7) === 0x04 || (op & 0xc7) === 0x05) {
    const reg = (op >> 3) & 0x07;
    const isInr = (op & 0x01) === 0;
    const oldVal = getReg(reg);
    const res = isInr ? (oldVal + 1) & 0xff : (oldVal - 1) & 0xff;
    const cy = next.F & 0x01;
    const ac = isInr
      ? ((oldVal & 0x0f) + 1 > 0x0f ? 0x10 : 0)
      : ((oldVal & 0x0f) === 0 ? 0 : 0x10);
    next.F = (setSzpFlags(next.F, res) & ~0x11) | ac | cy;
    setReg(reg, res);
    return finish(op, `${REG_LABELS[reg]}:${formatHex2(oldVal)}->${formatHex2(res)}`);
  }

  if ((op & 0xcf) === 0x01) {
    const rp = (op >> 4) & 0x03;
    const w = fetchWord();
    setPair(next, rp, w);
    return finish(op, `${RP_LABELS[rp]}=${formatHex4(w)}`);
  }
  if ((op & 0xcf) === 0x03) {
    const rp = (op >> 4) & 0x03;
    const nextW = (getPair(next, rp) + 1) & 0xffff;
    setPair(next, rp, nextW);
    return finish(op, `${RP_LABELS[rp]}=${formatHex4(nextW)}`);
  }
  if ((op & 0xcf) === 0x0b) {
    const rp = (op >> 4) & 0x03;
    const nextW = (getPair(next, rp) - 1) & 0xffff;
    setPair(next, rp, nextW);
    return finish(op, `${RP_LABELS[rp]}=${formatHex4(nextW)}`);
  }
  if ((op & 0xcf) === 0x09) {
    const rp = (op >> 4) & 0x03;
    const hlBefore = getPair(next, 2);
    const rpVal = getPair(next, rp);
    const sum = hlBefore + rpVal;
    setPair(next, 2, sum & 0xffff);
    if (sum > 0xffff) next.F |= 0x01;
    else next.F &= ~0x01;
    return finish(
      op,
      `HL=${formatHex4(hlBefore)}+${RP_LABELS[rp]}=${formatHex4(rpVal)}`
    );
  }

  switch (op) {
    case 0x00: return finish(op, 'NONE');
    case 0x02: {
      const a = getPair(next, 0);
      writeData(a, next.A);
      return finish(op, `[BC=${formatHex4(a)}]=${formatHex2(next.A)}`);
    }
    case 0x0a: {
      const a = getPair(next, 0);
      next.A = readData(a);
      return finish(op, `[BC=${formatHex4(a)}]=${formatHex2(next.A)}`);
    }
    case 0x12: {
      const a = getPair(next, 1);
      writeData(a, next.A);
      return finish(op, `[DE=${formatHex4(a)}]=${formatHex2(next.A)}`);
    }
    case 0x1a: {
      const a = getPair(next, 1);
      next.A = readData(a);
      return finish(op, `[DE=${formatHex4(a)}]=${formatHex2(next.A)}`);
    }
    case 0x22: {
      const addr = fetchWord();
      writeData(addr, next.L);
      writeData(addr + 1, next.H);
      return finish(op, `[${formatHex4(addr)}]=${formatHex2(next.L)}${formatHex2(next.H)}`);
    }
    case 0x2a: {
      const addr = fetchWord();
      next.L = readData(addr);
      next.H = readData(addr + 1);
      return finish(op, `HL=[${formatHex4(addr)}]=${formatHex4((next.H << 8) | next.L)}`);
    }
    case 0x32: {
      const addr = fetchWord();
      writeData(addr, next.A);
      return finish(op, `[${formatHex4(addr)}]=${formatHex2(next.A)}`);
    }
    case 0x3a: {
      const addr = fetchWord();
      next.A = readData(addr);
      return finish(op, `[${formatHex4(addr)}]=${formatHex2(next.A)}`);
    }
    case 0x2f: next.A = (~next.A) & 0xff; return finish(op, `~${formatHex2(prevA)}`);
    case 0x37: next.F |= 0x01; return finish(op, 'CY=1');
    case 0x3f: next.F ^= 0x01; return finish(op, `CY=${next.F & 1}`);
    case 0x07: {
      const bit7 = (next.A >> 7) & 1;
      next.A = ((next.A << 1) | bit7) & 0xff;
      next.F = (next.F & ~0x01) | bit7;
      return finish(op, `A=${formatHex2(prevA)}`);
    }
    case 0x0f: {
      const bit0 = next.A & 1;
      next.A = ((next.A >> 1) | (bit0 << 7)) & 0xff;
      next.F = (next.F & ~0x01) | bit0;
      return finish(op, `A=${formatHex2(prevA)}`);
    }
    case 0x17: {
      const cy = next.F & 0x01;
      const bit7 = (next.A >> 7) & 1;
      next.A = ((next.A << 1) | cy) & 0xff;
      next.F = (next.F & ~0x01) | bit7;
      return finish(op, `A=${formatHex2(prevA)} CY=${cy}`);
    }
    case 0x1f: {
      const cy = next.F & 0x01;
      const bit0 = next.A & 1;
      next.A = ((next.A >> 1) | (cy << 7)) & 0xff;
      next.F = (next.F & ~0x01) | bit0;
      return finish(op, `A=${formatHex2(prevA)} CY=${cy}`);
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
      return finish(op, `BCD +${formatHex2(adjust)}`);
    }
    case 0xc3: {
      const target = fetchWord();
      next.PC = target;
      return finish(op, `TO ${formatHex4(target)}`);
    }
    case 0xcd: {
      const target = fetchWord();
      pushWord(next.PC);
      next.PC = target;
      return finish(op, `CALL ${formatHex4(target)}`);
    }
    case 0xc9: {
      const retAddr = popWord();
      next.PC = retAddr;
      return finish(op, `RET ${formatHex4(retAddr)}`);
    }
    case 0xeb: {
      const tmpH = next.H; const tmpL = next.L;
      next.H = next.D; next.L = next.E;
      next.D = tmpH; next.E = tmpL;
      return finish(op, `HL=${formatHex4((next.H << 8) | next.L)}`);
    }
    case 0xe9: next.PC = (next.H << 8) | next.L; return finish(op, `PC=${formatHex4(next.PC)}`);
    case 0xf9: next.SP = (next.H << 8) | next.L; return finish(op, `SP=${formatHex4(next.SP)}`);
    case 0xe3: {
      const lo = readData(next.SP);
      const hi = readData(next.SP + 1);
      writeData(next.SP, next.L);
      writeData(next.SP + 1, next.H);
      next.L = lo;
      next.H = hi;
      return finish(op, `HL=${formatHex4((next.H << 8) | next.L)}`);
    }
    case 0xc6: {
      const imm = fetchByte();
      applyAdd(next, imm, 0);
      return finish(op, `IMM=${formatHex2(imm)}`);
    }
    case 0xce: {
      const imm = fetchByte();
      const cyIn = next.F & 0x01;
      applyAdd(next, imm, cyIn);
      return finish(op, `IMM=${formatHex2(imm)} CY=${cyIn}`);
    }
    case 0xd6: {
      const imm = fetchByte();
      applySub(next, imm, 0, true);
      return finish(op, `IMM=${formatHex2(imm)}`);
    }
    case 0xde: {
      const imm = fetchByte();
      const cyIn = next.F & 0x01;
      applySub(next, imm, cyIn, true);
      return finish(op, `IMM=${formatHex2(imm)} CY=${cyIn}`);
    }
    case 0xe6: {
      const imm = fetchByte();
      applyLogical(next, next.A & imm, true);
      return finish(op, `IMM=${formatHex2(imm)}`);
    }
    case 0xee: {
      const imm = fetchByte();
      applyLogical(next, next.A ^ imm, false);
      return finish(op, `IMM=${formatHex2(imm)}`);
    }
    case 0xf6: {
      const imm = fetchByte();
      applyLogical(next, next.A | imm, false);
      return finish(op, `IMM=${formatHex2(imm)}`);
    }
    case 0xfe: {
      const imm = fetchByte();
      applySub(next, imm, 0, false);
      return finish(op, `IMM=${formatHex2(imm)}`);
    }
    default: {
      if ((op & 0xc7) === 0xc2) {
        const addr = fetchWord();
        const taken = checkCondition(next.F, (op >> 3) & 0x07);
        if (taken) next.PC = addr;
        return finish(op, `${formatHex4(addr)} (${taken ? 'TAKEN' : 'SKIP'})`);
      }
      if ((op & 0xc7) === 0xc4) {
        const addr = fetchWord();
        const taken = checkCondition(next.F, (op >> 3) & 0x07);
        if (taken) {
          pushWord(next.PC);
          next.PC = addr;
        }
        return finish(op, `${formatHex4(addr)} (${taken ? 'TAKEN' : 'SKIP'})`);
      }
      if ((op & 0xc7) === 0xc0) {
        const taken = checkCondition(next.F, (op >> 3) & 0x07);
        if (taken) next.PC = popWord();
        return finish(op, taken ? `RET ${formatHex4(next.PC)}` : 'SKIP');
      }
      if ((op & 0xcf) === 0xc5) {
        const rp = (op >> 4) & 0x03;
        const val = rp === 3 ? ((next.A << 8) | next.F) : getPair(next, rp);
        pushWord(val);
        return finish(op, `PUSH ${formatHex4(val)}`);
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
        return finish(op, `POP ${formatHex4(val)}`);
      }
      if ((op & 0xc7) === 0xc7) {
        pushWord(next.PC);
        next.PC = ((op >> 3) & 0x07) * 8;
        return finish(op, `RST ${formatHex4(next.PC)}`);
      }

      const dis = disassemble8085(mem, opAddr);
      next.PC = opAddr;
      next.halted = true;
      return finish(op, 'UNSUPPORTED', {
        addr: opAddr,
        opcode: op,
        mnemonic: dis.mnemonic,
      });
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
      opcode: stepRes.opcode,
      mnemonic: dis.mnemonic,
      bytes: dis.bytes,
      operandInfo: stepRes.operandInfo,
      prevA: stepRes.prevA,
      afterA: regs.A,
      afterB: regs.B,
      afterHL: ((regs.H << 8) | regs.L) & 0xffff,
      afterPC: regs.PC,
      prevF: stepRes.prevF,
      afterF: regs.F,
      carryGenerated: stepRes.carryGenerated,
      memReads: stepRes.memReads,
      memWrites: stepRes.memWrites,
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
