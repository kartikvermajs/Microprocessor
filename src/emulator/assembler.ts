import {
  ADDR16_OPCODES,
  ALU_OPCODES,
  IMM8_OPCODES,
  REG_CODE,
  RP_CODE,
  RP_PUSH_CODE,
  SIMPLE_OPCODES,
  UNSUPPORTED_MNEMONICS,
} from './instructionSet';

function parseHexNumber(token: string, maxBits: 8 | 16): number | null {
  let clean = token.trim().toUpperCase();
  if (!clean) return null;
  if (clean.startsWith('0-')) {
    clean = clean.slice(2);
  }
  if (clean.endsWith('H')) {
    clean = clean.slice(0, -1);
  }
  if (clean.startsWith('0X')) {
    clean = clean.slice(2);
  }
  if (!/^[0-9A-F]+$/.test(clean)) return null;
  const val = parseInt(clean, 16);
  if (Number.isNaN(val)) return null;
  if (maxBits === 8 && (val < 0 || val > 0xff)) return null;
  if (maxBits === 16 && (val < 0 || val > 0xffff)) return null;
  return val;
}

export interface AssembleResult {
  ok: boolean;
  bytes: number[];
  normalized: string;
  correctionHint?: string;
  error?: string;
}

/**
 * Assembles a single 8085 instruction (comma or trainer "0-" syntax) or raw hex bytes.
 */
