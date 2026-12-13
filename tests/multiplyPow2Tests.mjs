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
const practiceMod = await vite.ssrLoadModule('/src/simulator/practiceSetup.ts');

const { createBlankMemory, formatHex2, formatHex4 } = memMod;
const { assembleInstruction } = asmMod;
const { disassemble8085 } = disMod;
const { createInitialRegisters, stepCpu8085 } = cpuMod;
const { getFlagsDecoded } = regMod;
const { createInitialTrainerState, getLcdView } = stateMod;
const { clearFlashMessage, handleTrainerKey, stepTrainerInstruction, togglePower } = cmdMod;
const { analyzePracticeSetup } = practiceMod;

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

function storeByte(state, addrHex, val) {
  let s = handleTrainerKey(state, 'M');
  s = typeString(s, addrHex);
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, formatHex2(val));
  s = handleTrainerKey(s, 'Enter');
  return handleTrainerKey(s, 'Escape');
}

function runPow2Program(lines, num, exp, startHex = '2000', numHex = '2050', expHex = '2051') {
  let s = makeBootState();
  s = assembleLines(s, startHex, lines);

  s = togglePower(s);
  s = togglePower(s);
  assert.equal(s.mode, 'BOOT');

  s = storeByte(s, numHex, num);
  s = storeByte(s, expHex, exp);

  s = handleTrainerKey(s, 'G');
  s = typeString(s, startHex);
  s = handleTrainerKey(s, '.');
  assert.equal(s.flashMessage?.line1, 'EXECUTING...');
  s = clearFlashMessage(s);
  assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');
  assert.equal(s.registers.halted, true);
  return s;
}

const REFERENCE_POW2_PROGRAM = [
  'LDA 2050H',
  'MOV L,A',
  'MVI H,00H',
  'LDA 2051H',
  'MOV C,A',
  'MOV A,C',
  'ORA A',
  'JZ 2014H',
  'DAD H',
  'DCR C',
  'JMP 200AH',
  'SHLD 3000H',
  'HLT',
];

const POW2_VECTORS = [
  { num: 0x05, exp: 0x00, expected: 0x0005 },
  { num: 0x05, exp: 0x01, expected: 0x000a },
  { num: 0x05, exp: 0x02, expected: 0x0014 },
  { num: 0x05, exp: 0x03, expected: 0x0028 },
  { num: 0x0a, exp: 0x03, expected: 0x0050 },
  { num: 0x10, exp: 0x04, expected: 0x0100 },
  { num: 0xff, exp: 0x01, expected: 0x01fe },
  { num: 0xff, exp: 0x08, expected: 0xff00 },
  { num: 0x00, exp: 0x08, expected: 0x0000 },
];

