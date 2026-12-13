import React, { useEffect, useState } from 'react';
import { PcbTraces } from './PcbTraces';
import { ICChip } from './ICChip';
import { PCBConnector } from './PCBConnector';
import {
  AxialResistor,
  CrystalOscillator,
  Db9Connector,
  ElectrolyticCap,
  JumperHeader,
  MountingScrew,
  UsbPortAndCable,
  WhiteHeaderConnector,
} from './HardwareComponents';
import { PowerSwitch } from './PowerSwitch';
import { LCDDisplay } from './LCDDisplay';
import { StatusLED } from './StatusLED';
import { PushButton } from './PushButton';
import { DiagnosticsPanel } from './DiagnosticsPanel';
import { useTrainerBoard } from '../simulator/inputHandler';

const BOARD_WIDTH = 1200;
const BOARD_HEIGHT = 860;

/**
 * Physical 8085 Microprocessor Trainer Board Simulator.
 */
export const TrainerBoard: React.FC = () => {
  const [scale, setScale] = useState(1);
  const [diagOpen, setDiagOpen] = useState(false);
  const {
    state,
    lcd,
    accessPulse,
    resetPulse,
    ledPulse,
    onPowerToggle,
    onResetPress,
    onAccessPress,
    onDiagRun,
    onDiagStep,
    onDiagRewindPc,
    onDiagClearAll,
    onInspectMemory,
    onOpenAsmAt,
  } = useTrainerBoard();

  useEffect(() => {
    const updateScale = () => {
      const diagWidth = diagOpen && window.innerWidth > 980 ? 372 : 0;
      const padW = 28 + diagWidth;
      const padH = 24;
      const availW = Math.max(320, window.innerWidth - padW);
      const availH = Math.max(240, window.innerHeight - padH);
      const nextScale = Math.min(availW / BOARD_WIDTH, availH / BOARD_HEIGHT, 1.08);
      setScale(nextScale);
    };

    updateScale();
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, [diagOpen]);

  return (
    <div className={`workbench-viewport ${diagOpen ? 'has-diagnostics' : ''}`}>
      <button
        type="button"
        className={`diag-toggle-pill ${diagOpen ? 'is-open' : ''}`}
        onClick={(e) => {
          e.currentTarget.blur();
          setDiagOpen((o) => !o);
        }}
        aria-expanded={diagOpen}
      >
        <span className="diag-toggle-dot" />
        <span>{diagOpen ? 'HIDE DIAGNOSTICS ▸' : 'CPU DIAGNOSTICS ◂'}</span>
      </button>

      <div className="workbench-main-stage">
        <div
          className="board-scale-shell"
          style={{
            width: BOARD_WIDTH * scale,
            height: BOARD_HEIGHT * scale,
          }}
        >
          <div
            className="hardware-rig"
            style={{
              transform: `scale(${scale})`,
              flexShrink: 0,
            }}
          >
            <div className="trainer-enclosure">
              <div className="enclosure-inner-recess">
                <div className="green-baseplate">
                  <div className="pcb-texture-overlay" />

                  <MountingScrew x={14} y={14} size={12} />
                  <MountingScrew x={1102} y={14} size={12} />
                  <MountingScrew x={14} y={782} size={12} />
                  <MountingScrew x={1102} y={782} size={12} />

                  <div className="brand-badge">
                    <div className="brand-badge-main">MARS</div>
                    <div className="brand-badge-sub">COMMUNICATION</div>
                  </div>

                  <div className="trainer-title">Advanced 8085 Microprocessor Trainer</div>

                  <PowerSwitch isOn={state.isPowerOn} onToggle={onPowerToggle} />

                  <div className="header-divider-line" />

                  <div className="inner-pcb-shadow">
                    <div className="inner-pcb">
                      <div className="pcb-texture-overlay" />
                      <PcbTraces />

                      <PCBConnector
                        x={18}
                        y={66}
                        cols={20}
                        rows={2}
                        orientation="vertical"
                        notchSide="right"
                      />

                      <PCBConnector x={228} y={12} cols={10} rows={2} orientation="horizontal" notchSide="bottom" />
                      <PCBConnector x={342} y={12} cols={16} rows={2} orientation="horizontal" notchSide="bottom" />
                      <PCBConnector x={504} y={12} cols={18} rows={2} orientation="horizontal" notchSide="bottom" />

                      <CrystalOscillator x={132} y={24} label="6.144M" />

                      <ICChip
                        x={140}
                        y={104}
                        width={64}
                        height={184}
                        pins={40}
                        label="M8085AH"
                        sublabel="INTEL 8085 CPU"
                      />
                      <ICChip
                        x={266}
                        y={136}
                        width={50}
                        height={142}
                        pins={24}
                        label="74LS373N"
                        sublabel="OCTAL LATCH"
                      />
                      <ICChip
                        x={382}
                        y={108}
                        width={64}
                        height={184}
                        pins={40}
                        label="P8255A-5"
                        sublabel="PPI INTERFACE"
                      />
                      <ICChip
                        x={514}
                        y={108}
                        width={64}
                        height={184}
                        pins={40}
                        label="P8255A-5"
                        sublabel="PPI / TIMER"
                      />

                      {Array.from({ length: 8 }, (_, i) => (
                        <AxialResistor
                          key={`r-top-${i}`}
                          x={768}
                          y={114 + i * 19}
                          variant="tan"
                        />
                      ))}
                      <JumperHeader x={886} y={142} />
                      <WhiteHeaderConnector x={884} y={238} />

                      {Array.from({ length: 7 }, (_, i) => (
                        <AxialResistor
                          key={`r-blue-${i}`}
                          x={70 + i * 16}
                          y={346}
                          vertical
                          variant="blue"
                        />
                      ))}
                      <ElectrolyticCap x={192} y={350} size={15} />
                      <ElectrolyticCap x={118} y={442} size={16} />

                      <ICChip
                        x={112}
                        y={470}
                        width={54}
                        height={158}
                        pins={28}
                        label="M2764A"
                        sublabel="MONITOR ROM"
                      />
                      <ICChip
                        x={180}
                        y={470}
                        width={54}
                        height={158}
                        pins={28}
                        label="HM6264LP"
                        sublabel="8KB SRAM"
                      />

                      <ICChip x={332} y={348} width={32} height={92} pins={20} label="74LS245" />
                      <ICChip x={390} y={348} width={32} height={92} pins={20} label="74LS244" />
                      <ICChip x={448} y={370} width={28} height={70} pins={14} label="74LS138" />
                      <ICChip x={504} y={370} width={28} height={70} pins={14} label="74LS04" />
                      <ICChip x={562} y={348} width={32} height={92} pins={20} label="74LS273" />
                      <ICChip x={620} y={348} width={32} height={92} pins={20} label="74LS374" />

                      <CrystalOscillator x={694} y={366} vertical label="11.059" />
                      <CrystalOscillator x={694} y={420} vertical label="12.0M" />

                      <ICChip x={744} y={350} width={32} height={86} pins={16} label="MAX232N" />
                      <ICChip x={800} y={350} width={32} height={86} pins={16} label="CP2102" />

                      <LCDDisplay
                        x={266}
                        y={462}
                        isOn={state.isPowerOn}
                        line1={lcd.line1}
                        line2={lcd.line2}
                        cursorPos={lcd.cursorPos}
                        scrollOffset1={lcd.scrollOffset1}
                        scrollOffset2={lcd.scrollOffset2}
                      />

                      <StatusLED
                        x={716}
                        y={492}
                        isOn={state.isPowerOn}
                        isRunning={
                          state.flashMessage?.line1 === 'EXECUTING...' ||
                          (state.mode === 'GO_RESULT' && !state.registers.halted)
                        }
                        isActivityPulse={ledPulse}
                      />

                      <PushButton
                        x={762}
                        y={552}
                        labelTop="VI/ACCESS"
                        labelBottom="INTR"
                        hotkeyHint="F1"
                        externalPressed={accessPulse}
                        onPress={onAccessPress}
                      />
                      <PushButton
                        x={832}
                        y={552}
                        labelTop="RESET"
                        hotkeyHint="F2"
                        externalPressed={resetPulse}
                        onPress={onResetPress}
                      />
                    </div>
                  </div>

                  <Db9Connector x={948} y={416} />
                  <UsbPortAndCable x={948} y={560} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {diagOpen && (
        <DiagnosticsPanel
          state={state}
          onRun={onDiagRun}
          onStep={onDiagStep}
          onRewindPc={onDiagRewindPc}
          onClearAll={onDiagClearAll}
          onInspectMemory={onInspectMemory}
          onOpenAsmAt={onOpenAsmAt}
        />
      )}
    </div>
  );
};
