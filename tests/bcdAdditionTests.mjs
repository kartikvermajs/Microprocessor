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
const { analyzePracticeSetup, isValidPackedBcd } = practiceMod;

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

function runBcdProgram(lines, bcd1, bcd2, startHex = '2000', in1Hex = '2050', in2Hex = '2051') {
  let s = makeBootState();
  s = assembleLines(s, startHex, lines);

  s = togglePower(s);
  s = togglePower(s);
  assert.equal(s.mode, 'BOOT');

  s = storeByte(s, in1Hex, bcd1);
  s = storeByte(s, in2Hex, bcd2);

  s = handleTrainerKey(s, 'G');
  s = typeString(s, startHex);
  s = handleTrainerKey(s, '.');
  assert.equal(s.flashMessage?.line1, 'EXECUTING...');
  s = clearFlashMessage(s);
  assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');
  assert.equal(s.registers.halted, true);
  return s;
}

const REFERENCE_BCD_PROGRAM = [
  'LDA 2050H',
  'MOV B,A',
  'LDA 2051H',
  'ADD B',
  'DAA',
  'STA 3000H',
  'MVI A,00H',
  'JNC 2012H',
  'INR A',
  'STA 3001H',
  'HLT',
];

const BCD_TEST_VECTORS = [
  { a: 0x25, b: 0x37, lo: 0x62, cy: 0x00 },
  { a: 0x45, b: 0x55, lo: 0x00, cy: 0x01 },
  { a: 0x75, b: 0x68, lo: 0x43, cy: 0x01 },
  { a: 0x99, b: 0x99, lo: 0x98, cy: 0x01 },
  { a: 0x00, b: 0x00, lo: 0x00, cy: 0x00 },
  { a: 0x09, b: 0x01, lo: 0x10, cy: 0x00 },
  { a: 0x49, b: 0x51, lo: 0x00, cy: 0x01 },
  { a: 0x90, b: 0x09, lo: 0x99, cy: 0x00 },
  { a: 0x50, b: 0x50, lo: 0x00, cy: 0x01 },
  { a: 0x80, b: 0x80, lo: 0x60, cy: 0x01 },
];

