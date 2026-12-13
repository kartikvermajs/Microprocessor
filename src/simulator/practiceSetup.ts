import { disassemble8085 } from '../emulator/disassembler';
import { formatHex2, formatHex4 } from '../emulator/memory';

export interface PracticeSetupConfig {
  programStartHex: string;
  inputStartHex: string;
  countInput: string;
  secondInputStartHex?: string;
  secondCountInput?: string;
  resultStartHex: string;
  outputCountInput?: string;
  validateBcd?: boolean;
  validateExponentRange?: boolean;
}

export interface AddressSpan {
  start: number;
  end: number;
  length: number;
  wraps: boolean;
}

export interface MemoryOverlapWarning {
  id: string;
  kind:
    | 'INPUT_OUTPUT'
    | 'CODE_INPUT'
    | 'CODE_OUTPUT'
    | 'INPUT_INPUT'
    | 'WRAP'
    | 'INVALID_BCD'
    | 'UNSUPPORTED_EXPONENT';
  message: string;
}

export interface PracticeMemoryAnalysis {
  valid: boolean;
  errors: string[];
  programAddr: number | null;
  inputSpan: AddressSpan | null;
  secondInputSpan: AddressSpan | null;
  outputSpan: AddressSpan | null;
  codeSpan: AddressSpan | null;
  overlaps: MemoryOverlapWarning[];
  invalidBcdEntries: Array<{ addr: number; value: number }>;
}

/**
 * Returns true iff both high and low nibbles are valid decimal digits (0-9).
 */
export function isValidPackedBcd(byte: number): boolean {
  const b = byte & 0xff;
  return ((b >> 4) & 0x0f) <= 9 && (b & 0x0f) <= 9;
}

export const DEFAULT_PRACTICE_CONFIG: PracticeSetupConfig = {
  programStartHex: '2000',
  inputStartHex: '2050',
  countInput: '10',
  resultStartHex: '3000',
};

/**
 * Parses any valid 16-bit hex address (0000H-FFFFH), optionally suffixed with H or prefixed with 0x.
 */
export function parseHex16(raw: string): number | null {
  let clean = raw.trim().toUpperCase();
  if (!clean) return null;
  if (clean.endsWith('H')) clean = clean.slice(0, -1);
  if (clean.startsWith('0X')) clean = clean.slice(2);
  if (!/^[0-9A-F]{1,4}$/.test(clean)) return null;
  const val = parseInt(clean, 16);
  if (Number.isNaN(val) || val < 0 || val > 0xffff) return null;
  return val;
}

/**
 * Parses the number of 8-bit items (decimal by default, or hex if suffixed with H / prefixed with 0x).
 */
export function parseItemCount(raw: string): number | null {
  const clean = raw.trim().toUpperCase();
  if (!clean) return null;
  let count: number;
  if (clean.startsWith('0X')) {
    if (!/^0X[0-9A-F]+$/.test(clean)) return null;
    count = parseInt(clean.slice(2), 16);
  } else if (clean.endsWith('H')) {
    const hex = clean.slice(0, -1);
    if (!/^[0-9A-F]+$/.test(hex)) return null;
    count = parseInt(hex, 16);
  } else {
    if (!/^\d+$/.test(clean)) return null;
    count = parseInt(clean, 10);
  }
  if (!Number.isInteger(count) || count < 1 || count > 65536) return null;
  return count;
}

export function computeAddressSpan(start: number, length: number): AddressSpan {
  const s = start & 0xffff;
  const len = Math.max(1, length);
  const rawEnd = s + len - 1;
  return {
    start: s,
    end: rawEnd & 0xffff,
    length: len,
    wraps: rawEnd > 0xffff,
  };
}

function toLinearSegments(span: AddressSpan): Array<[number, number]> {
  if (span.length >= 65536) return [[0, 0xffff]];
  if (!span.wraps) return [[span.start, span.end]];
  return [
    [span.start, 0xffff],
    [0, span.end],
  ];
}

export function findSpanOverlap(
  a: AddressSpan,
  b: AddressSpan
): { start: number; end: number } | null {
  const segsA = toLinearSegments(a);
  const segsB = toLinearSegments(b);
  for (const [aLo, aHi] of segsA) {
    for (const [bLo, bHi] of segsB) {
      const lo = Math.max(aLo, bLo);
      const hi = Math.min(aHi, bHi);
      if (lo <= hi) {
        return { start: lo, end: hi };
      }
    }
  }
  return null;
}

