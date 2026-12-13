import React, { useMemo, useState } from 'react';
import { disassemble8085 } from '../emulator/disassembler';
import { formatHex2, formatHex4 } from '../emulator/memory';
import { getFlagsDecoded } from '../emulator/registers';
import {
  analyzePracticeSetup,
  DEFAULT_PRACTICE_CONFIG,
  formatSpanRange,
  PracticeSetupConfig,
} from '../simulator/practiceSetup';
import { TrainerState } from '../simulator/trainerState';

export interface DiagnosticsPanelProps {
  state: TrainerState;
  onRun: () => void;
  onStep: () => void;
  onRewindPc: () => void;
  onClearAll: () => void;
  onInspectMemory?: (addr: number) => void;
  onOpenAsmAt?: (addr: number) => void;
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
  onInspectMemory,
  onOpenAsmAt,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [practiceConfig, setPracticeConfig] = useState<PracticeSetupConfig>({
    ...DEFAULT_PRACTICE_CONFIG,
    secondInputStartHex: '',
    outputCountInput: '2',
  });
  const { registers: r, memory, isPowerOn } = state;

  const practiceAnalysis = useMemo(
    () => analyzePracticeSetup(practiceConfig, memory, state.sourceLines),
    [practiceConfig, memory, state.sourceLines]
  );

  const pc = r.PC & 0xffff;
  const bc = ((r.B << 8) | r.C) & 0xffff;
  const de = ((r.D << 8) | r.E) & 0xffff;
  const hl = ((r.H << 8) | r.L) & 0xffff;
  const currentDis = disassemble8085(memory, pc);
  const currentOpcode = currentDis.bytes[0] ?? 0;
  const decodedFlags = getFlagsDecoded(r.F);
  const lastStep =
    state.executionHistory.length > 0
      ? state.executionHistory[state.executionHistory.length - 1]
      : null;
  const isLastCompare =
    lastStep !== null && ((lastStep.opcode & 0xf8) === 0xb8 || lastStep.opcode === 0xfe);
  const lastCompareSummary = lastStep && isLastCompare
    ? (lastStep.afterF & 0x40) !== 0
      ? `A(${formatHex2(lastStep.prevA)}) == ${lastStep.operandInfo} [Z=1]`
      : (lastStep.afterF & 0x01) !== 0
        ? `A(${formatHex2(lastStep.prevA)}) < ${lastStep.operandInfo} [CY=1]`
        : `A(${formatHex2(lastStep.prevA)}) > ${lastStep.operandInfo} [CY=0]`
    : null;
  const isLastAdc =
    lastStep !== null && ((lastStep.opcode & 0xf8) === 0x88 || lastStep.opcode === 0xce);
  const isLastDad = lastStep !== null && (lastStep.opcode & 0xcf) === 0x09;
  const isLastDaa = lastStep !== null && lastStep.opcode === 0x27;
  const isLastRotate =
    lastStep !== null &&
    (lastStep.opcode === 0x07 ||
      lastStep.opcode === 0x0f ||
      lastStep.opcode === 0x17 ||
      lastStep.opcode === 0x1f);
  const rotateSummary = lastStep && isLastRotate
    ? `${(lastStep.opcode === 0x07 || lastStep.opcode === 0x17) ? 'bit7' : 'bit0'}=${lastStep.carryGenerated ? 1 : 0}→CY (${lastStep.prevA.toString(2).padStart(8, '0')}→${lastStep.afterA.toString(2).padStart(8, '0')})`
    : null;
  const carryPropagationSummary = lastStep
    ? isLastAdc
      ? `CY_IN=${lastStep.prevF & 1} → A=${formatHex2(lastStep.afterA)}H, CY_OUT=${lastStep.carryGenerated ? 1 : 0}`
      : isLastDad
        ? `${lastStep.operandInfo} → HL=${formatHex4(lastStep.afterHL)}H, CY=${lastStep.carryGenerated ? 1 : 0}`
        : null
    : null;
  const bcdAdjustSummary = lastStep && isLastDaa
    ? `BIN ${formatHex2(lastStep.prevA)}H → BCD ${formatHex2(lastStep.afterA)}H (AC=${(lastStep.afterF & 0x10) ? 1 : 0}, CY=${lastStep.carryGenerated ? 1 : 0})`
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
            {lastCompareSummary && (
              <div className="diag-tele-row">
                <span className="tele-k">COMPARE</span>
                <span className={`tele-v ${lastStep.carryGenerated ? 'is-cy' : ''}`}>
                  {lastCompareSummary}
                </span>
              </div>
            )}
            {carryPropagationSummary && (
              <div className="diag-tele-row">
                <span className="tele-k">CARRY FLOW</span>
                <span className={`tele-v ${lastStep.carryGenerated ? 'is-cy' : ''}`}>
                  {carryPropagationSummary}
                </span>
              </div>
            )}
            {bcdAdjustSummary && (
              <div className="diag-tele-row">
                <span className="tele-k">BCD ADJUST</span>
                <span className={`tele-v ${lastStep.carryGenerated ? 'is-cy' : ''}`}>
                  {bcdAdjustSummary}
                </span>
              </div>
            )}
            {rotateSummary && (
              <div className="diag-tele-row">
                <span className="tele-k">BIT CHECK</span>
                <span className={`tele-v ${lastStep.carryGenerated ? 'is-cy' : ''}`}>
                  {rotateSummary}
                </span>
              </div>
            )}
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
        <div className="diag-tele-row" style={{ marginTop: 6 }}>
          <span className="tele-k">PAIRS</span>
          <span className="tele-v">
            BC={formatHex4(bc)} DE={formatHex4(de)} HL={formatHex4(hl)}
          </span>
        </div>
        <div className="diag-tele-row" style={{ marginTop: 2 }}>
          <span className="tele-k">HL PTR [M]</span>
          <span className="tele-v">
            {formatHex4(hl)}H → {formatHex2(memory[hl])}H
          </span>
        </div>
        <div className="diag-tele-row" style={{ marginTop: 2 }}>
          <span className="tele-k">A (BIN)</span>
          <span className="tele-v">{r.A.toString(2).padStart(8, '0')}</span>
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
        <div className="diag-tele-row" style={{ marginTop: 6 }}>
          <span className="tele-k">PAIRS</span>
          <span className="tele-v">
            BC={formatHex4(bc)} DE={formatHex4(de)} HL={formatHex4(hl)}
          </span>
        </div>
        <div className="diag-tele-row" style={{ marginTop: 2 }}>
          <span className="tele-k">HL PTR [M]</span>
          <span className="tele-v">
            {formatHex4(hl)}H → {formatHex2(memory[hl])}H
          </span>
        </div>
        <div className="diag-tele-row" style={{ marginTop: 2 }}>
          <span className="tele-k">A (BIN)</span>
          <span className="tele-v">{r.A.toString(2).padStart(8, '0')}</span>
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

