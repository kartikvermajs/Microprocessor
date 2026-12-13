import { useCallback, useEffect, useState } from 'react';
import { loadSessionMemory } from '../emulator/memory';
import {
  clearAllProgramAndMemory,
  clearFlashMessage,
  handleTrainerKey,
  inspectMemoryAddress,
  pressAccessButton,
  pressResetButton,
  resetProgramCounter,
  runTrainerProgram,
  startAssemblyAtAddress,
  stepTrainerInstruction,
  togglePower,
  enterMode,
} from './commandProcessor';
import {
  createInitialTrainerState,
  getLcdView,
  TrainerMode,
  TrainerState,
} from './trainerState';

/**
 * React hook managing trainer state, physical keyboard input (preventing browser shortcuts
 * and accidental focused-button activation), LED pulses, and diagnostics actions.
 */
export function useTrainerBoard() {
  const [state, setState] = useState<TrainerState>(() =>
    createInitialTrainerState(loadSessionMemory())
  );
  const [lastPressedKey, setLastPressedKey] = useState<string | null>(null);
  const [accessPulse, setAccessPulse] = useState(false);
  const [resetPulse, setResetPulse] = useState(false);
  const [ledPulse, setLedPulse] = useState(false);

  const pulseKeyFeedback = useCallback((keyLabel: string) => {
    setLastPressedKey(keyLabel);
    setLedPulse(true);
    window.setTimeout(() => {
      setLastPressedKey((cur) => (cur === keyLabel ? null : cur));
      setLedPulse(false);
    }, 150);
  }, []);

  useEffect(() => {
    if (!state.flashMessage) return;
    const delay = state.flashMessage.line1 === 'EXECUTING...' ? 550 : 1150;
    const id = window.setTimeout(() => {
      setState((prev) => clearFlashMessage(prev));
    }, delay);
    return () => window.clearTimeout(id);
  }, [state.flashMessage]);

  const onPowerToggle = useCallback(() => {
    setState((prev) => togglePower(prev));
  }, []);

  const onResetPress = useCallback(() => {
    setResetPulse(true);
    setLedPulse(true);
    setState((prev) => pressResetButton(prev));
    window.setTimeout(() => {
      setResetPulse(false);
      setLedPulse(false);
    }, 160);
  }, []);

  const onAccessPress = useCallback(() => {
    setAccessPulse(true);
    setLedPulse(true);
    setState((prev) => pressAccessButton(prev));
    window.setTimeout(() => {
      setAccessPulse(false);
      setLedPulse(false);
    }, 160);
  }, []);

  const onKeyInput = useCallback(
    (key: string) => {
      pulseKeyFeedback(key.toUpperCase());
      setState((prev) => handleTrainerKey(prev, key));
    },
    [pulseKeyFeedback]
  );

  const onSelectMode = useCallback(
    (mode: TrainerMode) => {
      pulseKeyFeedback(mode);
      setState((prev) => enterMode(prev, mode));
    },
    [pulseKeyFeedback]
  );

  const onDiagRun = useCallback(() => {
    setLedPulse(true);
    setState((prev) => runTrainerProgram(prev));
    window.setTimeout(() => setLedPulse(false), 180);
  }, []);

  const onDiagStep = useCallback(() => {
    setLedPulse(true);
    setState((prev) => stepTrainerInstruction(prev));
    window.setTimeout(() => setLedPulse(false), 150);
  }, []);

  const onDiagRewindPc = useCallback(() => {
    setState((prev) => resetProgramCounter(prev));
  }, []);

  const onDiagClearAll = useCallback(() => {
    setState((prev) => clearAllProgramAndMemory(prev));
  }, []);

  const onInspectMemory = useCallback((addr: number) => {
    setState((prev) => inspectMemoryAddress(prev, addr));
  }, []);

  const onOpenAsmAt = useCallback((addr: number) => {
    setState((prev) => startAssemblyAtAddress(prev, addr));
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'F1') {
        e.preventDefault();
        onAccessPress();
        return;
      }
      if (e.key === 'F2') {
        e.preventDefault();
        onResetPress();
        return;
      }

      const supportedSpecial = [
        'Enter',
        'Backspace',
        'Escape',
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
      ];

      if (supportedSpecial.includes(e.key) || e.key.length === 1) {
        // Prevent browser shortcuts (Quick Find '/', Space/Arrow scroll, Backspace nav, Enter re-clicking focused buttons)
        e.preventDefault();
        onKeyInput(e.key);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onAccessPress, onKeyInput, onResetPress]);

  const lcd = getLcdView(state);

  return {
    state,
    lcd,
    lastPressedKey,
    accessPulse,
    resetPulse,
    ledPulse,
    onPowerToggle,
    onResetPress,
    onAccessPress,
    onKeyInput,
    onSelectMode,
    onDiagRun,
    onDiagStep,
    onDiagRewindPc,
    onDiagClearAll,
    onInspectMemory,
    onOpenAsmAt,
  };
}