test('Section 7: Required instructions and DAD H 16-bit doubling + carry behavior work accurately', () => {
  const instrs = [
    ['LDA 2050H', [0x3a, 0x50, 0x20], 'LDA 2050'],
    ['STA 3000H', [0x32, 0x00, 0x30], 'STA 3000'],
    ['LXI H,0001H', [0x21, 0x01, 0x00], 'LXI H,0001'],
    ['MVI H,00H', [0x26, 0x00], 'MVI H,00'],
    ['MOV L,A', [0x6f], 'MOV L,A'],
    ['ADD A', [0x87], 'ADD A'],
    ['ADC A', [0x8f], 'ADC A'],
    ['DAD H', [0x29], 'DAD H'],
    ['INR A', [0x3c], 'INR A'],
    ['DCR C', [0x0d], 'DCR C'],
    ['INX H', [0x23], 'INX H'],
    ['DCX B', [0x0b], 'DCX B'],
    ['ORA A', [0xb7], 'ORA A'],
    ['RAL', [0x17], 'RAL'],
    ['RLC', [0x07], 'RLC'],
    ['RAR', [0x1f], 'RAR'],
    ['RRC', [0x0f], 'RRC'],
    ['JMP 200AH', [0xc3, 0x0a, 0x20], 'JMP 200A'],
    ['JZ 2014H', [0xca, 0x14, 0x20], 'JZ 2014'],
    ['JNZ 200AH', [0xc2, 0x0a, 0x20], 'JNZ 200A'],
    ['JC 2014H', [0xda, 0x14, 0x20], 'JC 2014'],
    ['JNC 2014H', [0xd2, 0x14, 0x20], 'JNC 2014'],
    ['SHLD 3000H', [0x22, 0x00, 0x30], 'SHLD 3000'],
    ['HLT', [0x76], 'HLT'],
  ];

  const mem = createBlankMemory();
  for (const [asm, bytes, mnem] of instrs) {
    const res = assembleInstruction(asm);
    assert.equal(res.ok, true);
    assert.deepEqual(res.bytes, bytes);
    res.bytes.forEach((b, i) => {
      mem[0x1000 + i] = b;
    });
    const dis = disassemble8085(mem, 0x1000);
    assert.equal(dis.length, bytes.length);
    assert.equal(dis.mnemonic, mnem);
  }

  // Verify DAD H doubles HL and affects CY only
  mem.set([0x29], 0x2000); // DAD H
  let r = createInitialRegisters(0x2000);
  r.H = 0x40; r.L = 0x05; r.F = 0xd6; // S=1, Z=1, AC=1, P=1, CY=0
  let step = stepCpu8085(r, mem);
  assert.equal(((step.regs.H << 8) | step.regs.L), 0x800a);
  assert.deepEqual(getFlagsDecoded(step.regs.F), { S: 1, Z: 1, AC: 1, P: 1, CY: 0 });

  r.H = 0x80; r.L = 0x01; r.F = 0x02;
  step = stepCpu8085(r, mem);
  assert.equal(((step.regs.H << 8) | step.regs.L), 0x0002);
  assert.equal(getFlagsDecoded(step.regs.F).CY, 1);
});

test('Section 3, 5 & 6: Reference DAD H program LCD entry, 0- prefix, exact machine code, disasm, and all 9 test vectors', () => {
  const steps = [
    ['2000', 'LDA', ' 0-', '2050', [0x3a, 0x50, 0x20], '2003', 'LDA 2050'],
    ['2003', 'MOV L,A', null, null, [0x6f], '2004', 'MOV L,A'],
    ['2004', 'MVI H,00H', null, null, [0x26, 0x00], '2006', 'MVI H,00'],
    ['2006', 'LDA', ' 0-', '2051', [0x3a, 0x51, 0x20], '2009', 'LDA 2051'],
    ['2009', 'MOV C,A', null, null, [0x4f], '200A', 'MOV C,A'],
    ['200A', 'MOV A,C', null, null, [0x79], '200B', 'MOV A,C'],
    ['200B', 'ORA A', null, null, [0xb7], '200C', 'ORA A'],
    ['200C', 'JZ', ' 0-', '2014', [0xca, 0x14, 0x20], '200F', 'JZ 2014'],
    ['200F', 'DAD H', null, null, [0x29], '2010', 'DAD H'],
    ['2010', 'DCR C', null, null, [0x0d], '2011', 'DCR C'],
    ['2011', 'JMP', ' 0-', '200A', [0xc3, 0x0a, 0x20], '2014', 'JMP 200A'],
    ['2014', 'SHLD', ' 0-', '3000', [0x22, 0x00, 0x30], '2017', 'SHLD 3000'],
    ['2017', 'HLT', null, null, [0x76], '2018', 'HLT'],
  ];

  let s = makeBootState();
  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');

  for (const [addrHex, head, suffix, tail, bytes, nextHex] of steps) {
    assert.equal(formatHex4(s.currentAddr), addrHex);
    s = typeString(s, head);
    if (suffix !== null) {
      s = handleTrainerKey(s, ' ');
      assert.equal(s.inputBuffer, `${head}${suffix}`);
      s = typeString(s, tail);
    }
    s = handleTrainerKey(s, 'Enter');
    assert.equal(formatHex4(s.currentAddr), nextHex);
    const start = parseInt(addrHex, 16);
    assert.deepEqual(Array.from(s.memory.slice(start, start + bytes.length)), bytes);
  }

  assert.deepEqual(Array.from(s.memory.slice(0x2000, 0x2018)), [
    0x3a, 0x50, 0x20,
    0x6f,
    0x26, 0x00,
    0x3a, 0x51, 0x20,
    0x4f,
    0x79,
    0xb7,
    0xca, 0x14, 0x20,
    0x29,
    0x0d,
    0xc3, 0x0a, 0x20,
    0x22, 0x00, 0x30,
    0x76,
  ]);

  // Verify disassembler output
  s = handleTrainerKey(s, 'Escape');
  s = handleTrainerKey(s, 'C');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  for (const [addrHex, , , , , , expectedMnem] of steps) {
    assert.equal(getLcdView(s).line1, `${addrHex}:${expectedMnem}`);
    s = handleTrainerKey(s, 'Enter');
  }

  // Execute across all 9 test vectors & inspect M3000/M3001
  for (const vec of POW2_VECTORS) {
    const runState = runPow2Program(REFERENCE_POW2_PROGRAM, vec.num, vec.exp);
    const expLo = vec.expected & 0xff;
    const expHi = (vec.expected >> 8) & 0xff;
    assert.equal(runState.memory[0x3000], expLo);
    assert.equal(runState.memory[0x3001], expHi);

    let m = handleTrainerKey(runState, 'M');
    m = typeString(m, '3000');
    m = handleTrainerKey(m, 'Enter');
    assert.equal(getLcdView(m).line1, `3000:${formatHex2(expLo)}-`);
    m = handleTrainerKey(m, 'Enter');
    assert.equal(getLcdView(m).line2, `3001:${formatHex2(expHi)}-`);
  }
});

