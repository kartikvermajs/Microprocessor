import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'silent',
});

const memMod = await vite.ssrLoadModule('/src/emulator/memory.ts');
const asmMod = await vite.ssrLoadModule('/src/emulator/assembler.ts');
const disMod = await vite.ssrLoadModule('/src/emulator/disassembler.ts');
const cpuMod = await vite.ssrLoadModule('/src/emulator/cpu8085.ts');
const regMod = await vite.ssrLoadModule('/src/emulator/registers.ts');
const stateMod = await vite.ssrLoadModule('/src/simulator/trainerState.ts');
const cmdMod = await vite.ssrLoadModule('/src/simulator/commandProcessor.ts');

const { createBlankMemory, formatHex2, formatHex4 } = memMod;
const { assembleInstruction } = asmMod;
const { disassemble8085 } = disMod;
const { createInitialRegisters, stepCpu8085 } = cpuMod;
const { getFlagsDecoded } = regMod;
const { createInitialTrainerState, getLcdView } = stateMod;
const { clearFlashMessage, handleTrainerKey, stepTrainerInstruction, togglePower } = cmdMod;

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

function assembleLines(state, startHex, lines) {
  let s = handleTrainerKey(state, '1');
  s = handleTrainerKey(s, 'A');
  s = typeString(s, startHex);
  s = handleTrainerKey(s, 'Enter');
  for (const line of lines) {
    s = typeString(s, line);
    s = handleTrainerKey(s, 'Enter');
    assert.ok(
      !s.asmStatus || !s.asmStatus.startsWith('ERR:'),
      `Failed assembling "${line}": ${s.asmStatus}`
    );
  }
  return handleTrainerKey(s, 'Escape');
}

function runProgramWithInput(lines, inputVal, startHex = '2000', inHex = '2050') {
  let s = makeBootState();
  s = assembleLines(s, startHex, lines);

  // Full workflow: Power OFF -> ON retains assembled program
  s = togglePower(s);
  s = togglePower(s);
  assert.equal(s.mode, 'BOOT');

  // Store input byte via Mxxxx
  s = handleTrainerKey(s, 'M');
  s = typeString(s, inHex);
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, formatHex2(inputVal));
  s = handleTrainerKey(s, 'Enter');

  // Execute via G<start> + '.'
  s = handleTrainerKey(s, 'G');
  s = typeString(s, startHex);
  s = handleTrainerKey(s, '.');
  assert.equal(s.flashMessage?.line1, 'EXECUTING...');
  s = clearFlashMessage(s);
  assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');
  assert.equal(s.registers.halted, true);
  return s;
}

const VALIDATION_VECTORS = [
  { input: 0x00, ones: 0xff, twos: 0x00 },
  { input: 0x01, ones: 0xfe, twos: 0xff },
  { input: 0x05, ones: 0xfa, twos: 0xfb },
  { input: 0x0a, ones: 0xf5, twos: 0xf6 },
  { input: 0x55, ones: 0xaa, twos: 0xab },
  { input: 0x7f, ones: 0x80, twos: 0x81 },
  { input: 0x80, ones: 0x7f, twos: 0x80 },
  { input: 0xff, ones: 0x00, twos: 0x01 },
];

