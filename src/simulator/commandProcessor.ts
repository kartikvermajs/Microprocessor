import { assembleInstruction } from '../emulator/assembler';
import {
  CpuRegisters,
  createInitialRegisters,
  ExecutionTraceEntry,
  formatUnsupportedError,
  runCpu8085,
  stepCpu8085,
} from '../emulator/cpu8085';
import { disassemble8085 } from '../emulator/disassembler';
import { DIRECT_ADDR_MNEMONICS } from '../emulator/instructionSet';
import {
  clearSessionStorage,
  createBlankMemory,
  formatHex2,
  formatHex4,
  saveSessionMemory,
} from '../emulator/memory';
import { TrainerMode, TrainerState } from './trainerState';

function shouldInsertAddrPrefix(trimmedUpper: string): boolean {
  if (!trimmedUpper.includes(' ') && DIRECT_ADDR_MNEMONICS.has(trimmedUpper)) {
    return true;
  }
  return /^LXI\s+(B|BC|D|DE|H|HL|SP),?$/.test(trimmedUpper);
}

function parseHexAddr(buf: string, fallback: number): number | null {
  const clean = buf.trim().toUpperCase();
  if (!clean) return fallback & 0xffff;
  if (!/^[0-9A-F]{1,4}$/.test(clean)) return null;
  return parseInt(clean, 16) & 0xffff;
}

export function togglePower(state: TrainerState): TrainerState {
  if (state.isPowerOn) {
    return {
      ...state,
      isPowerOn: false,
      mode: 'OFF',
      inputBuffer: '',
      asmStatus: null,
      memHistoryLine: null,
      stepStatus: null,
      flashMessage: null,
    };
  }
  return {
    ...state,
    isPowerOn: true,
    mode: 'BOOT',
    registers: createInitialRegisters(0x0000),
    inputBuffer: '',
    addrPristine: true,
    menuPage: 0,
    disasmHistory: [],
    cmdHelpScroll: false,
    scrollOffset1: 0,
    scrollOffset2: 0,
    asmStatus: null,
    memHistoryLine: null,
    lastExecError: null,
    lastExecTimedOut: false,
    stepStatus: null,
    flashMessage: null,
  };
}

export function pressResetButton(state: TrainerState): TrainerState {
  if (!state.isPowerOn) return state;
  return {
    ...state,
    mode: 'BOOT',
    registers: createInitialRegisters(0x0000),
    inputBuffer: '',
    addrPristine: true,
    menuPage: 0,
    disasmHistory: [],
    cmdHelpScroll: false,
    scrollOffset1: 0,
    scrollOffset2: 0,
    asmStatus: null,
    memHistoryLine: null,
    lastExecError: null,
    lastExecTimedOut: false,
    stepStatus: null,
    flashMessage: {
      line1: '** 8085 RESET **',
      line2: 'MEM RETAINED',
    },
  };
}

export function pressAccessButton(state: TrainerState): TrainerState {
  if (!state.isPowerOn) return state;
  if (state.mode === 'BOOT') {
    return enterMode(state, 'MODE_MENU');
  }
  const cycleOrder: TrainerMode[] = [
    'MODE_MENU',
    'ASM_ADDR',
    'DISASM_ADDR',
    'MEM_ADDR',
    'REG_VIEW',
    'GO_ADDR',
  ];
  const currentRoot: TrainerMode =
    state.mode === 'ASM_ENTRY'
      ? 'ASM_ADDR'
      : state.mode === 'DISASM_VIEW'
        ? 'DISASM_ADDR'
        : state.mode === 'MEM_ENTRY'
          ? 'MEM_ADDR'
          : state.mode === 'GO_RESULT'
            ? 'GO_ADDR'
            : state.mode === 'CMD'
              ? 'MODE_MENU'
              : state.mode;
  const idx = cycleOrder.indexOf(currentRoot);
  const nextMode = cycleOrder[(idx + 1) % cycleOrder.length];
  return enterMode(state, nextMode);
}

