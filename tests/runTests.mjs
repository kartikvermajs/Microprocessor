import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'silent',
});

const memMod = await vite.ssrLoadModule('/src/emulator/memory.ts');
const stateMod = await vite.ssrLoadModule('/src/simulator/trainerState.ts');
const cmdMod = await vite.ssrLoadModule('/src/simulator/commandProcessor.ts');
const disMod = await vite.ssrLoadModule('/src/emulator/disassembler.ts');
const asmMod = await vite.ssrLoadModule('/src/emulator/assembler.ts');
const lcdMod = await vite.ssrLoadModule('/src/components/LCDDisplay.tsx');
const appMod = await vite.ssrLoadModule('/src/App.tsx');
const reactMod = await import('react');
const reactDomServer = await import('react-dom/server');

const { createInitialTrainerState, getLcdView } = stateMod;
const {
  clearAllProgramAndMemory,
  clearFlashMessage,
  handleTrainerKey,
  pressAccessButton,
  pressResetButton,
  resetProgramCounter,
  runTrainerProgram,
  stepTrainerInstruction,
  togglePower,
} = cmdMod;

const { createBlankMemory } = memMod;
const { disassemble8085 } = disMod;
const { assembleInstruction } = asmMod;
const { computeVisibleLcdRow } = lcdMod;

function typeString(state, str) {
  let s = state;
  for (const ch of str) {
    s = handleTrainerKey(s, ch);
  }
  return s;
}

function makeBootState() {
  return createInitialTrainerState({
    memory: createBlankMemory(),
    sourceLines: {},
    lastProgramAddr: 0x2000,
    lastMemAddr: 0x2500,
  });
}

test('8-bit Addition with and without Carry (handwritten lab program at 2000..2013)', () => {
  let s = makeBootState();
  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');

  const addProgram = [
    ['LXI H,2500', 0x2003],
    ['MVI C,00H', 0x2005],
    ['MOV A,M', 0x2006],
    ['INX H', 0x2007],
    ['ADD M', 0x2008],
    ['JNC 200C', 0x200b],
    ['INR C', 0x200c],
    ['STA 2503H', 0x200f],
    ['MOV A,C', 0x2010],
    ['STA 2504H', 0x2013],
    ['HLT', 0x2014],
  ];

  for (const [instr, expectedNext] of addProgram) {
    s = typeString(s, instr);
    s = handleTrainerKey(s, 'Enter');
    assert.equal(s.currentAddr, expectedNext, `Address mismatch after ${instr}`);
  }

  // Verify exact machine code bytes at 2000..2013
  const expectedBytes = [
    0x21, 0x00, 0x25, // 2000: LXI H,2500
    0x0e, 0x00,       // 2003: MVI C,00
    0x7e,             // 2005: MOV A,M
    0x23,             // 2006: INX H
    0x86,             // 2007: ADD M
    0xd2, 0x0c, 0x20, // 2008: JNC 200C
    0x0c,             // 200B: INR C
    0x32, 0x03, 0x25, // 200C: STA 2503
    0x79,             // 200F: MOV A,C
    0x32, 0x04, 0x25, // 2010: STA 2504
    0x76,             // 2013: HLT
  ];
  expectedBytes.forEach((b, off) => {
    assert.equal(s.memory[0x2000 + off], b, `Byte mismatch at 0x${(0x2000 + off).toString(16)}`);
  });

  // Case 1: WITHOUT CARRY (23H + 15H = 38H, Carry = 00H)
  s = handleTrainerKey(s, 'Escape');
  s = typeString(s, 'M2500');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, '23');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, '15');
  s = handleTrainerKey(s, 'Enter');

  s = typeString(s, 'G2000.');
  s = clearFlashMessage(s);
  assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');
  assert.equal(s.registers.PC, 0x2014);
  assert.equal(s.registers.F & 0x01, 0); // CY = 0
  assert.equal(s.memory[0x2503], 0x38);
  assert.equal(s.memory[0x2504], 0x00);

  // Verify on LCD via M2503
  s = typeString(s, 'M2503');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line1, '2503:38-');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line2, '2504:00-');

  // Case 2: WITH CARRY (F5H + 23H = 118H -> Sum = 18H, Carry = 01H)
  s = typeString(s, 'M2500');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, 'F5');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, '23');
  s = handleTrainerKey(s, 'Enter');

  s = typeString(s, 'G2000.');
  s = clearFlashMessage(s);
  assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');
  assert.equal(s.registers.F & 0x01, 1); // CY = 1
  assert.equal(s.memory[0x2503], 0x18);
  assert.equal(s.memory[0x2504], 0x01);

  s = typeString(s, 'M2503');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line1, '2503:18-');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line2, '2504:01-');

  // Case 3: Boundary WITH CARRY (FFH + 01H = 100H -> Sum = 00H, Carry = 01H)
  s = typeString(s, 'M2500');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, 'FF');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, '01');
  s = handleTrainerKey(s, 'Enter');

  s = typeString(s, 'G2000.');
  s = clearFlashMessage(s);
  assert.equal(s.memory[0x2503], 0x00);
  assert.equal(s.memory[0x2504], 0x01);
});