test('Section 4 & 5: DAA=27H and all required instructions implement exact 8085 nibble/carry adjustment & flags', () => {
  const instrs = [
    ['LDA 2050H', [0x3a, 0x50, 0x20], 'LDA 2050'],
    ['STA 3000H', [0x32, 0x00, 0x30], 'STA 3000'],
    ['MOV B,A', [0x47], 'MOV B,A'],
    ['MVI A,00H', [0x3e, 0x00], 'MVI A,00'],
    ['LXI H,2050H', [0x21, 0x50, 0x20], 'LXI H,2050'],
    ['ADD B', [0x80], 'ADD B'],
    ['ADC B', [0x88], 'ADC B'],
    ['ADI 25H', [0xc6, 0x25], 'ADI 25'],
    ['ACI 01H', [0xce, 0x01], 'ACI 01'],
    ['DAA', [0x27], 'DAA'],
    ['INR A', [0x3c], 'INR A'],
    ['DCR B', [0x05], 'DCR B'],
    ['INX H', [0x23], 'INX H'],
    ['DCX H', [0x2b], 'DCX H'],
    ['CMP C', [0xb9], 'CMP C'],
    ['CPI 0AH', [0xfe, 0x0a], 'CPI 0A'],
    ['JC 2012H', [0xda, 0x12, 0x20], 'JC 2012'],
    ['JNC 2012H', [0xd2, 0x12, 0x20], 'JNC 2012'],
    ['JMP 2012H', [0xc3, 0x12, 0x20], 'JMP 2012'],
    ['JZ 2012H', [0xca, 0x12, 0x20], 'JZ 2012'],
    ['JNZ 2012H', [0xc2, 0x12, 0x20], 'JNZ 2012'],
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

  // Test low-nibble AC trigger without lo > 9 (e.g., 19 + 19 = 32 bin, AC=1 -> +06 -> 38 BCD)
  mem.set([0x80, 0x27], 0x2000); // ADD B; DAA
  let r = createInitialRegisters(0x2000);
  r.A = 0x19; r.B = 0x19;
  let step = stepCpu8085(r, mem); // ADD B -> A=32H, AC=1, CY=0
  assert.equal(step.regs.A, 0x32);
  assert.equal(getFlagsDecoded(step.regs.F).AC, 1);
  assert.equal(getFlagsDecoded(step.regs.F).CY, 0);
  step = stepCpu8085(step.regs, mem); // DAA -> 32H + 06H = 38H
  assert.equal(step.regs.A, 0x38);
  assert.equal(getFlagsDecoded(step.regs.F).CY, 0);

  // Test high-nibble CY trigger without hi > 9 (e.g., 99 + 99 = 32 bin, AC=1, CY=1 -> +66 -> 98 BCD, CY=1)
  r = createInitialRegisters(0x2000);
  r.A = 0x99; r.B = 0x99;
  step = stepCpu8085(r, mem); // ADD B -> A=32H, AC=1, CY=1
  assert.equal(step.regs.A, 0x32);
  step = stepCpu8085(step.regs, mem); // DAA -> 32H + 66H = 98H (1001_1000, odd parity -> P=0), CY=1, AC=0
  assert.equal(step.regs.A, 0x98);
  assert.deepEqual(getFlagsDecoded(step.regs.F), { S: 1, Z: 0, AC: 0, P: 0, CY: 1 });

  // Test 45 + 55 -> 9AH -> +66 -> 00H, Z=1, CY=1, AC=1, P=1
  r = createInitialRegisters(0x2000);
  r.A = 0x45; r.B = 0x55;
  step = stepCpu8085(r, mem); // ADD B -> 9AH
  assert.equal(step.regs.A, 0x9a);
  step = stepCpu8085(step.regs, mem); // DAA -> 00H
  assert.equal(step.regs.A, 0x00);
  assert.deepEqual(getFlagsDecoded(step.regs.F), { S: 0, Z: 1, AC: 1, P: 1, CY: 1 });
});

test('Section 3, 7 & 8: Reference BCD program LCD entry, exact machine code, disasm, and all 10 BCD vectors', () => {
  const steps = [
    ['2000', 'LDA', ' 0-', '2050', [0x3a, 0x50, 0x20], '2003', 'LDA 2050'],
    ['2003', 'MOV B,A', null, null, [0x47], '2004', 'MOV B,A'],
    ['2004', 'LDA', ' 0-', '2051', [0x3a, 0x51, 0x20], '2007', 'LDA 2051'],
    ['2007', 'ADD B', null, null, [0x80], '2008', 'ADD B'],
    ['2008', 'DAA', null, null, [0x27], '2009', 'DAA'],
    ['2009', 'STA', ' 0-', '3000', [0x32, 0x00, 0x30], '200C', 'STA 3000'],
    ['200C', 'MVI A,00H', null, null, [0x3e, 0x00], '200E', 'MVI A,00'],
    ['200E', 'JNC', ' 0-', '2012', [0xd2, 0x12, 0x20], '2011', 'JNC 2012'],
    ['2011', 'INR A', null, null, [0x3c], '2012', 'INR A'],
    ['2012', 'STA', ' 0-', '3001', [0x32, 0x01, 0x30], '2015', 'STA 3001'],
    ['2015', 'HLT', null, null, [0x76], '2016', 'HLT'],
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

  assert.deepEqual(Array.from(s.memory.slice(0x2000, 0x2016)), [
    0x3a, 0x50, 0x20,
    0x47,
    0x3a, 0x51, 0x20,
    0x80,
    0x27,
    0x32, 0x00, 0x30,
    0x3e, 0x00,
    0xd2, 0x12, 0x20,
    0x3c,
    0x32, 0x01, 0x30,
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

  // Execute across all 10 required BCD combinations & inspect M3000/M3001
  for (const vec of BCD_TEST_VECTORS) {
    const runState = runBcdProgram(REFERENCE_BCD_PROGRAM, vec.a, vec.b);
    assert.equal(runState.memory[0x3000], vec.lo);
    assert.equal(runState.memory[0x3001], vec.cy);

    let m = handleTrainerKey(runState, 'M');
    m = typeString(m, '3000');
    m = handleTrainerKey(m, 'Enter');
    assert.equal(getLcdView(m).line1, `3000:${formatHex2(vec.lo)}-`);
    m = handleTrainerKey(m, 'Enter');
    assert.equal(getLcdView(m).line2, `3001:${formatHex2(vec.cy)}-`);
  }
});

test('Section 2 Methods 1-5: Memory-indirect, register variants, immediate ADI+DAA, and multi-byte 4-digit BCD', () => {
  // Method 2: Memory-indirect HL pointer (LXI H, MOV A,M, INX H, ADD M, DAA, STA)
  const methodIndirect = [
    'LXI H,2050H', // 2000 (3)
    'MOV A,M',     // 2003 (1)
    'INX H',       // 2004 (1)
    'ADD M',       // 2005 (1)
    'DAA',         // 2006 (1)
    'STA 3000H',   // 2007 (3)
    'MVI A,00H',   // 200A (2)
    'ADC A',       // 200C (1) -> 00 or 01 from CY
    'STA 3001H',   // 200D (3)
    'HLT',         // 2010 (1)
  ];

  // Method 3: Register-based BCD addition using D & E
  const methodRegisters = [
    'LDA 2050H',
    'MOV D,A',
    'LDA 2051H',
    'MOV E,A',
    'MOV A,D',
    'ADD E',
    'DAA',
    'STA 3000H',
    'MVI A,00H',
    'ADC A',
    'STA 3001H',
    'HLT',
  ];

  for (const [label, lines] of [
    ['Method 2 (HL indirect + ADD M + DAA)', methodIndirect],
    ['Method 3 (Register D/E + DAA)', methodRegisters],
  ]) {
    for (const vec of BCD_TEST_VECTORS) {
      const s = runBcdProgram(lines, vec.a, vec.b);
      assert.equal(s.memory[0x3000], vec.lo, `${label} lo mismatch`);
      assert.equal(s.memory[0x3001], vec.cy, `${label} cy mismatch`);
    }
  }

  // Method 4: Immediate BCD addition using ADI + DAA (MVI A,75 + ADI 68 + DAA -> 43, CY=1)
  let s = makeBootState();
  s = assembleLines(s, '2000', [
    'MVI A,75H',
    'ADI 68H',
    'DAA',
    'STA 3000H',
    'MVI A,00H',
    'ADC A',
    'STA 3001H',
    'HLT',
  ]);
  s = handleTrainerKey(s, 'G');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, '.');
  s = clearFlashMessage(s);
  assert.equal(s.memory[0x3000], 0x43);
  assert.equal(s.memory[0x3001], 0x01);

  // Method 5: Extended 4-digit (2-byte) packed BCD addition: 5678 + 4322 = 1 0000
  // Num1 (LE BCD): 2050=78H, 2051=56H  |  Num2 (LE BCD): 2052=22H, 2053=43H
  // Out: 3000=00H, 3001=00H, 3002=01H (and test 1234 + 8765 = 0 9999 -> 99H, 99H, 00H)
  const multiByteBcd = [
    'LDA 2050H', // low1
    'MOV B,A',
    'LDA 2052H', // low2
    'ADD B',
    'DAA',
    'STA 3000H',
    'LDA 2051H', // hi1 (LDA, MOV, STA preserve CY)
    'MOV B,A',
    'LDA 2053H', // hi2
    'ADC B',
    'DAA',
    'STA 3001H',
    'MVI A,00H',
    'ADC A',
    'STA 3002H',
    'HLT',
  ];

  // Case A: 5678 + 4322 = 10000 -> 3000=00, 3001=00, 3002=01
  s = makeBootState();
  s = assembleLines(s, '2000', multiByteBcd);
  s = storeByte(s, '2050', 0x78);
  s = storeByte(s, '2051', 0x56);
  s = storeByte(s, '2052', 0x22);
  s = storeByte(s, '2053', 0x43);
  s = handleTrainerKey(s, 'G');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, '.');
  s = clearFlashMessage(s);
  assert.equal(s.memory[0x3000], 0x00);
  assert.equal(s.memory[0x3001], 0x00);
  assert.equal(s.memory[0x3002], 0x01);

  // Case B: 1234 + 8765 = 9999 -> 3000=99, 3001=99, 3002=00
  s = storeByte(s, '2050', 0x34);
  s = storeByte(s, '2051', 0x12);
  s = storeByte(s, '2052', 0x65);
  s = storeByte(s, '2053', 0x87);
  s = handleTrainerKey(s, 'G');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, '.');
  s = clearFlashMessage(s);
  assert.equal(s.memory[0x3000], 0x99);
  assert.equal(s.memory[0x3001], 0x99);
  assert.equal(s.memory[0x3002], 0x00);
});

test('Section 7: Invalid packed BCD inputs (nibbles A-F) are detected and reported without breaking hex operations', () => {
  // Helper validation across nibbles A-F vs 0-9
  assert.equal(isValidPackedBcd(0x00), true);
  assert.equal(isValidPackedBcd(0x25), true);
  assert.equal(isValidPackedBcd(0x99), true);
  assert.equal(isValidPackedBcd(0x0a), false);
  assert.equal(isValidPackedBcd(0x2f), false);
  assert.equal(isValidPackedBcd(0xa0), false);
  assert.equal(isValidPackedBcd(0xff), false);

  // Practice Setup with validateBcd enabled detects invalid BCD at custom or default locations
  const s = makeBootState();
  s.memory[0x2050] = 0x2a; // invalid low nibble A
  s.memory[0x2051] = 0x99; // valid
  const bcdAnalysis = analyzePracticeSetup(
    {
      programStartHex: '2000',
      inputStartHex: '2050',
      countInput: '2',
      resultStartHex: '3000',
      outputCountInput: '2',
      validateBcd: true,
    },
    s.memory,
    s.sourceLines
  );
  assert.equal(bcdAnalysis.invalidBcdEntries.length, 1);
  assert.deepEqual(bcdAnalysis.invalidBcdEntries[0], { addr: 0x2050, value: 0x2a });
  assert.equal(bcdAnalysis.overlaps.some((w) => w.kind === 'INVALID_BCD'), true);

  // Real 8085 assembly validation program rejects invalid BCD nibble A-F (sets 3002H = EEH instead of adding)
  const validatedBcdProgram = [
    'LDA 2050H',   // 2000 (3)
    'ANI 0FH',     // 2003 (2) -> low nibble
    'CPI 0AH',     // 2005 (2)
    'JNC 2022H',   // 2007 (3) -> invalid if >= 0A
    'LDA 2050H',   // 200A (3)
    'RRC', 'RRC', 'RRC', 'RRC', // 200D..2010 (4) -> high nibble
    'ANI 0FH',     // 2011 (2)
    'CPI 0AH',     // 2013 (2)
    'JNC 2022H',   // 2015 (3) -> invalid if >= 0A
    'MVI A,00H',   // 2018 (2) -> status valid = 00
    'STA 3002H',   // 201A (3)
    'LDA 2050H',   // 201D (3)
    'HLT',         // 2020 (1) -> wait let's check next addr: 201D + 3 = 2020 + 1 = 2021!
  ];
  void validatedBcdProgram;

  const validatedProgramFixed = [
    'LDA 2050H',                // 2000 (3)
    'ANI 0FH',                  // 2003 (2)
    'CPI 0AH',                  // 2005 (2)
    'JNC 2021H',                // 2007 (3) -> INVALID handler @ 2021H
    'LDA 2050H',                // 200A (3)
    'RRC', 'RRC', 'RRC', 'RRC', // 200D..2010 (4)
    'ANI 0FH',                  // 2011 (2)
    'CPI 0AH',                  // 2013 (2)
    'JNC 2021H',                // 2015 (3)
    // Valid path (2018): compute 2050 + 2051 BCD
    'LDA 2050H',                // 2018 (3) -> wait check offsets carefully!
  ];
  void validatedProgramFixed;

  // Compute exact offsets cleanly using a small routine helper in the test
  const validPath = [
    'LDA 2050H', // 2000 (3)
    'ANI 0FH',   // 2003 (2)
    'CPI 0AH',   // 2005 (2)
    'JNC 2027H', // 2007 (3) -> INVALID @ 2027
    'LDA 2050H', // 200A (3)
    'RRC', 'RRC', 'RRC', 'RRC', // 200D..2010 (4)
    'ANI 0FH',   // 2011 (2)
    'CPI 0AH',   // 2013 (2)
    'JNC 2027H', // 2015 (3)
    // Valid BCD input 2050H: add 2051H cleanly
    'LDA 2050H', // 2018 (3)
    'MOV B,A',   // 201B (1)
    'LDA 2051H', // 201C (3)
    'ADD B',     // 201F (1)
    'DAA',       // 2020 (1)
    'STA 3000H', // 2021 (3)
    'MVI A,00H', // 2024 (2)
    'HLT',       // 2026 (1) -> INVALID starts at 2027H
    'MVI A,EEH', // 2027 (2)
    'STA 3002H', // 2029 (3)
    'HLT',       // 202C (1)
  ];

  // Invalid nibble 2AH sets status 3002H = EEH and does NOT compute bogus sum into 3000H
  const badRun = runBcdProgram(validPath, 0x2a, 0x15);
  assert.equal(badRun.memory[0x3002], 0xee);
  assert.equal(badRun.memory[0x3000], 0x00);

  // Valid BCD 25H + 15H computes 40H into 3000H and leaves 3002H = 00H
  const goodRun = runBcdProgram(validPath, 0x25, 0x15);
  assert.equal(goodRun.memory[0x3000], 0x40);
  assert.equal(goodRun.memory[0x3002], 0x00);
});

test('Section 6: Custom memory locations work across 64KB RAM without hardcoded 2050H/3000H', () => {
  const customCases = [
    { progHex: '1400', in1Hex: '2500', in2Hex: '2501', outHex: '3500', a: 0x75, b: 0x68, lo: 0x43, cy: 0x01 },
    { progHex: '2400', in1Hex: '4000', in2Hex: '4100', outHex: '5000', a: 0x99, b: 0x99, lo: 0x98, cy: 0x01 },
    { progHex: '0900', in1Hex: 'F100', in2Hex: 'F200', outHex: 'FFE0', a: 0x25, b: 0x37, lo: 0x62, cy: 0x00 },
  ];

  for (const cfg of customCases) {
    const pAddr = parseInt(cfg.progHex, 16);
    const outAddr = parseInt(cfg.outHex, 16);
    const outCyHex = formatHex4(outAddr + 1);
    // Offsets from pAddr:
    // +0: LDA in1 (3), +3: MOV B,A (1), +4: LDA in2 (3), +7: ADD B (1), +8: DAA (1),
    // +9: STA outLo (3), +12: MVI A,00 (2), +14: JNC p+18 (3), +17: INR A (1), +18: STA outCy (3), +21: HLT (1)
    const lines = [
      `LDA ${cfg.in1Hex}H`,
      'MOV B,A',
      `LDA ${cfg.in2Hex}H`,
      'ADD B',
      'DAA',
      `STA ${cfg.outHex}H`,
      'MVI A,00H',
      `JNC ${formatHex4(pAddr + 18)}H`,
      'INR A',
      `STA ${outCyHex}H`,
      'HLT',
    ];

    const s = runBcdProgram(lines, cfg.a, cfg.b, cfg.progHex, cfg.in1Hex, cfg.in2Hex);
    assert.equal(s.memory[outAddr], cfg.lo);
    assert.equal(s.memory[outAddr + 1], cfg.cy);
    assert.equal(s.memory[0x3000], 0x00);
    assert.equal(s.memory[0x3001], 0x00);
  }
});

test('Section 9: STEP execution traces binary sum before DAA, adjusted BCD after DAA, and all 5 flags', () => {
  let s = makeBootState();
  s = assembleLines(s, '2000', REFERENCE_BCD_PROGRAM);
  s = storeByte(s, '2050', 0x25);
  s = storeByte(s, '2051', 0x37);

  s = stepTrainerInstruction(s); // LDA 2050 -> A=25
  assert.equal(s.registers.A, 0x25);
  s = stepTrainerInstruction(s); // MOV B,A -> B=25
  assert.equal(s.registers.B, 0x25);
  s = stepTrainerInstruction(s); // LDA 2051 -> A=37
  assert.equal(s.registers.A, 0x37);

  s = stepTrainerInstruction(s); // ADD B -> binary 25 + 37 = 5C
  const addStep = s.executionHistory[s.executionHistory.length - 1];
  assert.equal(addStep.opcode, 0x80);
  assert.equal(addStep.afterA, 0x5c);

  s = stepTrainerInstruction(s); // DAA -> 5C -> 62 BCD
  const daaStep = s.executionHistory[s.executionHistory.length - 1];
  assert.equal(daaStep.opcode, 0x27);
  assert.equal(daaStep.prevA, 0x5c); // binary sum before DAA
  assert.equal(daaStep.afterA, 0x62); // BCD result after DAA
  assert.equal(daaStep.operandInfo, 'BCD +06');
  assert.deepEqual(getFlagsDecoded(daaStep.afterF), { S: 0, Z: 0, AC: 1, P: 0, CY: 0 });

  s = stepTrainerInstruction(s); // STA 3000 -> writes 62
  const staStep = s.executionHistory[s.executionHistory.length - 1];
  assert.deepEqual(staStep.memWrites, [{ addr: 0x3000, value: 0x62 }]);
});

test.after(async () => {
  await vite.close();
});