test('Section 4: Required instructions encode, disassemble, and implement exact 8085 flag semantics', () => {
  const instrCases = [
    ['LDA 2050H', [0x3a, 0x50, 0x20], 'LDA 2050'],
    ['STA 2051H', [0x32, 0x51, 0x20], 'STA 2051'],
    ['MOV B,A', [0x47], 'MOV B,A'],
    ['MVI A,FFH', [0x3e, 0xff], 'MVI A,FF'],
    ['LXI H,2050H', [0x21, 0x50, 0x20], 'LXI H,2050'],
    ['CMA', [0x2f], 'CMA'],
    ['INR A', [0x3c], 'INR A'],
    ['DCR B', [0x05], 'DCR B'],
    ['XRA B', [0xa8], 'XRA B'],
    ['XRI FFH', [0xee, 0xff], 'XRI FF'],
    ['ORA B', [0xb0], 'ORA B'],
    ['ORI 0FH', [0xf6, 0x0f], 'ORI 0F'],
    ['ANA B', [0xa0], 'ANA B'],
    ['ANI F0H', [0xe6, 0xf0], 'ANI F0'],
    ['ADD B', [0x80], 'ADD B'],
    ['ADC B', [0x88], 'ADC B'],
    ['SUB M', [0x96], 'SUB M'],
    ['SBB B', [0x98], 'SBB B'],
    ['SUI 01H', [0xd6, 0x01], 'SUI 01'],
    ['SBI 01H', [0xde, 0x01], 'SBI 01'],
    ['HLT', [0x76], 'HLT'],
  ];

  const mem = createBlankMemory();
  for (const [asm, bytes, mnem] of instrCases) {
    const res = assembleInstruction(asm);
    assert.equal(res.ok, true, `Assembly failed for ${asm}: ${res.error}`);
    assert.deepEqual(res.bytes, bytes);
    bytes.forEach((b, i) => {
      mem[0x1000 + i] = b;
    });
    const dis = disassemble8085(mem, 0x1000);
    assert.equal(dis.length, bytes.length);
    assert.equal(dis.mnemonic, mnem);
  }

  // Flag rule 1: CMA must NOT modify ANY flag
  mem.set([0x2f], 0x2000); // CMA
  let r = createInitialRegisters(0x2000);
  r.A = 0x55;
  r.F = 0xd7; // S=1, Z=1, AC=1, P=1, CY=1
  let step = stepCpu8085(r, mem);
  assert.equal(step.regs.A, 0xaa);
  assert.equal(step.regs.F, 0xd7);

  r = createInitialRegisters(0x2000);
  r.A = 0x00;
  r.F = 0x02; // all flags 0
  step = stepCpu8085(r, mem);
  assert.equal(step.regs.A, 0xff);
  assert.equal(step.regs.F, 0x02);

  // Flag rule 2: INR updates S, Z, AC, P and preserves CY
  mem.set([0x3c], 0x2000); // INR A
  r = createInitialRegisters(0x2000);
  r.A = 0xff;
  r.F = 0x03; // CY = 1 preserved
  step = stepCpu8085(r, mem);
  assert.equal(step.regs.A, 0x00);
  let fl = getFlagsDecoded(step.regs.F);
  assert.deepEqual(fl, { S: 0, Z: 1, AC: 1, P: 1, CY: 1 });

  r = createInitialRegisters(0x2000);
  r.A = 0x7f;
  r.F = 0x02; // CY = 0 preserved
  step = stepCpu8085(r, mem);
  assert.equal(step.regs.A, 0x80);
  fl = getFlagsDecoded(step.regs.F);
  assert.deepEqual(fl, { S: 1, Z: 0, AC: 1, P: 0, CY: 0 });

  // Flag rule 3: XOR (XRI / XRA) updates S, Z, P and clears CY and AC
  mem.set([0xee, 0xff], 0x2000); // XRI FFH
  r = createInitialRegisters(0x2000);
  r.A = 0xff;
  r.F = 0xd7; // S=1, Z=1, AC=1, P=1, CY=1
  step = stepCpu8085(r, mem);
  assert.equal(step.regs.A, 0x00);
  fl = getFlagsDecoded(step.regs.F);
  assert.deepEqual(fl, { S: 0, Z: 1, AC: 0, P: 1, CY: 0 });

  // Flag rule 4: ORA/ORI clear CY & AC; ANA/ANI clear CY & set AC
  mem.set([0xf6, 0x00, 0xe6, 0xff], 0x2000);
  r = createInitialRegisters(0x2000);
  r.A = 0x81;
  r.F = 0x13; // CY=1, AC=1
  step = stepCpu8085(r, mem); // ORI 00
  assert.deepEqual(getFlagsDecoded(step.regs.F), { S: 1, Z: 0, AC: 0, P: 1, CY: 0 });
  step = stepCpu8085(step.regs, mem); // ANI FF
  assert.deepEqual(getFlagsDecoded(step.regs.F), { S: 1, Z: 0, AC: 1, P: 1, CY: 0 });

  // Flag rule 5: SUB 00H - 05H -> FBH with borrow CY=1; 00H - 00H -> 00H with CY=0
  mem.set([0x90], 0x2000); // SUB B
  r = createInitialRegisters(0x2000);
  r.A = 0x00;
  r.B = 0x05;
  step = stepCpu8085(r, mem);
  assert.equal(step.regs.A, 0xfb);
  assert.equal(getFlagsDecoded(step.regs.F).CY, 1);

  r = createInitialRegisters(0x2000);
  r.A = 0x00;
  r.B = 0x00;
  step = stepCpu8085(r, mem);
  assert.equal(step.regs.A, 0x00);
  assert.equal(getFlagsDecoded(step.regs.F).CY, 0);
  assert.equal(getFlagsDecoded(step.regs.F).Z, 1);
});

