import {
  CpuRegisters,
  ExecutionTraceEntry,
  formatUnsupportedError,
  UnsupportedInstructionError,
} from '../emulator/cpu8085';
import { disassemble8085 } from '../emulator/disassembler';
import { formatHex2, formatHex4 } from '../emulator/memory';
import { getFlagsDecoded } from '../emulator/registers';

export type TrainerMode =
  | 'OFF'
  | 'BOOT'
  | 'MODE_MENU'
  | 'CMD'
  | 'ASM_ADDR'
  | 'ASM_ENTRY'
  | 'DISASM_ADDR'
  | 'DISASM_VIEW'
  | 'MEM_ADDR'
  | 'MEM_ENTRY'
  | 'REG_VIEW'
  | 'GO_ADDR'
  | 'GO_RESULT'
  | 'CLR_CONFIRM';

export interface LcdViewModel {
  line1: string;
  line2: string;
  cursorPos: { row: 0 | 1; col: number } | null;
  scrollOffset1?: number;
  scrollOffset2?: number;
}

export interface TrainerState {
  isPowerOn: boolean;
  mode: TrainerMode;
  memory: Uint8Array;
  sourceLines: Record<number, string>;
  registers: CpuRegisters;
  currentAddr: number;
  lastProgramAddr: number;
  lastMemAddr: number;
  inputBuffer: string;
  addrPristine: boolean;
  menuPage: number;
  regPage: number;
  disasmHistory: number[];
  cmdHelpScroll: boolean;
  scrollOffset1: number;
  scrollOffset2: number;
  asmStatus: string | null;
  memHistoryLine: string | null;
  flashMessage: { line1: string; line2: string } | null;
  lastExecTimedOut: boolean;
  lastExecError: UnsupportedInstructionError | null;
  executionHistory: ExecutionTraceEntry[];
  stepStatus: string | null;
}

export function createInitialTrainerState(loaded: {
  memory: Uint8Array;
  sourceLines: Record<number, string>;
  lastProgramAddr: number;
  lastMemAddr: number;
}): TrainerState {
  return {
    isPowerOn: true,
    mode: 'BOOT',
    memory: loaded.memory,
    sourceLines: loaded.sourceLines,
    registers: {
      A: 0,
      B: 0,
      C: 0,
      D: 0,
      E: 0,
      H: 0,
      L: 0,
      SP: 0xffff,
      PC: 0x0000,
      F: 0x02,
      halted: false,
    },
    currentAddr: 0x0000,
    lastProgramAddr: loaded.lastProgramAddr,
    lastMemAddr: loaded.lastMemAddr,
    inputBuffer: '',
    addrPristine: true,
    menuPage: 0,
    regPage: 0,
    disasmHistory: [],
    cmdHelpScroll: false,
    scrollOffset1: 0,
    scrollOffset2: 0,
    asmStatus: null,
    memHistoryLine: null,
    flashMessage: null,
    lastExecTimedOut: false,
    lastExecError: null,
    executionHistory: [],
    stepStatus: null,
  };
}

/**
 * Pure selector deriving the 16x2 LCD display strings, cursor position, and scroll state
 * from the real simulator state.
 */