test('Section 2 Methods 1-4: ADD+ADC doubling, RAL carry-safe shifting, and 2^n repeated addition', () => {
  // Method 2: ADD + ADC repeated doubling (E = low, D = high)
  const methodAddAdc = [
    'LDA 2050H', // 2000 (3)
    'MOV E,A',   // 2003 (1)
    'MVI D,00H', // 2004 (2)
    'LDA 2051H', // 2006 (3)
    'MOV C,A',   // 2009 (1)
    'MOV A,C',   // 200A (1) -> loop @ 200A
    'ORA A',     // 200B (1)
    'JZ 2019H',  // 200C (3)
    'MOV A,E',   // 200F (1)
    'ADD A',     // 2010 (1) -> double low, bit7 -> CY
    'MOV E,A',   // 2011 (1)
    'MOV A,D',   // 2012 (1)
    'ADC A',     // 2013 (1) -> double high + CY
    'MOV D,A',   // 2014 (1)
    'DCR C',     // 2015 (1)
    'JMP 200AH', // 2016 (3)
    'MOV A,E',   // 2019 (1)
    'STA 3000H', // 201A (3)
    'MOV A,D',   // 201D (1)
    'STA 3001H', // 201E (3)
    'HLT',       // 2021 (1)
  ];

  // Method 3: Shift-based multiplication using explicit ORA A (CY=0) + RAL on E and RAL on D
  const methodShiftRal = [
    'LDA 2050H', // 2000 (3)
    'MOV E,A',   // 2003 (1)
    'MVI D,00H', // 2004 (2)
    'LDA 2051H', // 2006 (3)
    'MOV C,A',   // 2009 (1)
    'MOV A,C',   // 200A (1) -> loop @ 200A
    'ORA A',     // 200B (1) -> checks C==0 AND clears CY=0 before RAL!
    'JZ 2019H',  // 200C (3)
    'MOV A,E',   // 200F (1)
    'RAL',       // 2010 (1) -> shifts 0 into LSB (since CY=0), old bit7 -> CY
    'MOV E,A',   // 2011 (1)
    'MOV A,D',   // 2012 (1)
    'RAL',       // 2013 (1) -> shifts old low bit7 into high bit0!
    'MOV D,A',   // 2014 (1)
    'DCR C',     // 2015 (1)
    'JMP 200AH', // 2016 (3)
    'MOV A,E',   // 2019 (1)
    'STA 3000H', // 201A (3)
    'MOV A,D',   // 201D (1)
    'STA 3001H', // 201E (3)
    'HLT',       // 2021 (1)
  ];

  // Method 4: Repeated addition: build K = 2^n in BC (via DAD H), then add DE to HL K times!
  const methodRepeatedAddition = [
    // Phase 1: compute K = 2^n in HL
    'LXI H,0001H', // 2000 (3) -> K = 1
    'LDA 2051H',   // 2003 (3) -> n
    'MOV C,A',     // 2006 (1)
    'MOV A,C',     // 2007 (1) -> pow loop @ 2007
    'ORA A',       // 2008 (1)
    'JZ 2011H',    // 2009 (3)
    'DAD H',       // 200C (1)
    'DCR C',       // 200D (1)
    'JMP 2007H',   // 200E (3)
    // Phase 2: BC = K, DE = 00 || Number, HL = 0000
    'MOV B,H',     // 2011 (1)
    'MOV C,L',     // 2012 (1)
    'LDA 2050H',   // 2013 (3)
    'MOV E,A',     // 2016 (1)
    'MVI D,00H',   // 2017 (2)
    'LXI H,0000H', // 2019 (3)
    'MOV A,B',     // 201C (1) -> add loop @ 201C
    'ORA C',       // 201D (1)
    'JZ 2025H',    // 201E (3)
    'DAD D',       // 2021 (1)
    'DCX B',       // 2022 (1)
    'JMP 201CH',   // 2023 (3)
    'SHLD 3000H',  // 2026 (3) -> wait check JZ target: 2023 + 3 = 2026 -> fix below!
  ];
  methodRepeatedAddition[17] = 'JZ 2026H';
  methodRepeatedAddition[21] = 'SHLD 3000H';
  methodRepeatedAddition.push('HLT');

  const methods = [
    ['Method 2 (ADD + ADC doubling)', methodAddAdc],
    ['Method 3 (Shift RAL with CY=0)', methodShiftRal],
    ['Method 4 (Repeated addition 2^n times)', methodRepeatedAddition],
  ];

  for (const [label, lines] of methods) {
    for (const vec of POW2_VECTORS) {
      const s = runPow2Program(lines, vec.num, vec.exp);
      assert.equal(s.memory[0x3000], vec.expected & 0xff, `${label} lo mismatch`);
      assert.equal(s.memory[0x3001], (vec.expected >> 8) & 0xff, `${label} hi mismatch`);
    }
  }
});