test('Section 5: Reference Programs A, B, C, D exact LCD entry with 0- prefix, machine code, and disassembly', () => {
  // Program A: 1's Complement Using CMA
  let s = makeBootState();
  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');

  s = typeString(s, 'LDA');
  s = handleTrainerKey(s, ' ');
  assert.equal(s.inputBuffer, 'LDA 0-');
  s = typeString(s, '2050');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(formatHex4(s.currentAddr), '2003');

  s = typeString(s, 'CMA');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(formatHex4(s.currentAddr), '2004');

  s = typeString(s, 'STA');
  s = handleTrainerKey(s, ' ');
  assert.equal(s.inputBuffer, 'STA 0-');
  s = typeString(s, '2051');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(formatHex4(s.currentAddr), '2007');

  s = typeString(s, 'HLT');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(formatHex4(s.currentAddr), '2008');

  assert.deepEqual(
    Array.from(s.memory.slice(0x2000, 0x2008)),
    [0x3a, 0x50, 0x20, 0x2f, 0x32, 0x51, 0x20, 0x76]
  );

  // Verify Disassemble Mode for Program A
  s = handleTrainerKey(s, 'Escape');
  s = handleTrainerKey(s, 'C');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line1, '2000:LDA 2050');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line1, '2003:CMA');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line1, '2004:STA 2051');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line1, '2007:HLT');

  // Program B: 2's Complement Using CMA and INR A
  s = makeBootState();
  s = assembleLines(s, '2000', ['LDA 2050H', 'CMA', 'INR A', 'STA 2051H', 'HLT']);
  assert.deepEqual(
    Array.from(s.memory.slice(0x2000, 0x2009)),
    [0x3a, 0x50, 0x20, 0x2f, 0x3c, 0x32, 0x51, 0x20, 0x76]
  );

  // Program C: 1's Complement Using XRI FFH
  s = makeBootState();
  s = assembleLines(s, '2000', ['LDA 2050H', 'XRI FFH', 'STA 2051H', 'HLT']);
  assert.deepEqual(
    Array.from(s.memory.slice(0x2000, 0x2009)),
    [0x3a, 0x50, 0x20, 0xee, 0xff, 0x32, 0x51, 0x20, 0x76]
  );

  // Program D: 2's Complement Using CMA + ADI 01H
  s = makeBootState();
  s = assembleLines(s, '2000', ['LDA 2050H', 'CMA', 'ADI 01H', 'STA 2051H', 'HLT']);
  assert.deepEqual(
    Array.from(s.memory.slice(0x2000, 0x200a)),
    [0x3a, 0x50, 0x20, 0x2f, 0xc6, 0x01, 0x32, 0x51, 0x20, 0x76]
  );
});

test("Section 2 & 7: All 4 1's complement methods execute accurately for all 8 validation inputs", () => {
  const onesMethods = [
    ['Method 1 (CMA)', ['LDA 2050H', 'CMA', 'STA 2051H', 'HLT']],
    ['Method 2 (XRI FFH)', ['LDA 2050H', 'XRI FFH', 'STA 2051H', 'HLT']],
    ['Method 3 (Register MOV + XRA)', ['LDA 2050H', 'MOV B,A', 'MVI A,FFH', 'XRA B', 'STA 2051H', 'HLT']],
    ['Method 4 (Subtraction FFH - N)', ['LXI H,2050H', 'MVI A,FFH', 'SUB M', 'STA 2051H', 'HLT']],
  ];

  for (const [label, lines] of onesMethods) {
    for (const vec of VALIDATION_VECTORS) {
      const s = runProgramWithInput(lines, vec.input);
      assert.equal(
        s.memory[0x2051],
        vec.ones,
        `${label}: input ${formatHex2(vec.input)} expected ${formatHex2(vec.ones)}, got ${formatHex2(s.memory[0x2051])}`
      );
      // Verify via M2051 LCD read
      let check = handleTrainerKey(s, 'M');
      check = typeString(check, '2051');
      check = handleTrainerKey(check, 'Enter');
      assert.equal(getLcdView(check).line1, `2051:${formatHex2(vec.ones)}-`);
    }
  }
});