export function assembleInstruction(input: string): AssembleResult {
  const raw = input.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!raw) {
    return { ok: false, bytes: [], normalized: '', error: 'EMPTY INPUT' };
  }

  if (raw === 'HLD') {
    return {
      ok: true,
      bytes: [0x76],
      normalized: 'HLT',
      correctionHint: 'HLD->HLT',
    };
  }

  const rawTokens = raw.split(/[\s,]+/).filter(Boolean);
  if (
    rawTokens.length >= 1 &&
    rawTokens.length <= 3 &&
    rawTokens.every((t) => /^[0-9A-F]{2}$/.test(t)) &&
    !(rawTokens[0] in ADDR16_OPCODES) &&
    !(rawTokens[0] in IMM8_OPCODES) &&
    !UNSUPPORTED_MNEMONICS.has(rawTokens[0])
  ) {
    const bytes = rawTokens.map((t) => parseInt(t, 16));
    return { ok: true, bytes, normalized: rawTokens.join(' ') };
  }

  const firstSpace = raw.indexOf(' ');
  const mnemonic = firstSpace === -1 ? raw : raw.slice(0, firstSpace);
  const operandStr = firstSpace === -1 ? '' : raw.slice(firstSpace + 1).trim();
  const ops = operandStr
    ? operandStr.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean)
    : [];

  if (UNSUPPORTED_MNEMONICS.has(mnemonic)) {
    return { ok: false, bytes: [], normalized: raw, error: `UNSUPP ${mnemonic}` };
  }

  if (mnemonic in SIMPLE_OPCODES) {
    if (ops.length !== 0) {
      return { ok: false, bytes: [], normalized: raw, error: 'NO OPERAND EXP' };
    }
    return { ok: true, bytes: [SIMPLE_OPCODES[mnemonic]], normalized: mnemonic };
  }

  if (mnemonic === 'MOV') {
    if (ops.length !== 2 || !(ops[0] in REG_CODE) || !(ops[1] in REG_CODE)) {
      return { ok: false, bytes: [], normalized: raw, error: 'BAD MOV OPERAND' };
    }
    if (ops[0] === 'M' && ops[1] === 'M') {
      return { ok: false, bytes: [], normalized: raw, error: 'INVALID MOV M,M' };
    }
    const opcode = 0x40 | (REG_CODE[ops[0]] << 3) | REG_CODE[ops[1]];
    return { ok: true, bytes: [opcode], normalized: `MOV ${ops[0]},${ops[1]}` };
  }

  if (mnemonic === 'MVI') {
    if (ops.length !== 2 || !(ops[0] in REG_CODE)) {
      return { ok: false, bytes: [], normalized: raw, error: 'BAD MVI REG' };
    }
    const imm = parseHexNumber(ops[1], 8);
    if (imm === null) {
      return { ok: false, bytes: [], normalized: raw, error: 'BAD 8-BIT DATA' };
    }
    const opcode = 0x06 | (REG_CODE[ops[0]] << 3);
    return {
      ok: true,
      bytes: [opcode, imm],
      normalized: `MVI ${ops[0]} ${imm.toString(16).toUpperCase().padStart(2, '0')}`,
    };
  }

  if (mnemonic === 'LXI') {
    if (ops.length !== 2 || !(ops[0] in RP_CODE)) {
      return { ok: false, bytes: [], normalized: raw, error: 'BAD LXI PAIR' };
    }
    const addr = parseHexNumber(ops[1], 16);
    if (addr === null) {
      return { ok: false, bytes: [], normalized: raw, error: 'BAD 16-BIT ADDR' };
    }
    const opcode = 0x01 | (RP_CODE[ops[0]] << 4);
    return {
      ok: true,
      bytes: [opcode, addr & 0xff, (addr >> 8) & 0xff],
      normalized: `LXI ${ops[0]} ${addr.toString(16).toUpperCase().padStart(4, '0')}`,
    };
  }

  if (mnemonic === 'INR' || mnemonic === 'DCR') {
    if (ops.length !== 1 || !(ops[0] in REG_CODE)) {
      return { ok: false, bytes: [], normalized: raw, error: 'BAD REGISTER' };
    }
    const base = mnemonic === 'INR' ? 0x04 : 0x05;
    return {
      ok: true,
      bytes: [base | (REG_CODE[ops[0]] << 3)],
      normalized: `${mnemonic} ${ops[0]}`,
    };
  }

  if (mnemonic === 'INX' || mnemonic === 'DCX' || mnemonic === 'DAD') {
    if (ops.length !== 1 || !(ops[0] in RP_CODE)) {
      return { ok: false, bytes: [], normalized: raw, error: 'BAD REG PAIR' };
    }
    const base = mnemonic === 'INX' ? 0x03 : mnemonic === 'DCX' ? 0x0b : 0x09;
    return {
      ok: true,
      bytes: [base | (RP_CODE[ops[0]] << 4)],
      normalized: `${mnemonic} ${ops[0]}`,
    };
  }

  if (mnemonic === 'LDAX' || mnemonic === 'STAX') {
    if (ops.length !== 1 || !['B', 'BC', 'D', 'DE'].includes(ops[0])) {
      return { ok: false, bytes: [], normalized: raw, error: 'USE B OR D PAIR' };
    }
    const rp = ops[0].startsWith('B') ? 0 : 1;
    const base = mnemonic === 'STAX' ? 0x02 : 0x0a;
    return {
      ok: true,
      bytes: [base | (rp << 4)],
      normalized: `${mnemonic} ${ops[0]}`,
    };
  }

  if (mnemonic === 'PUSH' || mnemonic === 'POP') {
    if (ops.length !== 1 || !(ops[0] in RP_PUSH_CODE)) {
      return { ok: false, bytes: [], normalized: raw, error: 'BAD STACK PAIR' };
    }
    const base = mnemonic === 'POP' ? 0xc1 : 0xc5;
    return {
      ok: true,
      bytes: [base | (RP_PUSH_CODE[ops[0]] << 4)],
      normalized: `${mnemonic} ${ops[0]}`,
    };
  }

  if (mnemonic in ALU_OPCODES) {
    if (ops.length !== 1 || !(ops[0] in REG_CODE)) {
      return { ok: false, bytes: [], normalized: raw, error: 'BAD ALU OPERAND' };
    }
    return {
      ok: true,
      bytes: [ALU_OPCODES[mnemonic] | REG_CODE[ops[0]]],
      normalized: `${mnemonic} ${ops[0]}`,
    };
  }

  if (mnemonic === 'RST') {
    if (ops.length !== 1 || !/^[0-7]$/.test(ops[0])) {
      return { ok: false, bytes: [], normalized: raw, error: 'RST 0-7 ONLY' };
    }
    const n = parseInt(ops[0], 10);
    return { ok: true, bytes: [0xc7 | (n << 3)], normalized: `RST ${n}` };
  }

  if (mnemonic in ADDR16_OPCODES) {
    if (ops.length !== 1) {
      return { ok: false, bytes: [], normalized: raw, error: 'ADDR REQUIRED' };
    }
    const addr = parseHexNumber(ops[0], 16);
    if (addr === null) {
      return { ok: false, bytes: [], normalized: raw, error: 'BAD 16-BIT ADDR' };
    }
    return {
      ok: true,
      bytes: [ADDR16_OPCODES[mnemonic], addr & 0xff, (addr >> 8) & 0xff],
      normalized: `${mnemonic} ${addr.toString(16).toUpperCase().padStart(4, '0')}`,
    };
  }

  if (mnemonic in IMM8_OPCODES) {
    if (ops.length !== 1) {
      return { ok: false, bytes: [], normalized: raw, error: 'DATA REQUIRED' };
    }
    const imm = parseHexNumber(ops[0], 8);
    if (imm === null) {
      return { ok: false, bytes: [], normalized: raw, error: 'BAD 8-BIT DATA' };
    }
    return {
      ok: true,
      bytes: [IMM8_OPCODES[mnemonic], imm],
      normalized: `${mnemonic} ${imm.toString(16).toUpperCase().padStart(2, '0')}`,
    };
  }

  return { ok: false, bytes: [], normalized: raw, error: `UNSUPP ${mnemonic}` };
}