export function enterMode(state: TrainerState, target: TrainerMode): TrainerState {
  if (!state.isPowerOn) return state;
  const clearTransient = { asmStatus: null, memHistoryLine: null, flashMessage: null };
  switch (target) {
    case 'BOOT':
      return { ...state, mode: 'BOOT', inputBuffer: '', ...clearTransient };
    case 'MODE_MENU':
      return {
        ...state,
        mode: 'MODE_MENU',
        menuPage: 0,
        inputBuffer: '',
        scrollOffset1: 0,
        scrollOffset2: 0,
        ...clearTransient,
      };
    case 'CMD':
      return {
        ...state,
        mode: 'CMD',
        inputBuffer: '',
        cmdHelpScroll: false,
        scrollOffset1: 0,
        scrollOffset2: 0,
        ...clearTransient,
      };
    case 'ASM_ADDR':
      return {
        ...state,
        mode: 'ASM_ADDR',
        inputBuffer: '',
        addrPristine: false,
        scrollOffset1: 0,
        scrollOffset2: 0,
        ...clearTransient,
      };
    case 'DISASM_ADDR':
      return {
        ...state,
        mode: 'DISASM_ADDR',
        inputBuffer: '',
        addrPristine: false,
        disasmHistory: [],
        scrollOffset1: 0,
        scrollOffset2: 0,
        ...clearTransient,
      };
    case 'MEM_ADDR':
      return {
        ...state,
        mode: 'MEM_ADDR',
        inputBuffer: '',
        addrPristine: false,
        scrollOffset1: 0,
        scrollOffset2: 0,
        ...clearTransient,
      };
    case 'GO_ADDR':
      return {
        ...state,
        mode: 'GO_ADDR',
        inputBuffer: '',
        addrPristine: false,
        scrollOffset1: 0,
        scrollOffset2: 0,
        ...clearTransient,
      };
    case 'REG_VIEW':
      return {
        ...state,
        mode: 'REG_VIEW',
        regPage: 0,
        inputBuffer: '',
        ...clearTransient,
      };
    case 'CLR_CONFIRM':
      return {
        ...state,
        mode: 'CLR_CONFIRM',
        inputBuffer: '',
        ...clearTransient,
      };
    default:
      return state;
  }
}

export function clearFlashMessage(state: TrainerState): TrainerState {
  if (!state.flashMessage) return state;
  return { ...state, flashMessage: null };
}

function executeProgram(
  state: TrainerState,
  startAddr: number,
  continueFromRegs?: CpuRegisters
): TrainerState {
  const startRegs = continueFromRegs ?? createInitialRegisters(startAddr);
  const nextMem = new Uint8Array(state.memory);
  const result = runCpu8085(startRegs, nextMem, 50000);
  saveSessionMemory(nextMem, state.sourceLines, startAddr, state.lastMemAddr);
  const baseHistory = continueFromRegs ? state.executionHistory : [];
  const offset = baseHistory.length;
  const appended = result.trace.map((e, i) => ({ ...e, step: offset + i + 1 }));
  return {
    ...state,
    mode: 'GO_RESULT',
    memory: nextMem,
    registers: result.regs,
    lastProgramAddr: startAddr,
    lastExecTimedOut: result.timedOut,
    lastExecError: result.unsupported ?? null,
    executionHistory: [...baseHistory, ...appended].slice(-200),
    stepStatus: null,
    inputBuffer: '',
    asmStatus: null,
    memHistoryLine: null,
    flashMessage: {
      line1: 'EXECUTING...',
      line2: `PC:${formatHex4(startRegs.PC)}`,
    },
  };
}