test('Regression: Enter M2500 / M2501 / G2000 directly after Power OFF -> ON without pressing 1 first', () => {
  let s = makeBootState();
  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  for (const instr of ['LDA 2500', 'MOV B,A', 'LDA 2501', 'STA 2500', 'MOV A,B', 'STA 2501', 'HLT']) {
    s = typeString(s, instr);
    s = handleTrainerKey(s, 'Enter');
  }

  // Power OFF then ON -> lands on BOOT screen
  s = togglePower(s);
  s = togglePower(s);
  assert.equal(s.mode, 'BOOT');

  // Directly type M2500 + Enter without pressing 1 first
  s = typeString(s, 'M2500');
  assert.equal(s.mode, 'MEM_ADDR');
  assert.equal(getLcdView(s).line2, 'M2500');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.mode, 'MEM_ENTRY');
  assert.equal(getLcdView(s).line1, '2500:00-');

  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, 'M2501');
  s = handleTrainerKey(s, 'Enter');
  s = handleTrainerKey(s, '2');
  s = handleTrainerKey(s, 'Enter');

  // Execute G2000.
  s = typeString(s, 'G2000');
  s = handleTrainerKey(s, '.');
  s = clearFlashMessage(s);
  assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');

  // Power OFF then ON again -> directly type M2500 and M2501 to verify swapped result
  s = togglePower(s);
  s = togglePower(s);
  assert.equal(s.mode, 'BOOT');

  s = typeString(s, 'M2500');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line1, '2500:02-');

  s = typeString(s, 'M2501');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line1, '2501:01-');
});

test('Step 13 FINAL ACCEPTANCE TEST: Complete end-to-end physical trainer workflow & UI render', () => {
  // Verify full React hardware board UI tree renders cleanly without runtime errors
  const html = reactDomServer.renderToString(reactMod.createElement(appMod.App));
  assert.match(html, /Advanced 8085 Microprocessor Trainer/);
  assert.match(html, /MARS/);
  assert.match(html, /M8085AH/);
  assert.match(html, /VI\/ACCESS/);
  assert.match(html, /RESET/);
  assert.match(html, /data-testid="lcd-display"/);

  // 1. Switch ON the trainer (power cycle OFF -> ON to test cold start)
  let s = makeBootState();
  s = togglePower(s);
  assert.equal(s.isPowerOn, false);
  s = togglePower(s);
  assert.equal(s.isPowerOn, true);
  assert.equal(s.mode, 'BOOT');
  assert.equal(getLcdView(s).line1, '8085 LCD Trainer KIT');
  assert.equal(getLcdView(s).line2, 'M850X ');
  assert.deepEqual(getLcdView(s).cursorPos, { row: 1, col: 6 });

  // 2. Press 1
  s = handleTrainerKey(s, '1');
  assert.equal(s.mode, 'MODE_MENU');
  assert.equal(getLcdView(s).line1, 'A:ASSEMBLE MODE');
  assert.equal(getLcdView(s).line2, 'C:DISASSEMBLE MODE');

  // 3. Select Assemble Mode by pressing A
  s = handleTrainerKey(s, 'A');
  assert.equal(s.mode, 'ASM_ADDR');

  // 4. Enter starting address 2000
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.mode, 'ASM_ENTRY');
  assert.equal(s.currentAddr, 0x2000);

  // 5-11. Enter complete SWAP program & verify exact auto-incremented addresses
  const swapEntries = [
    ['LDA 2500', 0x2003],
    ['MOV B,A', 0x2004],
    ['LDA 2501', 0x2007],
    ['STA 2500', 0x200a],
    ['MOV A,B', 0x200b],
    ['STA 2501', 0x200e],
    ['HLT', 0x200f],
  ];
  for (const [instr, expectedNext] of swapEntries) {
    s = typeString(s, instr);
    s = handleTrainerKey(s, 'Enter');
    assert.equal(s.currentAddr, expectedNext);
    assert.match(getLcdView(s).line1, new RegExp(`^${expectedNext.toString(16).toUpperCase().padStart(4, '0')} `));
  }

  // 12. Switch OFF and ON (program must remain in RAM)
  s = togglePower(s);
  assert.equal(s.isPowerOn, false);
  s = togglePower(s);
  assert.equal(s.isPowerOn, true);
  assert.equal(s.mode, 'BOOT');
  s = handleTrainerKey(s, '1');

  // 13. Enter M2500 and store 1 -> 01
  s = typeString(s, 'M2500');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line1, '2500:00-');
  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.memory[0x2500], 0x01);

  // 14. Enter M2501 and store 2 -> 02
  s = typeString(s, 'M2501');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line1, '2501:00-');
  s = handleTrainerKey(s, '2');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.memory[0x2501], 0x02);

  // Verify BEFORE EXECUTION state
  assert.equal(s.memory[0x2500], 0x01);
  assert.equal(s.memory[0x2501], 0x02);

  // 15. Enter G2000 and press DOT (.)
  s = typeString(s, 'G2000');
  s = handleTrainerKey(s, '.');
  assert.equal(getLcdView(s).line1, 'EXECUTING...');
  s = clearFlashMessage(s);
  assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');
  assert.equal(s.registers.halted, true);

  // 16. Switch OFF and ON again, press 1, verify M2500 = 02 and M2501 = 01
  s = togglePower(s);
  s = togglePower(s);
  s = handleTrainerKey(s, '1');

  s = typeString(s, 'M2500');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line1, '2500:02-');

  s = typeString(s, 'M2501');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line1, '2501:01-');

  assert.equal(s.memory[0x2500], 0x02);
  assert.equal(s.memory[0x2501], 0x01);
});