export function formatSpanRange(span: AddressSpan): string {
  return `${formatHex4(span.start)}H-${formatHex4(span.end)}H`;
}

/**
 * Walks assembled instructions from `programStartAddr` until `HLT` (0x76) or uninitialized 00H bytes
 * to measure the actual program footprint in RAM without any hardcoded address assumptions.
 */
export function measureProgramSpan(
  memory: Uint8Array,
  sourceLines: Record<number, string>,
  programStartAddr: number
): AddressSpan | null {
  const start = programStartAddr & 0xffff;
  let cursor = start;
  let totalBytes = 0;

  while (totalBytes < 512) {
    const hasSource = Object.prototype.hasOwnProperty.call(sourceLines, cursor);
    const opcode = memory[cursor];
    if (opcode === 0x00 && !hasSource) {
      break;
    }
    const dis = disassemble8085(memory, cursor);
    totalBytes += dis.length;
    if (opcode === 0x76) {
      break;
    }
    cursor = (cursor + dis.length) & 0xffff;
    if (cursor === start) break;
  }

  if (totalBytes === 0) return null;
  return computeAddressSpan(start, totalBytes);
}

/**
 * Validates customizable practice memory addresses (0000H-FFFFH) and detects any overlaps
 * between program code, input data, and output result locations. Never blocks valid addresses.
 */