export function stepTrainerInstruction(state: TrainerState): TrainerState {
  if (!state.isPowerOn) return state;
  const startingFresh = state.registers.halted || state.mode !== 'GO_RESULT';
  const baseRegs = startingFresh
    ? createInitialRegisters(state.lastProgramAddr)
    : state.registers;
  const baseHistory = startingFresh ? [] : state.executionHistory;

  const pcBefore = baseRegs.PC & 0xffff;
  const nextMem = new Uint8Array(state.memory);
  const dis = disassemble8085(nextMem, pcBefore);
  const stepRes = stepCpu8085(baseRegs, nextMem);
  saveSessionMemory(nextMem, state.sourceLines, state.lastProgramAddr, state.lastMemAddr);

  const entry: ExecutionTraceEntry = {
    step: baseHistory.length + 1,
    addr: pcBefore,
    opcode: stepRes.opcode,
    mnemonic: dis.mnemonic,
    bytes: dis.bytes,
    operandInfo: stepRes.operandInfo,
    prevA: stepRes.prevA,
    afterA: stepRes.regs.A,
    afterB: stepRes.regs.B,
    afterHL: ((stepRes.regs.H << 8) | stepRes.regs.L) & 0xffff,
    afterPC: stepRes.regs.PC,
    prevF: stepRes.prevF,
    afterF: stepRes.regs.F,
    carryGenerated: stepRes.carryGenerated,
    memReads: stepRes.memReads,
    memWrites: stepRes.memWrites,
    halted: stepRes.regs.halted,
    error: stepRes.unsupported
      ? formatUnsupportedError(stepRes.unsupported)
      : undefined,
  };

  return {
    ...state,
    mode: 'GO_RESULT',
    memory: nextMem,
    registers: stepRes.regs,
    lastExecTimedOut: false,
    lastExecError: stepRes.unsupported ?? null,
    executionHistory: [...baseHistory, entry].slice(-200),
    stepStatus: stepRes.regs.halted ? null : `STEP:${dis.mnemonic}`,
    flashMessage: null,
  };
}

export function runTrainerProgram(state: TrainerState): TrainerState {
  if (!state.isPowerOn) return state;
  if (!state.registers.halted && state.mode === 'GO_RESULT' && state.stepStatus) {
    return executeProgram(state, state.lastProgramAddr, state.registers);
  }
  return executeProgram(state, state.lastProgramAddr);
}

export function resetProgramCounter(state: TrainerState, addr?: number): TrainerState {
  if (!state.isPowerOn) return state;
  const target = (addr ?? state.lastProgramAddr) & 0xffff;
  return {
    ...state,
    registers: createInitialRegisters(target),
    lastExecTimedOut: false,
    lastExecError: null,
    executionHistory: [],
    stepStatus: null,
    flashMessage: null,
  };
}

export function inspectMemoryAddress(state: TrainerState, addr: number): TrainerState {
  if (!state.isPowerOn) return state;
  const target = addr & 0xffff;
  return {
    ...state,
    mode: 'MEM_ENTRY',
    currentAddr: target,
    lastMemAddr: target,
    inputBuffer: '',
    addrPristine: false,
    asmStatus: null,
    memHistoryLine: null,
    flashMessage: null,
  };
}

export function startAssemblyAtAddress(state: TrainerState, addr: number): TrainerState {
  if (!state.isPowerOn) return state;
  const target = addr & 0xffff;
  return {
    ...state,
    mode: 'ASM_ENTRY',
    currentAddr: target,
    lastProgramAddr: target,
    inputBuffer: '',
    addrPristine: false,
    scrollOffset1: 0,
    asmStatus: null,
    memHistoryLine: null,
    flashMessage: null,
  };
}

export function clearAllProgramAndMemory(state: TrainerState): TrainerState {
  clearSessionStorage();
  return {
    ...state,
    mode: state.isPowerOn ? 'MODE_MENU' : 'OFF',
    memory: createBlankMemory(),
    sourceLines: {},
    registers: createInitialRegisters(0x0000),
    currentAddr: 0x0000,
    lastProgramAddr: 0x2000,
    lastMemAddr: 0x2500,
    menuPage: 0,
    disasmHistory: [],
    inputBuffer: '',
    asmStatus: null,
    memHistoryLine: null,
    lastExecTimedOut: false,
    lastExecError: null,
    executionHistory: [],
    stepStatus: null,
    flashMessage: state.isPowerOn
      ? { line1: 'RAM CLEARED!', line2: 'ALL BYTES = 00' }
      : null,
  };
}

/**
 * Pure command processor handling keyboard & button actions for all trainer modes.
 */