test('Section 1: Unsupported exponent error handling (n > 8) via Practice Setup & assembly guard', () => {
  // Practice Setup checks exponent range 00H-08H without blocking valid hex RAM
  const s = makeBootState();
  s.memory[0x2050] = 0x05;
  s.memory[0x2051] = 0x09; // unsupported for 16-bit 2^n

  const badAnalysis = analyzePracticeSetup(
    {
      programStartHex: '2000',
      inputStartHex: '2050',
      countInput: '2',
      resultStartHex: '3000',
      outputCountInput: '2',
      validateExponentRange: true,
    },
    s.memory,
    s.sourceLines
  );
  assert.equal(badAnalysis.overlaps.some((w) => w.kind === 'UNSUPPORTED_EXPONENT'), true);

  s.memory[0x2051] = 0x08; // valid max exponent
  const okAnalysis = analyzePracticeSetup(
    {
      programStartHex: '2000',
      inputStartHex: '2050',
      countInput: '2',
      resultStartHex: '3000',
      outputCountInput: '2',
      validateExponentRange: true,
    },
    s.memory,
    s.sourceLines
  );
  assert.equal(okAnalysis.overlaps.some((w) => w.kind === 'UNSUPPORTED_EXPONENT'), false);

  // Real 8085 assembly guard rejecting n >= 09H (sets 3002H = EEH instead of silently truncating)
  const guardedProgram = [
    'LDA 2051H',   // 2000 (3)
    'CPI 09H',     // 2003 (2) -> CY=1 iff n <= 8
    'JNC 201FH',   // 2005 (3) -> n > 8 error handler
    'MOV C,A',     // 2008 (1)
    'LDA 2050H',   // 2009 (3)
    'MOV L,A',     // 200C (1)
    'MVI H,00H',   // 200D (2)
    'MOV A,C',     // 200F (1) -> loop @ 200F
    'ORA A',       // 2010 (1)
    'JZ 2019H',    // 2011 (3)
    'DAD H',       // 2014 (1)
    'DCR C',       // 2015 (1)
    'JMP 200FH',   // 2016 (3)
    'SHLD 3000H',  // 2019 (3)
    'MVI A,00H',   // 201C (2) -> valid status = 00
    'STA 3002H',   // 201E (3) -> wait: 201C + 2 = 201E + 3 = 2021 + 1 = 2022 -> adjust JNC!
  ];
  void guardedProgram;

  const guardedFixed = [
    'LDA 2051H',   // 2000 (3)
    'CPI 09H',     // 2003 (2)
    'JNC 2022H',   // 2005 (3) -> error handler @ 2022H
    'MOV C,A',     // 2008 (1)
    'LDA 2050H',   // 2009 (3)
    'MOV L,A',     // 200C (1)
    'MVI H,00H',   // 200D (2)
    'MOV A,C',     // 200F (1)
    'ORA A',       // 2010 (1)
    'JZ 2019H',    // 2011 (3)
    'DAD H',       // 2014 (1)
    'DCR C',       // 2015 (1)
    'JMP 200FH',   // 2016 (3)
    'SHLD 3000H',  // 2019 (3)
    'MVI A,00H',   // 201C (2)
    'STA 3002H',   // 201E (3)
    'HLT',         // 2021 (1)
    'MVI A,EEH',   // 2022 (2) -> unsupported exponent error
    'STA 3002H',   // 2024 (3)
    'HLT',         // 2027 (1)
  ];

  const badRun = runPow2Program(guardedFixed, 0x05, 0x09);
  assert.equal(badRun.memory[0x3002], 0xee);
  assert.equal(badRun.memory[0x3000], 0x00);

  const okRun = runPow2Program(guardedFixed, 0x05, 0x03);
  assert.equal(okRun.memory[0x3000], 0x28);
  assert.equal(okRun.memory[0x3001], 0x00);
  assert.equal(okRun.memory[0x3002], 0x00);
});