test('Step 12 Lowercase input support across modes, assembly, memory, and execution', () => {
  let s = makeBootState();
  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'a');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  for (const instr of ['lda 2500', 'mov b,a', 'lda 2501', 'sta 2500', 'mov a,b', 'sta 2501', 'hlt']) {
    s = typeString(s, instr);
    s = handleTrainerKey(s, 'Enter');
  }
  s = handleTrainerKey(s, 'Escape');
  s = typeString(s, 'm2500');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, '0a');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, '0f');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, 'g2000.');
  s = clearFlashMessage(s);
  assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');
  assert.equal(s.memory[0x2500], 0x0f);
  assert.equal(s.memory[0x2501], 0x0a);
});

test('Step 11 Diagnostics: STEP one instruction at a time, RUN to HLT, Execution History, and Reset Clear', () => {
  let s = makeBootState();
  s = handleTrainerKey(s, '1');

  // Assemble Swap program at 2000 and set 2500=01, 2501=02
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  for (const instr of ['LDA 2500', 'MOV B,A', 'LDA 2501', 'STA 2500', 'MOV A,B', 'STA 2501', 'HLT']) {
    s = typeString(s, instr);
    s = handleTrainerKey(s, 'Enter');
  }
  s = handleTrainerKey(s, 'Escape');
  s = typeString(s, 'M2500');
  s = handleTrainerKey(s, 'Enter');
  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'Enter');
  s = handleTrainerKey(s, '2');
  s = handleTrainerKey(s, 'Enter');

  // Step 1: LDA 2500 -> A=01, PC=2003
  s = stepTrainerInstruction(s);
  assert.equal(s.registers.PC, 0x2003);
  assert.equal(s.registers.A, 0x01);
  assert.equal(s.registers.halted, false);
  assert.equal(s.executionHistory.length, 1);
  assert.equal(s.executionHistory[0].mnemonic, 'LDA 2500');
  assert.equal(getLcdView(s).line1, 'STEP:LDA 2500');

  // Step 2: MOV B,A -> B=01, PC=2004
  s = stepTrainerInstruction(s);
  assert.equal(s.registers.PC, 0x2004);
  assert.equal(s.registers.B, 0x01);
  assert.equal(s.executionHistory.length, 2);

  // Continue via RUN until HLT -> completes remaining 5 instructions
  s = runTrainerProgram(s);
  s = clearFlashMessage(s);
  assert.equal(s.registers.halted, true);
  assert.equal(s.registers.PC, 0x200f);
  assert.equal(s.memory[0x2500], 0x02);
  assert.equal(s.memory[0x2501], 0x01);
  assert.equal(s.executionHistory.length, 7);
  assert.equal(s.executionHistory[6].mnemonic, 'HLT');
  assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');

  // Rewind PC without clearing memory
  s = resetProgramCounter(s);
  assert.equal(s.registers.PC, 0x2000);
  assert.equal(s.executionHistory.length, 0);
  assert.equal(s.memory[0x2500], 0x02);

  // Explicit Diagnostics Reset/Clear wipes program, RAM, and trace
  s = clearAllProgramAndMemory(s);
  assert.equal(s.memory[0x2000], 0x00);
  assert.equal(s.memory[0x2500], 0x00);
  assert.equal(s.memory[0x2501], 0x00);
  assert.equal(getLcdView(s).line1, 'RAM CLEARED!');
});

test('Step 10 Disassemble Mode: D -> 2000 -> inspect full assembled Swap program from shared RAM', () => {
  let s = makeBootState();
  s = handleTrainerKey(s, '1');

  // Assemble Swap program at 2000..200E
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  for (const instr of ['LDA 2500', 'MOV B,A', 'LDA 2501', 'STA 2500', 'MOV A,B', 'STA 2501', 'HLT']) {
    s = typeString(s, instr);
    s = handleTrainerKey(s, 'Enter');
  }

  // Return to Mode Menu, select C, enter 2000
  s = handleTrainerKey(s, 'Escape');
  assert.equal(s.mode, 'MODE_MENU');
  s = handleTrainerKey(s, 'C');
  assert.equal(s.mode, 'DISASM_ADDR');
  assert.equal(getLcdView(s).line1, 'DISASM ADDR:');
  assert.equal(getLcdView(s).line2, '');
  s = typeString(s, '2000');
  assert.equal(getLcdView(s).line2, '2000');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.mode, 'DISASM_VIEW');

  const expectedDisasm = [
    { addr: 0x2000, line1: '2000:LDA 2500', line2: 'OP:3A 00 25' },
    { addr: 0x2003, line1: '2003:MOV B,A', line2: 'OP:47' },
    { addr: 0x2004, line1: '2004:LDA 2501', line2: 'OP:3A 01 25' },
    { addr: 0x2007, line1: '2007:STA 2500', line2: 'OP:32 00 25' },
    { addr: 0x200a, line1: '200A:MOV A,B', line2: 'OP:78' },
    { addr: 0x200b, line1: '200B:STA 2501', line2: 'OP:32 01 25' },
    { addr: 0x200e, line1: '200E:HLT', line2: 'OP:76' },
  ];

  for (let i = 0; i < expectedDisasm.length; i++) {
    const exp = expectedDisasm[i];
    assert.equal(s.currentAddr, exp.addr);
    assert.equal(getLcdView(s).line1, exp.line1);
    assert.equal(getLcdView(s).line2, exp.line2);
    if (i < expectedDisasm.length - 1) {
      s = handleTrainerKey(s, 'Enter');
    }
  }

  // Step backward to 200B
  s = handleTrainerKey(s, 'ArrowUp');
  assert.equal(s.currentAddr, 0x200b);
  assert.equal(getLcdView(s).line1, '200B:STA 2501');

  // Press C in DISASM_VIEW to jump to another address
  s = handleTrainerKey(s, 'C');
  assert.equal(s.mode, 'DISASM_ADDR');
});