test("Section 3 & 7: All 4 2's complement methods execute accurately for all 8 validation inputs", () => {
  const twosMethods = [
    ['Method 1 (CMA + INR A)', ['LDA 2050H', 'CMA', 'INR A', 'STA 2051H', 'HLT']],
    ['Method 2 (CMA + ADI 01H)', ['LDA 2050H', 'CMA', 'ADI 01H', 'STA 2051H', 'HLT']],
    ['Method 3 (Subtraction 00H - N)', ['LXI H,2050H', 'MVI A,00H', 'SUB M', 'STA 2051H', 'HLT']],
    ['Method 4 (XRI FFH + INR A)', ['LDA 2050H', 'XRI FFH', 'INR A', 'STA 2051H', 'HLT']],
  ];

  for (const [label, lines] of twosMethods) {
    for (const vec of VALIDATION_VECTORS) {
      const s = runProgramWithInput(lines, vec.input);
      assert.equal(
        s.memory[0x2051],
        vec.twos,
        `${label}: input ${formatHex2(vec.input)} expected ${formatHex2(vec.twos)}, got ${formatHex2(s.memory[0x2051])}`
      );
    }
  }
});

test("Section 1 & 9: Combined 1's & 2's complement program and STEP execution diagnostics", () => {
  const combinedProgram = ['LDA 2050H', 'CMA', 'STA 2051H', 'INR A', 'STA 2052H', 'HLT'];

  for (const vec of VALIDATION_VECTORS) {
    const s = runProgramWithInput(combinedProgram, vec.input);
    assert.equal(s.memory[0x2051], vec.ones);
    assert.equal(s.memory[0x2052], vec.twos);
  }

  // Verify STEP mode traces every instruction accurately
  let stepState = makeBootState();
  stepState = assembleLines(stepState, '2000', combinedProgram);
  stepState = handleTrainerKey(stepState, 'M');
  stepState = typeString(stepState, '2050');
  stepState = handleTrainerKey(stepState, 'Enter');
  stepState = typeString(stepState, '55');
  stepState = handleTrainerKey(stepState, 'Enter');

  stepState = stepTrainerInstruction(stepState); // LDA 2050 -> A=55
  assert.equal(stepState.registers.A, 0x55);
  stepState = stepTrainerInstruction(stepState); // CMA -> A=AA
  assert.equal(stepState.registers.A, 0xaa);
  stepState = stepTrainerInstruction(stepState); // STA 2051 -> [2051]=AA
  assert.equal(stepState.memory[0x2051], 0xaa);
  stepState = stepTrainerInstruction(stepState); // INR A -> A=AB
  assert.equal(stepState.registers.A, 0xab);
  stepState = stepTrainerInstruction(stepState); // STA 2052 -> [2052]=AB
  assert.equal(stepState.memory[0x2052], 0xab);
  stepState = stepTrainerInstruction(stepState); // HLT
  assert.equal(stepState.registers.halted, true);
  assert.equal(stepState.executionHistory.length, 6);
});

test('Section 6: Custom memory locations work across 64KB space without hardcoded 2050H/2051H', () => {
  const customCases = [
    { prog: '1800', inHex: '2500', outHex: '2501', input: 0x0a, mode: 'ones', expected: 0xf5 },
    { prog: '3000', inHex: '4000', outHex: '5000', input: 0x55, mode: 'twos', expected: 0xab },
    { prog: '0500', inHex: 'F010', outHex: 'F020', input: 0xff, mode: 'twos', expected: 0x01 },
  ];

  for (const cfg of customCases) {
    const lines =
      cfg.mode === 'ones'
        ? [`LDA ${cfg.inHex}H`, 'CMA', `STA ${cfg.outHex}H`, 'HLT']
        : [`LDA ${cfg.inHex}H`, 'CMA', 'INR A', `STA ${cfg.outHex}H`, 'HLT'];

    const s = runProgramWithInput(lines, cfg.input, cfg.prog, cfg.inHex);
    const outAddr = parseInt(cfg.outHex, 16);
    assert.equal(s.memory[outAddr], cfg.expected);

    // Ensure default example addresses remained untouched
    assert.equal(s.memory[0x2050], 0x00);
    assert.equal(s.memory[0x2051], 0x00);

    // Verify M command reads custom output address on LCD
    let m = handleTrainerKey(s, 'M');
    m = typeString(m, cfg.outHex);
    m = handleTrainerKey(m, 'Enter');
    assert.equal(getLcdView(m).line1, `${cfg.outHex}:${formatHex2(cfg.expected)}-`);
  }
});

test.after(async () => {
  await vite.close();
});
