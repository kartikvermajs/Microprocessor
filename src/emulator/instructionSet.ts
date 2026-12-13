/**
 * Shared Intel 8085 opcode tables, register encodings, and mnemonic metadata
 * used uniformly by the assembler, disassembler, and CPU execution engine.
 */

export const REG_NAMES = ['B', 'C', 'D', 'E', 'H', 'L', 'M', 'A'] as const;
export const RP_NAMES = ['B', 'D', 'H', 'SP'] as const;
export const RP_PUSH_NAMES = ['B', 'D', 'H', 'PSW'] as const;
export const COND_NAMES = ['NZ', 'Z', 'NC', 'C', 'PO', 'PE', 'P', 'M'] as const;
export const ALU_NAMES = ['ADD', 'ADC', 'SUB', 'SBB', 'ANA', 'XRA', 'ORA', 'CMP'] as const;

export const REG_CODE: Record<string, number> = {
  B: 0,
  C: 1,
  D: 2,
  E: 3,
  H: 4,
  L: 5,
  M: 6,
  A: 7,
};

export const RP_CODE: Record<string, number> = {
  B: 0,
  BC: 0,
  D: 1,
  DE: 1,
  H: 2,
  HL: 2,
  SP: 3,
};

export const RP_PUSH_CODE: Record<string, number> = {
  B: 0,
  BC: 0,
  D: 1,
  DE: 1,
  H: 2,
  HL: 2,
  PSW: 3,
};

export const SIMPLE_OPCODES: Record<string, number> = {
  NOP: 0x00,
  RLC: 0x07,
  RRC: 0x0f,
  RAL: 0x17,
  RAR: 0x1f,
  DAA: 0x27,
  CMA: 0x2f,
  STC: 0x37,
  CMC: 0x3f,
  HLT: 0x76,
  RNZ: 0xc0,
  RET: 0xc9,
  RZ: 0xc8,
  RNC: 0xd0,
  RC: 0xd8,
  RPO: 0xe0,
  XTHL: 0xe3,
  RPE: 0xe8,
  PCHL: 0xe9,
  XCHG: 0xeb,
  RP: 0xf0,
  RM: 0xf8,
  SPHL: 0xf9,
};

export const ADDR16_OPCODES: Record<string, number> = {
  SHLD: 0x22,
  LHLD: 0x2a,
  STA: 0x32,
  LDA: 0x3a,
  JNZ: 0xc2,
  JMP: 0xc3,
  CNZ: 0xc4,
  JZ: 0xca,
  CZ: 0xcc,
  CALL: 0xcd,
  JNC: 0xd2,
  CNC: 0xd4,
  JC: 0xda,
  CC: 0xdc,
  JPO: 0xe2,
  CPO: 0xe4,
  JPE: 0xea,
  CPE: 0xec,
  JP: 0xf2,
  CP: 0xf4,
  JM: 0xfa,
  CM: 0xfc,
};

export const IMM8_OPCODES: Record<string, number> = {
  ADI: 0xc6,
  ACI: 0xce,
  SUI: 0xd6,
  SBI: 0xde,
  ANI: 0xe6,
  XRI: 0xee,
  ORI: 0xf6,
  CPI: 0xfe,
};

export const ALU_OPCODES: Record<string, number> = {
  ADD: 0x80,
  ADC: 0x88,
  SUB: 0x90,
  SBB: 0x98,
  ANA: 0xa0,
  XRA: 0xa8,
  ORA: 0xb0,
  CMP: 0xb8,
};

/** Valid 8085 hardware/interrupt/I/O mnemonics not implemented in this simulator */
export const UNSUPPORTED_MNEMONICS = new Set(['RIM', 'SIM', 'DI', 'EI', 'IN', 'OUT']);

/** Mnemonics whose operand is a direct 16-bit memory address (for LCD "0-" separator) */
export const DIRECT_ADDR_MNEMONICS = new Set(Object.keys(ADDR16_OPCODES));