test('Step 9 Full 8085 Engine: Data Transfer, Arithmetic, Logical, Flags, Branches, Stack & Unsupported Errors', () => {
  let s = makeBootState();
  s = handleTrainerKey(s, '1');

  // 1) Test arithmetic, logical, data transfer, LHLD/SHLD, loop (JNZ), subroutine (CALL/RET), PUSH/POP
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');

  // Loop sum: 0 + 3 + 3 + 3 + 3 = 12 (0x0C), stored via SHLD, reloaded via LHLD, pushed/popped via stack
  const prog = [
    'LXI SP,3000', // 2000 (3)
    'MVI C,04',    // 2003 (2)
    'MVI A,00',    // 2005 (2)
    'ADI 03',      // 2007 (2) <- loop target
    'DCR C',       // 2009 (1)
    'JNZ 2007',    // 200A (3)
    'MOV L,A',     // 200D (1) -> L=0C
    'MVI H,12',    // 200E (2) -> HL=120C
    'SHLD 2600',   // 2010 (3) -> [2600]=0C, [2601]=12
    'LXI H,0000',  // 2013 (3)
    'LHLD 2600',   // 2016 (3) -> HL=120C
    'PUSH H',      // 2019 (1)
    'POP D',       // 201A (1) -> DE=120C
    'CALL 2030',   // 201B (3)
    'NOP',         // 201E (1)
    'HLT',         // 201F (1)
  ];
  for (const instr of prog) {
    s = typeString(s, instr);
    s = handleTrainerKey(s, 'Enter');
  }

  // Subroutine at 2030: CMA then ADI 01 then RET (0x0C -> ~0x0C=0xF3 -> +1=0xF4)
  s = handleTrainerKey(s, 'Escape');
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2030');
  s = handleTrainerKey(s, 'Enter');
  for (const instr of ['CMA', 'ADI 01', 'RET']) {
    s = typeString(s, instr);
    s = handleTrainerKey(s, 'Enter');
  }

  // Execute G2000.
  s = handleTrainerKey(s, 'Escape');
  s = typeString(s, 'G2000');
  s = handleTrainerKey(s, '.');
  s = clearFlashMessage(s);

  assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');
  assert.equal(s.lastExecError, null);
  assert.equal(s.registers.A, 0xf4);
  assert.equal(s.registers.D, 0x12);
  assert.equal(s.registers.E, 0x0c);
  assert.equal(s.registers.H, 0x12);
  assert.equal(s.registers.L, 0x0c);
  assert.equal(s.registers.SP, 0x3000);
  assert.equal(s.memory[0x2600], 0x0c);
  assert.equal(s.memory[0x2601], 0x12);

  // Verify REG_VIEW displays all 3 pages (A/BC/DE/HL, PC/SP/F, S Z A P C flags)
  s = handleTrainerKey(s, 'R');
  assert.equal(s.mode, 'REG_VIEW');
  assert.equal(getLcdView(s).line1, 'A:F4 BC:0000');
  assert.equal(getLcdView(s).line2, 'DE:120C HL:120C');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line1, 'PC:2020 SP:3000');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line1, 'FLAGS: S Z A P C');
  assert.match(getLcdView(s).line2, /^BITS:\s+1 0 0 0 0$/); // S=1 (0xF4), Z=0, AC=0, P=0 (5 ones), CY=0

  // 2) Test logical + flag behaviors directly (ANI sets AC=1, ADI sets AC=1 on half-carry, SUI sets CY=1)
  s = handleTrainerKey(s, 'Escape');
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2100');
  s = handleTrainerKey(s, 'Enter');
  for (const instr of ['MVI A,0F', 'ADI 01', 'ANI FF', 'SUI 20', 'HLT']) {
    s = typeString(s, instr);
    s = handleTrainerKey(s, 'Enter');
  }
  s = handleTrainerKey(s, 'Escape');
  s = typeString(s, 'G2100');
  s = handleTrainerKey(s, '.');
  s = clearFlashMessage(s);
  assert.equal(s.registers.A, 0xf0); // 0x10 - 0x20 = 0xF0
  assert.equal((s.registers.F & 0x01) !== 0, true); // CY=1
  assert.equal((s.registers.F & 0x80) !== 0, true); // S=1
  assert.equal((s.registers.F & 0x10) !== 0, true); // AC=1 (0x0 - 0x0 -> no borrow from bit 4)

  // 3) Unsupported instruction error in Assemble Mode (IN / OUT / RIM)
  s = handleTrainerKey(s, 'Escape');
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2200');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, 'OUT 01');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.currentAddr, 0x2200);
  assert.equal(getLcdView(s).line2, 'ERR:UNSUPP OUT');

  // 4) Unsupported raw opcode in RAM during Execution (e.g. 0xD3 OUT at 2300)
  s = handleTrainerKey(s, 'Escape');
  s = typeString(s, 'M2300');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, 'D3');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, '01');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, 'G2300');
  s = handleTrainerKey(s, '.');
  s = clearFlashMessage(s);
  assert.equal(getLcdView(s).line1, 'UNSUPPORTED INST');
  assert.equal(getLcdView(s).line2, '2300:OUT 01 (D3)');
  assert.equal(s.registers.PC, 0x2300);
});

