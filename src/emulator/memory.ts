/**
 * Session-persistent 64 KB RAM & hex formatting utilities for the 8085 trainer.
 * Retains program and data memory across Power OFF/ON cycles and CPU resets
 * unless explicitly cleared by the user.
 */

const SESSION_STORAGE_KEY = 'mars_8085_trainer_session_v1';

export interface TrainerSessionData {
  nonZeroBytes: Record<string, number>;
  sourceLines: Record<number, string>;
  lastProgramAddr: number;
  lastMemAddr: number;
}

export function createBlankMemory(): Uint8Array {
  return new Uint8Array(65536);
}

export function loadSessionMemory(): {
  memory: Uint8Array;
  sourceLines: Record<number, string>;
  lastProgramAddr: number;
  lastMemAddr: number;
} {
  const memory = createBlankMemory();
  let sourceLines: Record<number, string> = {};
  let lastProgramAddr = 0x2000;
  let lastMemAddr = 0x2500;

  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<TrainerSessionData>;
        if (parsed.nonZeroBytes) {
          for (const [addrStr, val] of Object.entries(parsed.nonZeroBytes)) {
            const addr = Number(addrStr) & 0xffff;
            memory[addr] = Number(val) & 0xff;
          }
        }
        if (parsed.sourceLines) {
          sourceLines = parsed.sourceLines;
        }
        if (typeof parsed.lastProgramAddr === 'number') {
          lastProgramAddr = parsed.lastProgramAddr & 0xffff;
        }
        if (typeof parsed.lastMemAddr === 'number') {
          lastMemAddr = parsed.lastMemAddr & 0xffff;
        }
      }
    }
  } catch {
    // Ignore storage read errors in restricted environments
  }

  return { memory, sourceLines, lastProgramAddr, lastMemAddr };
}

export function saveSessionMemory(
  memory: Uint8Array,
  sourceLines: Record<number, string>,
  lastProgramAddr: number,
  lastMemAddr: number
): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    const nonZeroBytes: Record<string, number> = {};
    for (let i = 0; i < memory.length; i++) {
      if (memory[i] !== 0) {
        nonZeroBytes[String(i)] = memory[i];
      }
    }
    const payload: TrainerSessionData = {
      nonZeroBytes,
      sourceLines,
      lastProgramAddr: lastProgramAddr & 0xffff,
      lastMemAddr: lastMemAddr & 0xffff,
    };
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage write errors
  }
}

export function clearSessionStorage(): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}

export function formatHex4(value: number): string {
  return (value & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

export function formatHex2(value: number): string {
  return (value & 0xff).toString(16).toUpperCase().padStart(2, '0');
}