      <div className="diag-section">
        <div className="diag-practice-header">
          <span className="diag-section-label" style={{ marginBottom: 0 }}>
            PRACTICE SETUP (0000H–FFFFH)
          </span>
          <button
            type="button"
            className="diag-mini-toggle"
            onClick={(e) => {
              e.currentTarget.blur();
              setPracticeOpen((o) => !o);
            }}
          >
            {practiceOpen ? 'HIDE' : 'CONFIGURE'}
          </button>
        </div>

        {practiceAnalysis.overlaps.map((warn) => (
          <div key={warn.id} className="diag-warn-banner" role="alert">
            ⚠ {warn.message}
          </div>
        ))}

        {practiceOpen && (
          <div className="diag-practice-body">
            <div className="diag-practice-grid">
              <label className="diag-field">
                <span>PROGRAM (HEX)</span>
                <input
                  type="text"
                  maxLength={5}
                  value={practiceConfig.programStartHex}
                  onChange={(e) =>
                    setPracticeConfig((c) => ({ ...c, programStartHex: e.target.value.toUpperCase() }))
                  }
                  placeholder="2000"
                />
              </label>
              <label className="diag-field">
                <span>INPUT START (HEX)</span>
                <input
                  type="text"
                  maxLength={5}
                  value={practiceConfig.inputStartHex}
                  onChange={(e) =>
                    setPracticeConfig((c) => ({ ...c, inputStartHex: e.target.value.toUpperCase() }))
                  }
                  placeholder="2050"
                />
              </label>
              <label className="diag-field">
                <span>COUNT (8-BIT)</span>
                <input
                  type="text"
                  maxLength={5}
                  value={practiceConfig.countInput}
                  onChange={(e) =>
                    setPracticeConfig((c) => ({ ...c, countInput: e.target.value.toUpperCase() }))
                  }
                  placeholder="10"
                />
              </label>
              <label className="diag-field">
                <span>RESULT START (HEX)</span>
                <input
                  type="text"
                  maxLength={5}
                  value={practiceConfig.resultStartHex}
                  onChange={(e) =>
                    setPracticeConfig((c) => ({ ...c, resultStartHex: e.target.value.toUpperCase() }))
                  }
                  placeholder="3000"
                />
              </label>
              <label className="diag-field">
                <span>2ND INPUT (HEX OPT)</span>
                <input
                  type="text"
                  maxLength={5}
                  value={practiceConfig.secondInputStartHex ?? ''}
                  onChange={(e) =>
                    setPracticeConfig((c) => ({ ...c, secondInputStartHex: e.target.value.toUpperCase() }))
                  }
                  placeholder="2052 (opt)"
                />
              </label>
              <label className="diag-field">
                <span>OUT BYTES (1-3)</span>
                <input
                  type="text"
                  maxLength={3}
                  value={practiceConfig.outputCountInput ?? '2'}
                  onChange={(e) =>
                    setPracticeConfig((c) => ({ ...c, outputCountInput: e.target.value.toUpperCase() }))
                  }
                  placeholder="2"
                />
              </label>
            </div>

            {practiceAnalysis.errors.map((err) => (
              <div key={err} className="diag-err-banner">
                {err}
              </div>
            ))}

            <div className="diag-practice-meta">
              <div>
                CODE:{' '}
                <strong>
                  {practiceAnalysis.codeSpan
                    ? `${formatSpanRange(practiceAnalysis.codeSpan)} (${practiceAnalysis.codeSpan.length}B)`
                    : practiceAnalysis.programAddr !== null
                      ? `${formatHex4(practiceAnalysis.programAddr)}H (empty)`
                      : 'INVALID'}
                </strong>
              </div>
              <div>
                IN:{' '}
                <strong>
                  {practiceAnalysis.inputSpan
                    ? `${formatSpanRange(practiceAnalysis.inputSpan)} (${practiceAnalysis.inputSpan.length})`
                    : 'INVALID'}
                </strong>
              </div>
              {practiceAnalysis.secondInputSpan && (
                <div>
                  IN2:{' '}
                  <strong>
                    {formatSpanRange(practiceAnalysis.secondInputSpan)} ({practiceAnalysis.secondInputSpan.length})
                  </strong>
                </div>
              )}
              <div>
                OUT:{' '}
                <strong>
                  {practiceAnalysis.outputSpan
                    ? Array.from({ length: Math.min(4, practiceAnalysis.outputSpan.length) }, (_, idx) => {
                        const a = (practiceAnalysis.outputSpan!.start + idx) & 0xffff;
                        return `${formatHex4(a)}H=${formatHex2(memory[a])}`;
                      }).join(' ')
                    : 'INVALID'}
                </strong>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(practiceConfig.validateBcd)}
                  onChange={(e) =>
                    setPracticeConfig((c) => ({ ...c, validateBcd: e.target.checked }))
                  }
                />
                <span>CHECK PACKED BCD INPUTS (00-99)</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(practiceConfig.validateExponentRange)}
                  onChange={(e) =>
                    setPracticeConfig((c) => ({ ...c, validateExponentRange: e.target.checked }))
                  }
                />
                <span>CHECK EXPONENT n (00-08 FOR 2^n)</span>
              </label>
            </div>

            <div className="diag-practice-actions">
              {onOpenAsmAt && practiceAnalysis.programAddr !== null && (
                <button
                  type="button"
                  className="diag-btn"
                  disabled={!isPowerOn}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenAsmAt(practiceAnalysis.programAddr!);
                  }}
                >
                  A {formatHex4(practiceAnalysis.programAddr)}
                </button>
              )}
              {onInspectMemory && practiceAnalysis.inputSpan && (
                <button
                  type="button"
                  className="diag-btn"
                  disabled={!isPowerOn}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onInspectMemory(practiceAnalysis.inputSpan!.start);
                  }}
                >
                  M {formatHex4(practiceAnalysis.inputSpan.start)}
                </button>
              )}
              {onInspectMemory && practiceAnalysis.outputSpan && (
                <button
                  type="button"
                  className="diag-btn"
                  disabled={!isPowerOn}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onInspectMemory(practiceAnalysis.outputSpan!.start);
                  }}
                >
                  M {formatHex4(practiceAnalysis.outputSpan.start)}
                </button>
              )}
            </div>
          </div>
        )}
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