test('Step 8 Verify Result: inspect M2500 (=02) and M2501 (=01) on LCD after swap execution', () => {
  let s = makeBootState();
  s = handleTrainerKey(s, '1');

  // Assemble SWAP program at 2000..200E
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  for (const instr of ['LDA 2500', 'MOV B,A', 'LDA 2501', 'STA 2500', 'MOV A,B', 'STA 2501', 'HLT']) {
    s = typeString(s, instr);
    s = handleTrainerKey(s, 'Enter');
  }

  // Enter M2500 = 01, M2501 = 02
  s = handleTrainerKey(s, 'Escape');
  s = typeString(s, 'M2500');
  s = handleTrainerKey(s, 'Enter');
  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, 'M2501');
  s = handleTrainerKey(s, 'Enter');
  s = handleTrainerKey(s, '2');
  s = handleTrainerKey(s, 'Enter');

  // Execute G2000.
  s = typeString(s, 'G2000');
  s = handleTrainerKey(s, '.');
  s = clearFlashMessage(s);
  assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');

  // Step 8: Inspect M2500 directly from GO_RESULT -> must display 2500:02-
  s = typeString(s, 'M2500');
  s = handleTrainerKey(s, 'Enter');
  const lcd2500 = getLcdView(s);
  assert.equal(lcd2500.line1, '2500:02-');
  assert.equal(computeVisibleLcdRow(lcd2500.line1, 0).visible, '2500:02-        ');

  // Inspect M2501 -> must display 2501:01-
  s = typeString(s, 'M2501');
  s = handleTrainerKey(s, 'Enter');
  const lcd2501 = getLcdView(s);
  assert.equal(lcd2501.line1, '2501:01-');
  assert.equal(computeVisibleLcdRow(lcd2501.line1, 0).visible, '2501:01-        ');
});

test('Step 7 Program Execution: G2000 + DOT (.) and ENTER -> EXECUTING... -> PROGRAM HALTED', () => {
  let s = makeBootState();
  s = handleTrainerKey(s, '1');

  // Assemble Swap program at 2000..200E
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  for (const instr of ['LDA 2500', 'MOV B,A', 'LDA 2501', 'STA 2500', 'MOV A,B', 'STA 2501', 'HLT']) {
    s = typeString(s, instr);
    s = handleTrainerKey(s, 'Enter');
  }

  // Enter initial values 01 at 2500 and 02 at 2501
  s = handleTrainerKey(s, 'Escape');
  s = typeString(s, 'M2500');
  s = handleTrainerKey(s, 'Enter');
  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'Enter');
  s = handleTrainerKey(s, '2');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.memory[0x2500], 0x01);
  assert.equal(s.memory[0x2501], 0x02);

  // Directly from MEM_ENTRY, type G -> shows live PC (0000) & byte (00), then typing 2000 updates live to G2000 : 3A
  s = typeString(s, 'G');
  assert.equal(s.mode, 'GO_ADDR');
  assert.equal(getLcdView(s).line1, 'G0000 : 00');
  assert.equal(getLcdView(s).line2, '');
  assert.deepEqual(getLcdView(s).cursorPos, { row: 1, col: 0 });

  s = typeString(s, '2000');
  assert.equal(getLcdView(s).line1, 'G2000 : 3A');
  assert.equal(getLcdView(s).line2, '2000');
  assert.deepEqual(getLcdView(s).cursorPos, { row: 1, col: 4 });

  // Pressing ENTER in GO_ADDR must NOT execute (only '.' executes)
  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.mode, 'GO_ADDR');
  assert.equal(getLcdView(s).line1, 'G2000 : 3A');

  s = handleTrainerKey(s, '.');
  assert.equal(s.mode, 'GO_RESULT');
  assert.equal(getLcdView(s).line1, 'EXECUTING...');
  assert.equal(getLcdView(s).line2, 'PC:2000');

  // After short EXECUTING... status finishes -> PROGRAM HALTED
  s = clearFlashMessage(s);
  assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');
  assert.equal(getLcdView(s).line2, 'PC:200F  A:01');
  assert.equal(s.registers.PC, 0x200f);
  assert.equal(s.registers.A, 0x01);
  assert.equal(s.registers.B, 0x01);
  assert.equal(s.registers.halted, true);
  assert.equal(s.memory[0x2500], 0x02);
  assert.equal(s.memory[0x2501], 0x01);

  // Run again with DOT (.) -> swaps back (01, 02)
  s = typeString(s, 'G2000');
  s = handleTrainerKey(s, '.');
  s = clearFlashMessage(s);
  assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');
  assert.equal(s.memory[0x2500], 0x01);
  assert.equal(s.memory[0x2501], 0x02);
});