export function analyzePracticeSetup(
  config: PracticeSetupConfig,
  memory: Uint8Array,
  sourceLines: Record<number, string>
): PracticeMemoryAnalysis {
  const errors: string[] = [];
  const programAddr = parseHex16(config.programStartHex);
  const inputStart = parseHex16(config.inputStartHex);
  const count = parseItemCount(config.countInput);
  const hasSecondInput = Boolean(config.secondInputStartHex && config.secondInputStartHex.trim());
  const secondInputStart = hasSecondInput ? parseHex16(config.secondInputStartHex!) : null;
  const secondCount = hasSecondInput
    ? config.secondCountInput !== undefined
      ? parseItemCount(config.secondCountInput)
      : count
    : null;
  const resultStart = parseHex16(config.resultStartHex);
  const outputCount =
    config.outputCountInput !== undefined ? parseItemCount(config.outputCountInput) : 2;

  if (programAddr === null) errors.push('Program address must be 0000H-FFFFH.');
  if (inputStart === null) errors.push('Input start address must be 0000H-FFFFH.');
  if (count === null) errors.push('Number count must be >= 1.');
  if (hasSecondInput && secondInputStart === null) {
    errors.push('Second input address must be 0000H-FFFFH.');
  }
  if (hasSecondInput && secondCount === null) {
    errors.push('Second input byte count must be >= 1.');
  }
  if (resultStart === null) errors.push('Result address must be 0000H-FFFFH.');
  if (outputCount === null) errors.push('Output byte count must be >= 1.');

  const inputSpan =
    inputStart !== null && count !== null ? computeAddressSpan(inputStart, count) : null;
  const secondInputSpan =
    hasSecondInput && secondInputStart !== null && secondCount !== null
      ? computeAddressSpan(secondInputStart, secondCount)
      : null;
  const outputSpan =
    resultStart !== null && outputCount !== null
      ? computeAddressSpan(resultStart, outputCount)
      : null;
  const codeSpan =
    programAddr !== null ? measureProgramSpan(memory, sourceLines, programAddr) : null;

  const overlaps: MemoryOverlapWarning[] = [];

  if (inputSpan && secondInputSpan) {
    const hit = findSpanOverlap(inputSpan, secondInputSpan);
    if (hit) {
      overlaps.push({
        id: 'input-input',
        kind: 'INPUT_INPUT',
        message: `Input 1 (${formatSpanRange(inputSpan)}) overlaps Input 2 (${formatSpanRange(secondInputSpan)}) at ${formatHex4(hit.start)}H-${formatHex4(hit.end)}H.`,
      });
    }
  }

  if (inputSpan && outputSpan) {
    const hit = findSpanOverlap(inputSpan, outputSpan);
    if (hit) {
      overlaps.push({
        id: 'input-output',
        kind: 'INPUT_OUTPUT',
        message: `Input (${formatSpanRange(inputSpan)}) overlaps Output (${formatSpanRange(outputSpan)}) at ${formatHex4(hit.start)}H-${formatHex4(hit.end)}H.`,
      });
    }
  }

  if (secondInputSpan && outputSpan) {
    const hit = findSpanOverlap(secondInputSpan, outputSpan);
    if (hit) {
      overlaps.push({
        id: 'input2-output',
        kind: 'INPUT_OUTPUT',
        message: `Input 2 (${formatSpanRange(secondInputSpan)}) overlaps Output (${formatSpanRange(outputSpan)}) at ${formatHex4(hit.start)}H-${formatHex4(hit.end)}H.`,
      });
    }
  }

  if (codeSpan && inputSpan) {
    const hit = findSpanOverlap(codeSpan, inputSpan);
    if (hit) {
      overlaps.push({
        id: 'code-input',
        kind: 'CODE_INPUT',
        message: `Program code (${formatSpanRange(codeSpan)}) overlaps Input (${formatSpanRange(inputSpan)}) at ${formatHex4(hit.start)}H-${formatHex4(hit.end)}H.`,
      });
    }
  }

  if (codeSpan && secondInputSpan) {
    const hit = findSpanOverlap(codeSpan, secondInputSpan);
    if (hit) {
      overlaps.push({
        id: 'code-input2',
        kind: 'CODE_INPUT',
        message: `Program code (${formatSpanRange(codeSpan)}) overlaps Input 2 (${formatSpanRange(secondInputSpan)}) at ${formatHex4(hit.start)}H-${formatHex4(hit.end)}H.`,
      });
    }
  }

  if (codeSpan && outputSpan) {
    const hit = findSpanOverlap(codeSpan, outputSpan);
    if (hit) {
      overlaps.push({
        id: 'code-output',
        kind: 'CODE_OUTPUT',
        message: `Program code (${formatSpanRange(codeSpan)}) overlaps Output (${formatSpanRange(outputSpan)}) at ${formatHex4(hit.start)}H-${formatHex4(hit.end)}H.`,
      });
    }
  }

  if (inputSpan?.wraps) {
    overlaps.push({
      id: 'wrap-input',
      kind: 'WRAP',
      message: `Input range wraps past FFFFH to ${formatHex4(inputSpan.end)}H.`,
    });
  }
  if (secondInputSpan?.wraps) {
    overlaps.push({
      id: 'wrap-input2',
      kind: 'WRAP',
      message: `Input 2 range wraps past FFFFH to ${formatHex4(secondInputSpan.end)}H.`,
    });
  }
  if (outputSpan?.wraps) {
    overlaps.push({
      id: 'wrap-output',
      kind: 'WRAP',
      message: `Output 16-bit pair wraps past FFFFH to ${formatHex4(outputSpan.end)}H.`,
    });
  }

  const invalidBcdEntries: Array<{ addr: number; value: number }> = [];
  if (config.validateBcd) {
    const seenAddrs = new Set<number>();
    const checkSpanBcd = (span: AddressSpan | null) => {
      if (!span) return;
      const limit = Math.min(span.length, 256);
      for (let i = 0; i < limit; i++) {
        const addr = (span.start + i) & 0xffff;
        if (seenAddrs.has(addr)) continue;
        seenAddrs.add(addr);
        const value = memory[addr];
        if (!isValidPackedBcd(value)) {
          invalidBcdEntries.push({ addr, value });
        }
      }
    };
    checkSpanBcd(inputSpan);
    checkSpanBcd(secondInputSpan);

    for (const entry of invalidBcdEntries) {
      overlaps.push({
        id: `invalid-bcd-${entry.addr}`,
        kind: 'INVALID_BCD',
        message: `Invalid packed BCD at ${formatHex4(entry.addr)}H: ${formatHex2(entry.value)}H (nibble A-F not allowed in BCD).`,
      });
    }
  }

  if (config.validateExponentRange) {
    const expAddr = secondInputSpan
      ? secondInputSpan.start
      : inputSpan && inputSpan.length >= 2
        ? (inputSpan.start + 1) & 0xffff
        : null;
    if (expAddr !== null) {
      const expVal = memory[expAddr];
      if (expVal > 8) {
        overlaps.push({
          id: `unsupported-exp-${expAddr}`,
          kind: 'UNSUPPORTED_EXPONENT',
          message: `Unsupported exponent n=${formatHex2(expVal)}H at ${formatHex4(expAddr)}H (supported 16-bit 2^n range is 00H-08H).`,
        });
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    programAddr,
    inputSpan,
    secondInputSpan,
    outputSpan,
    codeSpan,
    overlaps,
    invalidBcdEntries,
  };
}
