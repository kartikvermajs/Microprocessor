import {
  ALU_NAMES,
  COND_NAMES,
  REG_NAMES,
  RP_NAMES,
  RP_PUSH_NAMES,
} from './instructionSet';
import { formatHex2, formatHex4 } from './memory';

export interface DisassembledInstruction {
  addr: number;
  mnemonic: string;
  bytes: number[];
  length: 1 | 2 | 3;
}

/**
 * Decodes 1, 2, or 3 bytes at `addr` in `memory` into a standard Intel 8085
 * assembly mnemonic and byte array.
 */
export function disassemble8085(memory: Uint8Array, addr: number): DisassembledInstruction {
  const pc = addr & 0xffff;
  const op = memory[pc];
  const b1 = memory[(pc + 1) & 0xffff];
  const b2 = memory[(pc + 2) & 0xffff];
  const imm8 = formatHex2(b1);
  const imm16 = formatHex4((b2 << 8) | b1);

  const one = (mnemonic: string): DisassembledInstruction => ({
    addr: pc,
    mnemonic,
    bytes: [op],
    length: 1,
  });
  const two = (mnemonic: string): DisassembledInstruction => ({
    addr: pc,
    mnemonic,
    bytes: [op, b1],
    length: 2,
  });
  const three = (mnemonic: string): DisassembledInstruction => ({
    addr: pc,
    mnemonic,
    bytes: [op, b1, b2],
    length: 3,
  });

  if (op === 0x76) return one('HLT');

  if ((op & 0xc0) === 0x40) {
    const dst = REG_NAMES[(op >> 3) & 0x07];
    const src = REG_NAMES[op & 0x07];
    return one(`MOV ${dst},${src}`);
  }

  if ((op & 0xc0) === 0x80) {
    const alu = ALU_NAMES[(op >> 3) & 0x07];
    const src = REG_NAMES[op & 0x07];
    return one(`${alu} ${src}`);
  }

  if ((op & 0xc7) === 0x06) {
    return two(`MVI ${REG_NAMES[(op >> 3) & 0x07]} ${imm8}`);
  }

  if ((op & 0xc7) === 0x04) return one(`INR ${REG_NAMES[(op >> 3) & 0x07]}`);
  if ((op & 0xc7) === 0x05) return one(`DCR ${REG_NAMES[(op >> 3) & 0x07]}`);

  if ((op & 0xcf) === 0x01) return three(`LXI ${RP_NAMES[(op >> 4) & 0x03]} ${imm16}`);
  if ((op & 0xcf) === 0x03) return one(`INX ${RP_NAMES[(op >> 4) & 0x03]}`);
  if ((op & 0xcf) === 0x0b) return one(`DCX ${RP_NAMES[(op >> 4) & 0x03]}`);
  if ((op & 0xcf) === 0x09) return one(`DAD ${RP_NAMES[(op >> 4) & 0x03]}`);

  if ((op & 0xc7) === 0xc0) return one(`R${COND_NAMES[(op >> 3) & 0x07]}`);
  if ((op & 0xc7) === 0xc2) return three(`J${COND_NAMES[(op >> 3) & 0x07]} ${imm16}`);
  if ((op & 0xc7) === 0xc4) return three(`C${COND_NAMES[(op >> 3) & 0x07]} ${imm16}`);
  if ((op & 0xc7) === 0xc7) return one(`RST ${(op >> 3) & 0x07}`);
  if ((op & 0xcf) === 0xc1) return one(`POP ${RP_PUSH_NAMES[(op >> 4) & 0x03]}`);
  if ((op & 0xcf) === 0xc5) return one(`PUSH ${RP_PUSH_NAMES[(op >> 4) & 0x03]}`);

  switch (op) {
    case 0x00: return one('NOP');
    case 0x02: return one('STAX B');
    case 0x07: return one('RLC');
    case 0x0a: return one('LDAX B');
    case 0x0f: return one('RRC');
    case 0x12: return one('STAX D');
    case 0x17: return one('RAL');
    case 0x1a: return one('LDAX D');
    case 0x1f: return one('RAR');
    case 0x20: return one('RIM');
    case 0x22: return three(`SHLD ${imm16}`);
    case 0x27: return one('DAA');
    case 0x2a: return three(`LHLD ${imm16}`);
    case 0x2f: return one('CMA');
    case 0x30: return one('SIM');
    case 0x32: return three(`STA ${imm16}`);
    case 0x37: return one('STC');
    case 0x3a: return three(`LDA ${imm16}`);
    case 0x3f: return one('CMC');
    case 0xc3: return three(`JMP ${imm16}`);
    case 0xc6: return two(`ADI ${imm8}`);
    case 0xc9: return one('RET');
    case 0xcd: return three(`CALL ${imm16}`);
    case 0xce: return two(`ACI ${imm8}`);
    case 0xd3: return two(`OUT ${imm8}`);
    case 0xd6: return two(`SUI ${imm8}`);
    case 0xdb: return two(`IN ${imm8}`);
    case 0xde: return two(`SBI ${imm8}`);
    case 0xe3: return one('XTHL');
    case 0xe6: return two(`ANI ${imm8}`);
    case 0xe9: return one('PCHL');
    case 0xeb: return one('XCHG');
    case 0xee: return two(`XRI ${imm8}`);
    case 0xf3: return one('DI');
    case 0xf6: return two(`ORI ${imm8}`);
    case 0xf9: return one('SPHL');
    case 0xfb: return one('EI');
    case 0xfe: return two(`CPI ${imm8}`);
    default: return one(`DB ${formatHex2(op)}`);
  }
}