test('Step 6 Memory Entry Mode: M2500 -> 1 (01), M2501 -> 2 (02), 64KB RAM & Power-Cycle Retention', () => {
  let s = makeBootState();
  s = handleTrainerKey(s, '1');

  // Assemble Swap program at 2000..200E
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  for (const instr of ['LDA 2500', 'MOV B,A', 'LDA 2501', 'STA 2500', 'MOV A,B', 'STA 2501', 'HLT']) {
    s = typeString(s, instr);
    s = handleTrainerKey(s, 'Enter');
  }

  // Power OFF and ON again -> program at 2000..200E must be retained
  s = togglePower(s);
  assert.equal(s.isPowerOn, false);
  s = togglePower(s);
  assert.equal(s.isPowerOn, true);
  assert.equal(s.memory[0x2000], 0x3a);
  assert.equal(s.memory[0x200e], 0x76);

  // Press 1 -> Mode Menu -> type M2500 + Enter
  s = handleTrainerKey(s, '1');
  s = typeString(s, 'M2500');
  assert.equal(s.mode, 'MEM_ADDR');
  assert.equal(getLcdView(s).line2, 'M2500');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.mode, 'MEM_ENTRY');
  assert.equal(getLcdView(s).line1, '2500:00-');

  // Enter short numeric '1' + Enter -> Row 1 keeps '2500:00-1', Row 2 shows '2501:00-'
  s = handleTrainerKey(s, '1');
  assert.equal(getLcdView(s).line1, '2500:00-1');
  assert.equal(getLcdView(s).line2, '');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.memory[0x2500], 0x01);
  assert.equal(getLcdView(s).line1, '2500:00-1');
  assert.equal(getLcdView(s).line2, '2501:00-');
  assert.deepEqual(getLcdView(s).cursorPos, { row: 1, col: 8 });

  // Enter '2' directly on Row 2 -> matches photo '2500:00-1' / '2501:00-2_'
  s = handleTrainerKey(s, '2');
  assert.equal(getLcdView(s).line2, '2501:00-2');
  assert.deepEqual(getLcdView(s).cursorPos, { row: 1, col: 9 });
  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.memory[0x2500], 0x01);
  assert.equal(s.memory[0x2501], 0x02);

  // Type M2501 + Enter explicitly from MEM_ENTRY -> 2501:02-
  s = typeString(s, 'M2501');
  assert.equal(s.mode, 'MEM_ADDR');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.mode, 'MEM_ENTRY');
  assert.equal(getLcdView(s).line1, '2501:02-');

  // Read & edit arbitrary 64KB address (e.g., FFFE = 0xAB, 3050 = 0x0C)
  assert.equal(s.memory.length, 65536);
  s = typeString(s, 'MFFFE');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, 'AB');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.memory[0xfffe], 0xab);

  // Verify reading back 2500 and 2501 shows stored values
  s = typeString(s, 'M2500');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line1, '2500:01-');
  s = handleTrainerKey(s, 'ArrowDown');
  assert.equal(getLcdView(s).line1, '2501:02-');
});

