import React, { useState } from 'react';
import { disassemble8085 } from '../emulator/disassembler';
import { formatHex2, formatHex4 } from '../emulator/memory';
import { getFlagsDecoded } from '../emulator/registers';
import { TrainerState } from '../simulator/trainerState';

export interface DiagnosticsPanelProps {
  state: TrainerState;
  onRun: () => void;
  onStep: () => void;
  onRewindPc: () => void;
  onClearAll: () => void;
}

/**
 * Optional expandable CPU & Memory Diagnostics drawer positioned outside the physical PCB.
 */
export const DiagnosticsPanel: React.FC<DiagnosticsPanelProps> = ({
  state,
  onRun,
  onStep,
  onRewindPc,
  onClearAll,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);
  const { registers: r, memory, isPowerOn } = state;

  const pc = r.PC & 0xffff;
  const currentDis = disassemble8085(memory, pc);
  const currentOpcode = currentDis.bytes[0] ?? 0;
  const decodedFlags = getFlagsDecoded(r.F);
  const lastStep =
    state.executionHistory.length > 0
      ? state.executionHistory[state.executionHistory.length - 1]
      : null;

  const flags = [
    { name: 'S', val: decodedFlags.S },
    { name: 'Z', val: decodedFlags.Z },
    { name: 'AC', val: decodedFlags.AC },
    { name: 'P', val: decodedFlags.P },
    { name: 'CY', val: decodedFlags.CY },
  ];

  const pcWindowStart = Math.max(0, (pc & 0xfff8) - 8);
  const dataWatchStart = state.lastMemAddr & 0xfff8;

  const formatMemList = (events: { addr: number; value: number }[], arrow: string) =>
    events.length === 0
      ? 'NONE'
      : events.map((ev) => `${formatHex4(ev.addr)}${arrow}${formatHex2(ev.value)}`).join(' ');

  const renderMemRows = (startAddr: number, rowCount: number, highlightPc: boolean) =>
    Array.from({ length: rowCount }, (_, rIdx) => {
      const base = (startAddr + rIdx * 8) & 0xffff;
      return (
        <div key={`${startAddr}-${rIdx}`} className="diag-mem-row">
          <span className="diag-mem-addr">{formatHex4(base)}:</span>
          <div className="diag-mem-bytes">
            {Array.from({ length: 8 }, (_, cIdx) => {
              const addr = (base + cIdx) & 0xffff;
              const isPcByte =
                highlightPc &&
                addr >= pc &&
                addr < ((pc + currentDis.length) & 0xffff);
              return (
                <span
                  key={cIdx}
                  className={`diag-mem-byte ${addr === pc && highlightPc ? 'is-pc' : isPcByte ? 'is-op' : ''}`}
                  title={`Addr ${formatHex4(addr)}`}
                >
                  {formatHex2(memory[addr])}
                </span>
              );
            })}
          </div>
        </div>
      );
    });

  return (
    <aside className="diagnostics-drawer" aria-label="8085 CPU Diagnostics">
      <div className="diag-header">
        <span className="diag-title">8085 CPU DIAGNOSTICS</span>
        <span className={`diag-status-pill ${!isPowerOn ? 'off' : r.halted ? 'halted' : 'ready'}`}>
          {!isPowerOn ? 'PWR OFF' : r.halted ? 'HALTED' : 'ACTIVE'}
        </span>
      </div>

      <div className="diag-controls">
        <button
          type="button"
          className="diag-btn primary"
          disabled={!isPowerOn}
          onClick={(e) => {
            e.currentTarget.blur();
            onRun();
          }}
          title="Execute from PC/start address until HLT"
        >
          RUN
        </button>
        <button
          type="button"
          className="diag-btn"
          disabled={!isPowerOn}
          onClick={(e) => {
            e.currentTarget.blur();
            onStep();
          }}
          title="Execute a single instruction"
        >
          STEP
        </button>
        <button
          type="button"
          className="diag-btn"
          disabled={!isPowerOn}
          onClick={(e) => {
            e.currentTarget.blur();
            onRewindPc();
          }}
          title={`Reset PC to ${formatHex4(state.lastProgramAddr)} without clearing RAM`}
        >
          PC={formatHex4(state.lastProgramAddr)}
        </button>
        <button
          type="button"
          className="diag-btn danger"
          onClick={(e) => {
            e.currentTarget.blur();
            setConfirmClear(true);
          }}
          title="Clear program and all 64 KB simulated memory"
        >
          RESET
        </button>
      </div>

      {confirmClear && (
        <div className="diag-confirm-box">
          <span>Clear program &amp; 64 KB RAM?</span>
          <div className="diag-confirm-actions">
            <button
              type="button"
              className="diag-btn danger"
              onClick={() => {
                setConfirmClear(false);
                onClearAll();
              }}
            >
              Confirm Clear
            </button>
            <button
              type="button"
              className="diag-btn"
              onClick={() => setConfirmClear(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="diag-section">
        <div className="diag-section-label">
          CURRENT INSTRUCTION (@ {formatHex4(pc)} • OPCODE {formatHex2(currentOpcode)}H)
        </div>
        <div className="diag-curr-inst">
          <span className="inst-addr">{formatHex4(pc)}</span>
          <span className="inst-mnem">{currentDis.mnemonic}</span>
          <span className="inst-bytes">
            [{currentDis.bytes.map(formatHex2).join(' ')}]
          </span>
        </div>
        {state.lastExecError && (
          <div className="diag-err-banner">
            Unsupported instruction at {formatHex4(state.lastExecError.addr)}: {state.lastExecError.mnemonic}
          </div>
        )}
      </div>

      {lastStep && (
        <div className="diag-section">
          <div className="diag-section-label">
            LAST EXECUTED (#{lastStep.step} • {formatHex4(lastStep.addr)} • {formatHex2(lastStep.opcode)}H)
          </div>
          <div className="diag-telemetry-grid">
            <div className="diag-tele-row">
              <span className="tele-k">OPERANDS</span>
              <span className="tele-v">{lastStep.operandInfo}</span>
            </div>
            <div className="diag-tele-row">
              <span className="tele-k">ACC (A)</span>
              <span className="tele-v">
                {formatHex2(lastStep.prevA)}H → {formatHex2(lastStep.afterA)}H
              </span>
            </div>
            <div className="diag-tele-row">
              <span className="tele-k">CARRY GEN</span>
              <span className={`tele-v ${lastStep.carryGenerated ? 'is-cy' : ''}`}>
                CY = {lastStep.carryGenerated ? '1' : '0'}
              </span>
            </div>
            <div className="diag-tele-row">
              <span className="tele-k">MEM READS</span>
              <span className="tele-v">{formatMemList(lastStep.memReads, '→')}</span>
            </div>
            <div className="diag-tele-row">
              <span className="tele-k">MEM WRITES</span>
              <span className="tele-v">{formatMemList(lastStep.memWrites, '←')}</span>
            </div>
          </div>
        </div>
      )}

      <div className="diag-section">
        <div className="diag-section-label">REGISTERS &amp; POINTERS</div>
        <div className="diag-reg-grid">
          {(
            [
              ['A', formatHex2(r.A)],
              ['B', formatHex2(r.B)],
              ['C', formatHex2(r.C)],
              ['D', formatHex2(r.D)],
              ['E', formatHex2(r.E)],
              ['H', formatHex2(r.H)],
              ['L', formatHex2(r.L)],
              ['PC', formatHex4(r.PC)],
              ['SP', formatHex4(r.SP)],
            ] as const
          ).map(([name, val]) => (
            <div key={name} className="diag-reg-cell">
              <span className="reg-name">{name}</span>
              <span className="reg-val">{val}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="diag-section">
        <div className="diag-section-label">FLAGS (F = {formatHex2(r.F)})</div>
        <div className="diag-flag-row">
          {flags.map((fl) => (
            <div key={fl.name} className={`diag-flag-pill ${fl.val ? 'is-set' : ''}`}>
              <span>{fl.name}</span>
              <strong>{fl.val}</strong>
            </div>
          ))}
        </div>
      </div>

      <div className="diag-section">
        <div className="diag-section-label">MEMORY AROUND PC ({formatHex4(pc)})</div>
        <div className="diag-mem-box">{renderMemRows(pcWindowStart, 2, true)}</div>
        <div className="diag-section-label" style={{ marginTop: 8 }}>
          DATA WINDOW ({formatHex4(dataWatchStart)}–{formatHex4((dataWatchStart + 7) & 0xffff)})
        </div>
        <div className="diag-mem-box">{renderMemRows(dataWatchStart, 1, false)}</div>
      </div>

      <div className="diag-section diag-history-section">
        <div className="diag-section-label">
          EXECUTION HISTORY ({state.executionHistory.length})
        </div>
        <div className="diag-history-list">
          {state.executionHistory.length === 0 ? (
            <div className="diag-history-empty">No instructions executed yet.</div>
          ) : (
            state.executionHistory
              .slice()
              .reverse()
              .map((entry) => (
                <div
                  key={entry.step}
                  className={`diag-history-item ${entry.error ? 'has-err' : entry.halted ? 'is-hlt' : ''}`}
                  title={`${entry.mnemonic} (${formatHex2(entry.opcode)}H) | ${entry.operandInfo}`}
                >
                  <span className="hist-step">#{entry.step}</span>
                  <span className="hist-addr">{formatHex4(entry.addr)}</span>
                  <span className="hist-mnem">{entry.mnemonic}</span>
                  <span className="hist-regs">
                    A:{formatHex2(entry.afterA)} CY:{entry.carryGenerated ? 1 : 0}
                  </span>
                </div>
              ))
          )}
        </div>
      </div>
    </aside>
  );
};