export function getLcdView(state: TrainerState): LcdViewModel {
  if (!state.isPowerOn || state.mode === 'OFF') {
    return { line1: '', line2: '', cursorPos: null };
  }

  if (state.flashMessage) {
    return {
      line1: state.flashMessage.line1,
      line2: state.flashMessage.line2,
      cursorPos: null,
    };
  }

  switch (state.mode) {
    case 'BOOT':
      return {
        line1: '8085 LCD Trainer KIT',
        line2: 'M850X ',
        cursorPos: { row: 1, col: 6 },
      };

    case 'MODE_MENU':
      if (state.menuPage % 2 === 0) {
        return {
          line1: 'A:ASSEMBLE MODE',
          line2: 'C:DISASSEMBLE MODE',
          cursorPos: null,
        };
      }
      return {
        line1: 'M:MEMORY  G:GO',
        line2: 'R:REG     X:CLR',
        cursorPos: null,
      };

    case 'CMD':
      return {
        line1: state.cmdHelpScroll
          ? 'A:ASM C:DISASM M:MEM G:GO R:REG X:CLR'
          : 'CMD: A C M G R X',
        line2: `>${state.inputBuffer}`,
        cursorPos: { row: 1, col: 1 + state.inputBuffer.length },
      };

    case 'ASM_ADDR':
      return {
        line1: `RAM ADR: ${state.inputBuffer}`,
        line2: '',
        cursorPos: { row: 0, col: 9 + state.inputBuffer.length },
      };

    case 'ASM_ENTRY': {
      const addrHex = formatHex4(state.currentAddr);
      const line1 = `${addrHex} ${state.inputBuffer}`;
      const line2 = state.asmStatus ?? '';
      return {
        line1,
        line2,
        cursorPos: { row: 0, col: 5 + state.inputBuffer.length },
        scrollOffset1: state.scrollOffset1 > 0 ? state.scrollOffset1 : undefined,
      };
    }

    case 'DISASM_ADDR':
      return {
        line1: 'DISASM ADDR:',
        line2: state.inputBuffer,
        cursorPos: { row: 1, col: state.inputBuffer.length },
      };

    case 'DISASM_VIEW': {
      const dis = disassemble8085(state.memory, state.currentAddr);
      const addrHex = formatHex4(dis.addr);
      const opBytes = dis.bytes.map(formatHex2).join(' ');
      return {
        line1: `${addrHex}:${dis.mnemonic}`,
        line2: `OP:${opBytes}`,
        cursorPos: null,
      };
    }

    case 'MEM_ADDR':
      return {
        line1: 'MEMORY MODE',
        line2: `M${state.inputBuffer}`,
        cursorPos: { row: 1, col: 1 + state.inputBuffer.length },
      };

    case 'MEM_ENTRY': {
      const addrHex = formatHex4(state.currentAddr);
      const val = state.memory[state.currentAddr];
      const byteHex = formatHex2(val);
      const activeLine = `${addrHex}:${byteHex}-${state.inputBuffer}`;
      if (state.memHistoryLine) {
        return {
          line1: state.memHistoryLine,
          line2: activeLine,
          cursorPos: { row: 1, col: 8 + state.inputBuffer.length },
        };
      }
      return {
        line1: activeLine,
        line2: '',
        cursorPos: { row: 0, col: 8 + state.inputBuffer.length },
      };
    }

    case 'REG_VIEW': {
      const r = state.registers;
      const page = state.regPage % 3;
      if (page === 0) {
        return {
          line1: `A:${formatHex2(r.A)} BC:${formatHex2(r.B)}${formatHex2(r.C)}`,
          line2: `DE:${formatHex2(r.D)}${formatHex2(r.E)} HL:${formatHex2(r.H)}${formatHex2(r.L)}`,
          cursorPos: null,
        };
      }
      if (page === 1) {
        return {
          line1: `PC:${formatHex4(r.PC)} SP:${formatHex4(r.SP)}`,
          line2: `F:${formatHex2(r.F)} [ENT:NEXT]`,
          cursorPos: null,
        };
      }
      const fl = getFlagsDecoded(r.F);
      return {
        line1: 'FLAGS: S Z A P C',
        line2: `BITS:  ${fl.S} ${fl.Z} ${fl.AC} ${fl.P} ${fl.CY}`,
        cursorPos: null,
      };
    }

    case 'GO_ADDR': {
      const previewAddr =
        state.inputBuffer.length > 0 && /^[0-9A-Fa-f]+$/.test(state.inputBuffer)
          ? parseInt(state.inputBuffer, 16) & 0xffff
          : state.registers.PC & 0xffff;
      const byteVal = state.memory[previewAddr];
      return {
        line1: `G${formatHex4(previewAddr)} : ${formatHex2(byteVal)}`,
        line2: state.inputBuffer,
        cursorPos: { row: 1, col: state.inputBuffer.length },
      };
    }

    case 'GO_RESULT': {
      const r = state.registers;
      if (state.lastExecError) {
        return {
          line1: 'UNSUPPORTED INST',
          line2: formatUnsupportedError(state.lastExecError),
          cursorPos: null,
        };
      }
      if (state.lastExecTimedOut) {
        return {
          line1: `LIMIT @ PC:${formatHex4(r.PC)}`,
          line2: 'NO HLT  ESC:MENU',
          cursorPos: null,
        };
      }
      if (state.stepStatus && !r.halted) {
        return {
          line1: state.stepStatus,
          line2: `PC:${formatHex4(r.PC)}  A:${formatHex2(r.A)}`,
          cursorPos: null,
        };
      }
      return {
        line1: 'PROGRAM HALTED',
        line2: `PC:${formatHex4(r.PC)}  A:${formatHex2(r.A)}`,
        cursorPos: null,
      };
    }

    case 'CLR_CONFIRM':
      return {
        line1: 'CLEAR ALL RAM?',
        line2: 'Y:CLEAR  N:KEEP',
        cursorPos: null,
      };
  }
}