test('Section 4 & 8: Custom memory locations and STEP mode doubling trace', () => {
  const customCases = [
    { progHex: '1500', numHex: '2500', expHex: '2501', outHex: '3500', num: 0xff, exp: 0x08, expected: 0xff00 },
    { progHex: '2400', numHex: '4000', expHex: '4100', outHex: '5000', num: 0x0a, exp: 0x03, expected: 0x0050 },
    { progHex: '0700', numHex: 'F100', expHex: 'F200', outHex: 'FFE0', num: 0x10, exp: 0x04, expected: 0x0100 },
  ];

  for (const cfg of customCases) {
    const pAddr = parseInt(cfg.progHex, 16);
    const outAddr = parseInt(cfg.outHex, 16);
    // +0: LDA num(3), +3: MOV L,A(1), +4: MVI H,00(2), +6: LDA exp(3), +9: MOV C,A(1),
    // +10: MOV A,C(1), +11: ORA A(1), +12: JZ p+20(3), +15: DAD H(1), +16: DCR C(1), +17: JMP p+10(3),
    // +20: SHLD out(3), +23: HLT(1)
    const lines = [
      `LDA ${cfg.numHex}H`,
      'MOV L,A',
      'MVI H,00H',
      `LDA ${cfg.expHex}H`,
      'MOV C,A',
      'MOV A,C',
      'ORA A',
      `JZ ${formatHex4(pAddr + 20)}H`,
      'DAD H',
      'DCR C',
      `JMP ${formatHex4(pAddr + 10)}H`,
      `SHLD ${cfg.outHex}H`,
      'HLT',
    ];
    const s = runPow2Program(lines, cfg.num, cfg.exp, cfg.progHex, cfg.numHex, cfg.expHex);
    assert.equal(s.memory[outAddr], cfg.expected & 0xff);
    assert.equal(s.memory[outAddr + 1], (cfg.expected >> 8) & 0xff);
    assert.equal(s.memory[0x3000], 0x00);
  }

  // STEP trace on 05H * 2^3 -> 0005 -> 000A -> 0014 -> 0028
  let s = makeBootState();
  s = assembleLines(s, '2000', REFERENCE_POW2_PROGRAM);
  s = storeByte(s, '2050', 0x05);
  s = storeByte(s, '2051', 0x03);

  while (!s.registers.halted) {
    s = stepTrainerInstruction(s);
  }
  const dadValues = s.executionHistory
    .filter((e) => e.opcode === 0x29)
    .map((e) => e.afterHL);
  assert.deepEqual(dadValues, [0x000a, 0x0014, 0x0028]);
  assert.equal(s.memory[0x3000], 0x28);
  assert.equal(s.memory[0x3001], 0x00);
});

test.after(async () => {
  await vite.close();
});