export function handleTrainerKey(state: TrainerState, key: string): TrainerState {
  if (!state.isPowerOn || state.mode === 'OFF') return state;

  const activeState = state.flashMessage ? { ...state, flashMessage: null } : state;

  if (activeState.mode === 'BOOT') {
    const upper = key.toUpperCase();
    if (key === '1' || key === 'Escape') {
      return enterMode(activeState, 'MODE_MENU');
    }
    if (upper === 'M') return enterMode(activeState, 'MEM_ADDR');
    if (upper === 'G') return enterMode(activeState, 'GO_ADDR');
    if (upper === 'R') return enterMode(activeState, 'REG_VIEW');
    return activeState;
  }

  if (key === 'Escape') {
    return enterMode(activeState, 'MODE_MENU');
  }

  if (activeState.mode === 'MODE_MENU') {
    const upper = key.toUpperCase();
    if (upper === 'A') return enterMode(activeState, 'ASM_ADDR');
    if (upper === 'C') return enterMode(activeState, 'DISASM_ADDR');
    if (upper === 'M') return enterMode(activeState, 'MEM_ADDR');
    if (upper === 'G') return enterMode(activeState, 'GO_ADDR');
    if (upper === 'R') return enterMode(activeState, 'REG_VIEW');
    if (upper === 'X') return enterMode(activeState, 'CLR_CONFIRM');
    if (key === 'ArrowDown' || key === 'ArrowUp' || key === ' ') {
      return { ...activeState, menuPage: (activeState.menuPage + 1) % 2 };
    }
    if (key === 'Enter') {
      return enterMode(activeState, 'ASM_ADDR');
    }
    return activeState;
  }

  if (activeState.mode === 'CMD') {
    const upper = key.toUpperCase();
    if (activeState.inputBuffer.length === 0) {
      if (upper === '1') return enterMode(activeState, 'MODE_MENU');
      if (upper === 'A') return enterMode(activeState, 'ASM_ADDR');
      if (upper === 'C') return enterMode(activeState, 'DISASM_ADDR');
      if (upper === 'M') return enterMode(activeState, 'MEM_ADDR');
      if (upper === 'G') return enterMode(activeState, 'GO_ADDR');
      if (upper === 'R') return enterMode(activeState, 'REG_VIEW');
      if (upper === 'X') return enterMode(activeState, 'CLR_CONFIRM');
      if (upper === '?' || upper === 'H') {
        return { ...activeState, cmdHelpScroll: !activeState.cmdHelpScroll };
      }
    }
    if (key === 'Backspace') {
      return { ...activeState, inputBuffer: activeState.inputBuffer.slice(0, -1) };
    }
    if (key === 'Enter') {
      const cmd = activeState.inputBuffer.trim().toUpperCase();
      if (!cmd) return activeState;
      const parts = cmd.split(/\s+/);
      const op = parts[0];
      const arg = parts[1] ? parseHexAddr(parts[1], 0x2000) : null;
      if (op === 'A') {
        if (arg !== null) {
          return {
            ...activeState,
            mode: 'ASM_ENTRY',
            currentAddr: arg,
            lastProgramAddr: arg,
            inputBuffer: '',
            asmStatus: null,
          };
        }
        return enterMode(activeState, 'ASM_ADDR');
      }
      if (op === 'C') {
        if (arg !== null) {
          return {
            ...activeState,
            mode: 'DISASM_VIEW',
            currentAddr: arg,
            disasmHistory: [],
            inputBuffer: '',
          };
        }
        return enterMode(activeState, 'DISASM_ADDR');
      }
      if (op === 'M') {
        if (arg !== null) {
          return {
            ...activeState,
            mode: 'MEM_ENTRY',
            currentAddr: arg,
            lastMemAddr: arg,
            inputBuffer: '',
          };
        }
        return enterMode(activeState, 'MEM_ADDR');
      }
      if (op === 'G') {
        if (arg !== null) return executeProgram(activeState, arg);
        return enterMode(activeState, 'GO_ADDR');
      }
      if (op === 'R') return enterMode(activeState, 'REG_VIEW');
      if (op === 'X') return enterMode(activeState, 'CLR_CONFIRM');
      return {
        ...activeState,
        inputBuffer: '',
        flashMessage: { line1: 'ERR: UNKNOWN CMD', line2: 'USE A C M G R X' },
      };
    }
    if (/^[A-Za-z0-9 ?]$/.test(key) && activeState.inputBuffer.length < 14) {
      return { ...activeState, inputBuffer: activeState.inputBuffer + upper };
    }
    return activeState;
  }

  if (
    activeState.mode === 'ASM_ADDR' ||
    activeState.mode === 'DISASM_ADDR' ||
    activeState.mode === 'MEM_ADDR' ||
    activeState.mode === 'GO_ADDR'
  ) {
    if (key === 'Backspace') {
      const base = activeState.addrPristine ? '' : activeState.inputBuffer.slice(0, -1);
      return { ...activeState, inputBuffer: base, addrPristine: false };
    }
    const isConfirmKey =
      activeState.mode === 'GO_ADDR'
        ? key === '.'
        : key === 'Enter' || (activeState.mode === 'DISASM_ADDR' && key === '.');
    if (isConfirmKey) {
      const fallback =
        activeState.mode === 'MEM_ADDR'
          ? activeState.lastMemAddr
          : activeState.lastProgramAddr;
      const addr = parseHexAddr(activeState.inputBuffer, fallback);
      if (addr === null) {
        return {
          ...activeState,
          inputBuffer: '',
          addrPristine: false,
          flashMessage: { line1: 'ERR: BAD HEX', line2: 'ENTER 0000-FFFF' },
        };
      }
      if (activeState.mode === 'ASM_ADDR') {
        return {
          ...activeState,
          mode: 'ASM_ENTRY',
          currentAddr: addr,
          lastProgramAddr: addr,
          inputBuffer: '',
          scrollOffset1: 0,
          asmStatus: null,
        };
      }
      if (activeState.mode === 'DISASM_ADDR') {
        return {
          ...activeState,
          mode: 'DISASM_VIEW',
          currentAddr: addr,
          disasmHistory: [],
          inputBuffer: '',
          scrollOffset1: 0,
        };
      }
      if (activeState.mode === 'MEM_ADDR') {
        return {
          ...activeState,
          mode: 'MEM_ENTRY',
          currentAddr: addr,
          lastMemAddr: addr,
          inputBuffer: '',
          memHistoryLine: null,
        };
      }
      return executeProgram(activeState, addr);
    }
    if (/^[0-9a-fA-F]$/.test(key)) {
      const digit = key.toUpperCase();
      const nextBuf = activeState.addrPristine
        ? digit
        : (activeState.inputBuffer + digit).slice(0, 4);
      return { ...activeState, inputBuffer: nextBuf, addrPristine: false };
    }
    return activeState;
  }

  if (activeState.mode === 'ASM_ENTRY') {
    if (key === 'Backspace') {
      const buf = activeState.inputBuffer;
      let nextBuf = buf.slice(0, -1);
      if (buf.endsWith(' 0-')) {
        const prefix = buf.slice(0, -3).trim().toUpperCase();
        if (shouldInsertAddrPrefix(prefix)) {
          nextBuf = prefix;
        }
      } else if (buf.endsWith(',0-')) {
        const prefix = buf.slice(0, -2).trim().toUpperCase();
        if (shouldInsertAddrPrefix(prefix)) {
          nextBuf = prefix;
        }
      }
      return {
        ...activeState,
        inputBuffer: nextBuf,
        scrollOffset1: 0,
        asmStatus: null,
      };
    }
    if (key === 'ArrowLeft') {
      return { ...activeState, scrollOffset1: Math.max(0, activeState.scrollOffset1 - 1) };
    }
    if (key === 'ArrowRight') {
      const fullLen = 5 + activeState.inputBuffer.length;
      const maxOff = Math.max(0, fullLen - 16);
      return { ...activeState, scrollOffset1: Math.min(maxOff, activeState.scrollOffset1 + 1) };
    }
    if (key === 'ArrowUp' && activeState.inputBuffer.length === 0) {
      return {
        ...activeState,
        currentAddr: (activeState.currentAddr - 1) & 0xffff,
        asmStatus: null,
      };
    }
    if (key === 'ArrowDown' && activeState.inputBuffer.length === 0) {
      return {
        ...activeState,
        currentAddr: (activeState.currentAddr + 1) & 0xffff,
        asmStatus: null,
      };
    }
    if (key === 'Enter') {
      const trimmed = activeState.inputBuffer.trim();
      if (!trimmed) {
        return {
          ...activeState,
          currentAddr: (activeState.currentAddr + 1) & 0xffff,
          inputBuffer: '',
          scrollOffset1: 0,
          asmStatus: null,
        };
      }
      const res = assembleInstruction(trimmed);
      if (!res.ok) {
        return {
          ...activeState,
          asmStatus: `ERR:${res.error || 'BAD OPCODE'}`,
        };
      }
      const nextMem = new Uint8Array(activeState.memory);
      res.bytes.forEach((b, idx) => {
        nextMem[(activeState.currentAddr + idx) & 0xffff] = b & 0xff;
      });
      const nextSources = {
        ...activeState.sourceLines,
        [activeState.currentAddr]: res.normalized,
      };
      const prevAddrHex = formatHex4(activeState.currentAddr);
      const bytesHex = res.bytes.map(formatHex2).join(' ');
      const nextAddr = (activeState.currentAddr + res.bytes.length) & 0xffff;
      saveSessionMemory(nextMem, nextSources, activeState.lastProgramAddr, activeState.lastMemAddr);
      const statusText = res.correctionHint
        ? `${res.correctionHint} ${prevAddrHex}:${bytesHex}`
        : null;
      return {
        ...activeState,
        memory: nextMem,
        sourceLines: nextSources,
        currentAddr: nextAddr,
        inputBuffer: '',
        scrollOffset1: 0,
        asmStatus: statusText,
      };
    }
    if (key === ' ') {
      const upperTrim = activeState.inputBuffer.trim().toUpperCase();
      if (
        !activeState.inputBuffer.endsWith(' ') &&
        shouldInsertAddrPrefix(upperTrim)
      ) {
        const sep = upperTrim.endsWith(',') ? '0-' : ' 0-';
        return {
          ...activeState,
          inputBuffer: `${upperTrim}${sep}`,
          scrollOffset1: 0,
          asmStatus: null,
        };
      }
      if (
        activeState.inputBuffer.length > 0 &&
        !activeState.inputBuffer.endsWith(' ') &&
        activeState.inputBuffer.length < 28
      ) {
        return {
          ...activeState,
          inputBuffer: activeState.inputBuffer + ' ',
          scrollOffset1: 0,
          asmStatus: null,
        };
      }
      return activeState;
    }
    if (/^[A-Za-z0-9,-]$/.test(key) && activeState.inputBuffer.length < 28) {
      return {
        ...activeState,
        inputBuffer: activeState.inputBuffer + key.toUpperCase(),
        scrollOffset1: 0,
        asmStatus: null,
      };
    }
    return activeState;
  }

  if (activeState.mode === 'DISASM_VIEW') {
    const upper = key.toUpperCase();
    if (key === 'Enter' || key === ' ' || key === '.' || key === 'ArrowDown') {
      const dis = disassemble8085(activeState.memory, activeState.currentAddr);
      return {
        ...activeState,
        disasmHistory: [...activeState.disasmHistory.slice(-63), activeState.currentAddr],
        currentAddr: (activeState.currentAddr + dis.length) & 0xffff,
      };
    }
    if (key === 'ArrowUp') {
      if (activeState.disasmHistory.length > 0) {
        const prevAddr = activeState.disasmHistory[activeState.disasmHistory.length - 1];
        return {
          ...activeState,
          currentAddr: prevAddr,
          disasmHistory: activeState.disasmHistory.slice(0, -1),
        };
      }
      return {
        ...activeState,
        currentAddr: (activeState.currentAddr - 1) & 0xffff,
      };
    }
    if (upper === 'A') {
      return {
        ...activeState,
        mode: 'ASM_ENTRY',
        inputBuffer: '',
        scrollOffset1: 0,
        asmStatus: null,
      };
    }
    if (upper === 'C') return enterMode(activeState, 'DISASM_ADDR');
    if (upper === 'M') return enterMode(activeState, 'MEM_ADDR');
    if (upper === 'G') return enterMode(activeState, 'GO_ADDR');
    return activeState;
  }

  if (activeState.mode === 'MEM_ENTRY') {
    const upper = key.toUpperCase();
    if (upper === 'M') return enterMode(activeState, 'MEM_ADDR');
    if (upper === 'G') return enterMode(activeState, 'GO_ADDR');
    if (key === 'Backspace') {
      return {
        ...activeState,
        inputBuffer: activeState.inputBuffer.slice(0, -1),
      };
    }
    if (key === 'ArrowUp' || key === '-') {
      const prevAddr = (activeState.currentAddr - 1) & 0xffff;
      return {
        ...activeState,
        currentAddr: prevAddr,
        lastMemAddr: prevAddr,
        inputBuffer: '',
        memHistoryLine: null,
      };
    }
    if (key === 'ArrowDown' || key === '+') {
      const nextAddr = (activeState.currentAddr + 1) & 0xffff;
      return {
        ...activeState,
        currentAddr: nextAddr,
        lastMemAddr: nextAddr,
        inputBuffer: '',
        memHistoryLine: null,
      };
    }
    if (key === 'Enter' || key === ' ' || key === '.') {
      const nextMem = new Uint8Array(activeState.memory);
      const oldByte = nextMem[activeState.currentAddr];
      if (activeState.inputBuffer.length > 0) {
        const newVal = parseInt(activeState.inputBuffer, 16) & 0xff;
        nextMem[activeState.currentAddr] = newVal;
        saveSessionMemory(
          nextMem,
          activeState.sourceLines,
          activeState.lastProgramAddr,
          activeState.currentAddr
        );
      }
      const prevLine = `${formatHex4(activeState.currentAddr)}:${formatHex2(oldByte)}-${activeState.inputBuffer}`;
      const nextAddr = (activeState.currentAddr + 1) & 0xffff;
      return {
        ...activeState,
        memory: nextMem,
        currentAddr: nextAddr,
        lastMemAddr: nextAddr,
        inputBuffer: '',
        memHistoryLine: prevLine,
      };
    }
    if (/^[0-9a-fA-F]$/.test(key)) {
      const nextBuf = (activeState.inputBuffer + upper).slice(0, 2);
      return { ...activeState, inputBuffer: nextBuf };
    }
    return activeState;
  }

  if (activeState.mode === 'REG_VIEW') {
    const upper = key.toUpperCase();
    if (key === 'Enter' || key === ' ' || key === 'ArrowDown' || key === 'ArrowRight') {
      return { ...activeState, regPage: (activeState.regPage + 1) % 3 };
    }
    if (key === 'ArrowUp' || key === 'ArrowLeft') {
      return { ...activeState, regPage: (activeState.regPage + 2) % 3 };
    }
    if (upper === 'M') return enterMode(activeState, 'MEM_ADDR');
    if (upper === 'G') return enterMode(activeState, 'GO_ADDR');
    return activeState;
  }

  if (activeState.mode === 'GO_RESULT') {
    const upper = key.toUpperCase();
    if (upper === 'R' || key === 'Enter') return enterMode(activeState, 'REG_VIEW');
    if (upper === 'M') return enterMode(activeState, 'MEM_ADDR');
    if (upper === 'A') return enterMode(activeState, 'ASM_ADDR');
    if (upper === 'C') return enterMode(activeState, 'DISASM_ADDR');
    if (upper === 'G') return enterMode(activeState, 'GO_ADDR');
    return activeState;
  }

  if (activeState.mode === 'CLR_CONFIRM') {
    const upper = key.toUpperCase();
    if (upper === 'Y' || key === 'Enter') {
      return clearAllProgramAndMemory(activeState);
    }
    if (upper === 'N') {
      return {
        ...activeState,
        mode: 'MODE_MENU',
        menuPage: 0,
        inputBuffer: '',
        asmStatus: null,
        flashMessage: {
          line1: 'CLEAR CANCELLED',
          line2: 'MEM RETAINED',
        },
      };
    }
    return activeState;
  }

  return activeState;
}