test('Step 4 Assemble Mode: 2000 -> LDA + SPACE inserts 0- -> 2500 -> auto-increments -> Backspace & Error Guard', () => {
  let s = makeBootState();
  s = handleTrainerKey(s, '1'); // Mode Menu
  s = handleTrainerKey(s, 'A'); // Assemble Mode -> request start addr
  assert.equal(s.mode, 'ASM_ADDR');
  assert.equal(getLcdView(s).line1, 'RAM ADR: ');
  assert.equal(getLcdView(s).line2, '');
  assert.deepEqual(getLcdView(s).cursorPos, { row: 0, col: 9 });

  // Enter 2000 + Enter
  s = typeString(s, '2000');
  assert.equal(getLcdView(s).line1, 'RAM ADR: 2000');
  assert.deepEqual(getLcdView(s).cursorPos, { row: 0, col: 13 });
  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.mode, 'ASM_ENTRY');
  assert.equal(s.currentAddr, 0x2000);
  assert.equal(getLcdView(s).line1, '2000 ');
  assert.deepEqual(getLcdView(s).cursorPos, { row: 0, col: 5 });

  // Type LDA then SPACE -> auto-inserts "0-"
  s = typeString(s, 'LDA');
  assert.equal(getLcdView(s).line1, '2000 LDA');
  s = handleTrainerKey(s, ' ');
  assert.equal(getLcdView(s).line1, '2000 LDA 0-');
  assert.deepEqual(getLcdView(s).cursorPos, { row: 0, col: 11 });

  // Enter 2500 -> "2000 LDA 0-2500"
  s = typeString(s, '2500');
  assert.equal(getLcdView(s).line1, '2000 LDA 0-2500');
  assert.deepEqual(getLcdView(s).cursorPos, { row: 0, col: 15 });

  // Press ENTER -> stores [3A, 00, 25], advances to 2003
  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.currentAddr, 0x2003);
  assert.equal(s.memory[0x2000], 0x3a);
  assert.equal(s.memory[0x2001], 0x00);
  assert.equal(s.memory[0x2002], 0x25);
  assert.equal(getLcdView(s).line1, '2003 ');
  assert.equal(getLcdView(s).line2, '');

  // Enter MOV B,A -> advances to 2004
  s = typeString(s, 'MOV B,A');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.currentAddr, 0x2004);
  assert.equal(s.memory[0x2003], 0x47);

  // Test Backspace correction before ENTER
  s = typeString(s, 'MOV A,Z');
  s = handleTrainerKey(s, 'Enter');
  // Invalid operand: must NOT advance address, keeps inputBuffer, displays error
  assert.equal(s.currentAddr, 0x2004);
  assert.match(getLcdView(s).line2, /^ERR:/);
  assert.equal(getLcdView(s).line1, '2004 MOV A,Z');

  // Correct mistake using Backspace -> 'MOV A,B'
  s = handleTrainerKey(s, 'Backspace');
  assert.equal(getLcdView(s).line1, '2004 MOV A,');
  s = handleTrainerKey(s, 'B');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.currentAddr, 0x2005);
  assert.equal(s.memory[0x2004], 0x78);

  // Also check automatic "0-" insertion on SPACE for LXI H, LDA, STA, LHLD, SHLD and NOT for MOV/MVI/ADI
  const checkSpaceInsertion = (typed, expectedLine1, finishAddr, expectedBytes) => {
    let st = makeBootState();
    st = handleTrainerKey(st, '1');
    st = handleTrainerKey(st, 'A');
    st = typeString(st, '2000');
    st = handleTrainerKey(st, 'Enter');
    st = typeString(st, typed);
    st = handleTrainerKey(st, ' ');
    assert.equal(getLcdView(st).line1, `2000 ${expectedLine1}`);
    if (finishAddr && expectedBytes) {
      st = typeString(st, finishAddr);
      st = handleTrainerKey(st, 'Enter');
      expectedBytes.forEach((b, i) => assert.equal(st.memory[0x2000 + i], b));
    }
  };

  checkSpaceInsertion('LXI H', 'LXI H 0-', '2500', [0x21, 0x00, 0x25]);
  checkSpaceInsertion('LXI B', 'LXI B 0-', '1111', [0x01, 0x11, 0x11]);
  checkSpaceInsertion('LXI SP', 'LXI SP 0-', '3000', [0x31, 0x00, 0x30]);
  checkSpaceInsertion('LDA', 'LDA 0-', '2500', [0x3a, 0x00, 0x25]);
  checkSpaceInsertion('STA', 'STA 0-', '2501', [0x32, 0x01, 0x25]);
  checkSpaceInsertion('LHLD', 'LHLD 0-', '2500', [0x2a, 0x00, 0x25]);
  checkSpaceInsertion('SHLD', 'SHLD 0-', '2500', [0x22, 0x00, 0x25]);
  checkSpaceInsertion('LXI', 'LXI ');
  checkSpaceInsertion('MOV B', 'MOV B ');
  checkSpaceInsertion('MVI A', 'MVI A ');
  checkSpaceInsertion('ADI', 'ADI ');
  checkSpaceInsertion('ADD', 'ADD ');

  // Also check comma + plain notation vs 0- notation in assembler
  assert.deepEqual(assembleInstruction('LDA 2500').bytes, [0x3a, 0x00, 0x25]);
  assert.deepEqual(assembleInstruction('LDA 0-2500').bytes, [0x3a, 0x00, 0x25]);
  assert.deepEqual(assembleInstruction('STA 0-2501').bytes, [0x32, 0x01, 0x25]);
  assert.deepEqual(assembleInstruction('LXI H,2500').bytes, [0x21, 0x00, 0x25]);
  assert.deepEqual(assembleInstruction('LXI H,0-2500').bytes, [0x21, 0x00, 0x25]);
  assert.deepEqual(assembleInstruction('MOV B,A').bytes, [0x47]);
  assert.deepEqual(assembleInstruction('MOV B A').bytes, [0x47]);
});

test('Step 5 Complete SWAP TWO NUMBERS program: exact addresses, little-endian bytes, and HLD->HLT correction', () => {
  let s = makeBootState();
  s = handleTrainerKey(s, '1');

  // Store test values at 2500 and 2501
  s = handleTrainerKey(s, 'M');
  s = typeString(s, '2500');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, '27');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, '89');
  s = handleTrainerKey(s, 'Enter');

  // Enter Assemble Mode at 2000
  s = handleTrainerKey(s, 'Escape');
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');

  const expectedFlow = [
    { input: 'LDA 2500', expectedLcd: '2000 LDA 0-2500', nextAddr: 0x2003 },
    { input: 'MOV B,A', expectedLcd: '2003 MOV B,A', nextAddr: 0x2004 },
    { input: 'LDA 2501', expectedLcd: '2004 LDA 0-2501', nextAddr: 0x2007 },
    { input: 'STA 2500', expectedLcd: '2007 STA 0-2500', nextAddr: 0x200a },
    { input: 'MOV A,B', expectedLcd: '200A MOV A,B', nextAddr: 0x200b },
    { input: 'STA 2501', expectedLcd: '200B STA 0-2501', nextAddr: 0x200e },
    { input: 'HLT', expectedLcd: '200E HLT', nextAddr: 0x200f },
  ];

  for (const step of expectedFlow) {
    s = typeString(s, step.input);
    assert.equal(getLcdView(s).line1, step.expectedLcd);
    s = handleTrainerKey(s, 'Enter');
    assert.equal(s.currentAddr, step.nextAddr);
  }
  assert.equal(getLcdView(s).line1, '200F ');
  assert.equal(getLcdView(s).line2, '');

  // Verify exact 15 little-endian machine code bytes at 2000..200E
  const expectedBytes = [
    0x3a, 0x00, 0x25, // 2000: LDA 2500
    0x47,             // 2003: MOV B,A
    0x3a, 0x01, 0x25, // 2004: LDA 2501
    0x32, 0x00, 0x25, // 2007: STA 2500
    0x78,             // 200A: MOV A,B
    0x32, 0x01, 0x25, // 200B: STA 2501
    0x76,             // 200E: HLT
  ];
  expectedBytes.forEach((byte, offset) => {
    assert.equal(s.memory[0x2000 + offset], byte, `Mismatch at 0x${(0x2000 + offset).toString(16)}`);
  });

  // Also test typing HLD typo at 200E: offers correction notice and stores valid HLT (0x76)
  s = handleTrainerKey(s, 'ArrowUp');
  assert.equal(s.currentAddr, 0x200e);
  s = typeString(s, 'HLD');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.currentAddr, 0x200f);
  assert.equal(s.memory[0x200e], 0x76);
  assert.equal(s.sourceLines[0x200e], 'HLT');
  assert.equal(getLcdView(s).line2, 'HLD->HLT 200E:76');

  // Execute from 2000 using DOT (.) and verify swap
  s = handleTrainerKey(s, 'Escape');
  s = handleTrainerKey(s, 'G');
  s = handleTrainerKey(s, '.');
  assert.equal(s.mode, 'GO_RESULT');
  assert.equal(s.memory[0x2500], 0x89);
  assert.equal(s.memory[0x2501], 0x27);
});

test('Step 3 sequence: Power ON -> Press 1 -> Mode Menu -> Disassemble Mode', () => {
  let s = makeBootState();
  assert.equal(s.mode, 'BOOT');
  assert.equal(getLcdView(s).line1, '8085 LCD Trainer KIT');
  assert.equal(getLcdView(s).line2, 'M850X ');
  assert.deepEqual(getLcdView(s).cursorPos, { row: 1, col: 6 });

  s = handleTrainerKey(s, '1');
  assert.equal(s.mode, 'MODE_MENU');
  assert.equal(getLcdView(s).line1, 'A:ASSEMBLE MODE');
  assert.equal(getLcdView(s).line2, 'C:DISASSEMBLE MODE');

  // Assemble at 2000
  s = handleTrainerKey(s, 'A');
  assert.equal(getLcdView(s).line1, 'RAM ADR: ');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  for (const instr of ['LXI H,2500', 'MOV A,M', 'HLT']) {
    s = typeString(s, instr);
    s = handleTrainerKey(s, 'Enter');
  }

  // Disassemble from 2000 using C
  s = handleTrainerKey(s, 'Escape');
  s = handleTrainerKey(s, 'C');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.mode, 'DISASM_VIEW');
  assert.equal(getLcdView(s).line1, '2000:LXI H,2500');
  assert.equal(getLcdView(s).line2, 'OP:21 00 25');

  s = handleTrainerKey(s, 'Enter');
  assert.equal(s.currentAddr, 0x2003);
  assert.equal(getLcdView(s).line1, '2003:MOV A,M');
  s = handleTrainerKey(s, 'ArrowUp');
  assert.equal(s.currentAddr, 0x2000);
});

test('Disassembler decodes raw bytes and LCD scrolling handles >16 chars', () => {
  const mem = createBlankMemory();
  mem[0x3000] = 0x3a;
  mem[0x3001] = 0x00;
  mem[0x3002] = 0x25;
  assert.deepEqual(disassemble8085(mem, 0x3000), {
    addr: 0x3000,
    mnemonic: 'LDA 2500',
    bytes: [0x3a, 0x00, 0x25],
    length: 3,
  });

  const longDisasm = computeVisibleLcdRow('D:DISASSEMBLE MODE', 5);
  assert.equal(longDisasm.visible, 'DISASSEMBLE MODE');
  assert.equal(longDisasm.hasLeft, true);
});

test('Power OFF/ON, RESET, VI/ACCESS, and Explicit Clear Memory', () => {
  let s = makeBootState();
  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'M');
  s = typeString(s, '2500');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, '55');
  s = handleTrainerKey(s, 'Enter');

  s = togglePower(s);
  assert.equal(s.isPowerOn, false);
  assert.deepEqual(getLcdView(s), { line1: '', line2: '', cursorPos: null });

  s = togglePower(s);
  assert.equal(s.isPowerOn, true);
  assert.equal(s.mode, 'BOOT');
  assert.equal(s.memory[0x2500], 0x55);

  s = pressAccessButton(s);
  assert.equal(s.mode, 'MODE_MENU');
  s = pressResetButton(s);
  assert.equal(s.mode, 'BOOT');
  assert.equal(s.memory[0x2500], 0x55);

  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'X');
  s = handleTrainerKey(s, 'Y');
  assert.equal(s.memory[0x2500], 0);
});

test.after(async () => {
  await vite.close();
});
