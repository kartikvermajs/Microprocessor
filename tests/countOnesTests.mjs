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
const { createInitialRegisters, runCpu8085, stepCpu8085 } = cpuMod;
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

function runCountOnes(lines, inputByte, startHex = '2000', inHex = '2050') {
  let s = makeBootState();
  s = assembleLines(s, startHex, lines);

  s = togglePower(s);
  s = togglePower(s);
  assert.equal(s.mode, 'BOOT');

  s = handleTrainerKey(s, 'M');
  s = typeString(s, inHex);
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, formatHex2(inputByte));
  s = handleTrainerKey(s, 'Enter');

  s = handleTrainerKey(s, 'G');
  s = typeString(s, startHex);
  s = handleTrainerKey(s, '.');
  assert.equal(s.flashMessage?.line1, 'EXECUTING...');
  s = clearFlashMessage(s);
  assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');
  assert.equal(s.registers.halted, true);
  return s;
}

function expectedOnesCount(n) {
  let x = n & 0xff;
  let c = 0;
  while (x > 0) {
    c += x & 1;
    x >>= 1;
  }
  return c;
}

const REFERENCE_RRC_PROGRAM = [
  'LDA 2050H',
  'MVI B,08H',
  'MVI C,00H',
  'RRC',
  'JNC 200CH',
  'INR C',
  'DCR B',
  'JNZ 2007H',
  'MOV A,C',
  'STA 3000H',
  'HLT',
];

const TABLE_VECTORS = [
  { val: 0x00, count: 0 },
  { val: 0x01, count: 1 },
  { val: 0x03, count: 2 },
  { val: 0x0f, count: 4 },
  { val: 0x55, count: 4 },
  { val: 0xaa, count: 4 },
  { val: 0x7f, count: 7 },
  { val: 0x80, count: 1 },
  { val: 0xf0, count: 4 },
  { val: 0xf5, count: 6 },
  { val: 0xff, count: 8 },
];

test('Section 4: Required instructions encode, disassemble, and RRC rotates bit0 into CY & bit7 preserving other flags', () => {
  const instrs = [
    ['LDA 2050H', [0x3a, 0x50, 0x20], 'LDA 2050'],
    ['STA 3000H', [0x32, 0x00, 0x30], 'STA 3000'],
    ['MVI B,08H', [0x06, 0x08], 'MVI B,08'],
    ['MOV A,C', [0x79], 'MOV A,C'],
    ['RRC', [0x0f], 'RRC'],
    ['RAR', [0x1f], 'RAR'],
    ['RAL', [0x17], 'RAL'],
    ['RLC', [0x07], 'RLC'],
    ['ANI 01H', [0xe6, 0x01], 'ANI 01'],
    ['ORA A', [0xb7], 'ORA A'],
    ['XRA C', [0xa9], 'XRA C'],
    ['INR C', [0x0c], 'INR C'],
    ['DCR B', [0x05], 'DCR B'],
    ['CMP B', [0xb8], 'CMP B'],
    ['JMP 2007H', [0xc3, 0x07, 0x20], 'JMP 2007'],
    ['JC 200CH', [0xda, 0x0c, 0x20], 'JC 200C'],
    ['JNC 200CH', [0xd2, 0x0c, 0x20], 'JNC 200C'],
    ['JZ 200CH', [0xca, 0x0c, 0x20], 'JZ 200C'],
    ['JNZ 2007H', [0xc2, 0x07, 0x20], 'JNZ 2007'],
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

  // Exact RRC check: A=0x01 -> bit0=1 moves into CY AND bit7 (A=0x80); S,Z,AC,P preserved
  mem.set([0x0f], 0x2000); // RRC
  let r = createInitialRegisters(0x2000);
  r.A = 0x01;
  r.F = 0xd6; // S=1, Z=1, AC=1, P=1, CY=0
  let step = stepCpu8085(r, mem);
  assert.equal(step.regs.A, 0x80);
  assert.deepEqual(getFlagsDecoded(step.regs.F), { S: 1, Z: 1, AC: 1, P: 1, CY: 1 });

  // A=0x80 -> bit0=0 moves into CY AND shifts remaining bits right (A=0x40)
  r = createInitialRegisters(0x2000);
  r.A = 0x80;
  r.F = 0x03; // CY=1 initially
  step = stepCpu8085(r, mem);
  assert.equal(step.regs.A, 0x40);
  assert.equal(getFlagsDecoded(step.regs.F).CY, 0);
});

test('Section 3 & 6 & 7: Reference RRC program LCD entry, exact machine code, disasm, and all table inputs', () => {
  const steps = [
    ['2000', 'LDA', ' 0-', '2050', [0x3a, 0x50, 0x20], '2003', 'LDA 2050'],
    ['2003', 'MVI B,08H', null, null, [0x06, 0x08], '2005', 'MVI B,08'],
    ['2005', 'MVI C,00H', null, null, [0x0e, 0x00], '2007', 'MVI C,00'],
    ['2007', 'RRC', null, null, [0x0f], '2008', 'RRC'],
    ['2008', 'JNC', ' 0-', '200C', [0xd2, 0x0c, 0x20], '200B', 'JNC 200C'],
    ['200B', 'INR C', null, null, [0x0c], '200C', 'INR C'],
    ['200C', 'DCR B', null, null, [0x05], '200D', 'DCR B'],
    ['200D', 'JNZ', ' 0-', '2007', [0xc2, 0x07, 0x20], '2010', 'JNZ 2007'],
    ['2010', 'MOV A,C', null, null, [0x79], '2011', 'MOV A,C'],
    ['2011', 'STA', ' 0-', '3000', [0x32, 0x00, 0x30], '2014', 'STA 3000'],
    ['2014', 'HLT', null, null, [0x76], '2015', 'HLT'],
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

  assert.deepEqual(Array.from(s.memory.slice(0x2000, 0x2015)), [
    0x3a, 0x50, 0x20,
    0x06, 0x08,
    0x0e, 0x00,
    0x0f,
    0xd2, 0x0c, 0x20,
    0x0c,
    0x05,
    0xc2, 0x07, 0x20,
    0x79,
    0x32, 0x00, 0x30,
    0x76,
  ]);

  // Verify Disassemble Mode output
  s = handleTrainerKey(s, 'Escape');
  s = handleTrainerKey(s, 'C');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  for (const [addrHex, , , , , , expectedMnem] of steps) {
    assert.equal(getLcdView(s).line1, `${addrHex}:${expectedMnem}`);
    s = handleTrainerKey(s, 'Enter');
  }

  for (const tc of TABLE_VECTORS) {
    const runState = runCountOnes(REFERENCE_RRC_PROGRAM, tc.val);
    assert.equal(runState.memory[0x3000], tc.count);

    let m = handleTrainerKey(runState, 'M');
    m = typeString(m, '3000');
    m = handleTrainerKey(m, 'Enter');
    assert.equal(getLcdView(m).line1, `3000:${formatHex2(tc.count)}-`);
  }
});

test('Section 9: Exhaustive validation of ALL 256 8-bit inputs (00H-FFH) via real machine-code execution', () => {
  let s = makeBootState();
  s = assembleLines(s, '2000', REFERENCE_RRC_PROGRAM);
  const programMem = s.memory;

  for (let val = 0; val <= 0xff; val++) {
    const mem = new Uint8Array(programMem);
    mem[0x2050] = val;
    mem[0x3000] = 0x99; // sentinel
    const res = runCpu8085(createInitialRegisters(0x2000), mem, 5000);
    assert.equal(res.regs.halted, true);
    assert.equal(mem[0x3000], expectedOnesCount(val), `Count mismatch for 0x${formatHex2(val)}`);
  }
});

test('Section 2 Methods 1-5: RAR+CY=0, ANI 01H masking, RLC register loop, and unrolled bit counting', () => {
  // Method 2: Using RAR with clean CY initialization (ORA A clears CY before each RAR)
  const methodRar = [
    'LDA 2050H', // 2000 (3)
    'MVI B,08H', // 2003 (2)
    'MVI C,00H', // 2005 (2)
    'ORA A',     // 2007 (1) -> CY=0 before RAR
    'RAR',       // 2008 (1)
    'JNC 200DH', // 2009 (3)
    'INR C',     // 200C (1)
    'DCR B',     // 200D (1)
    'JNZ 2007H', // 200E (3)
    'MOV A,C',   // 2011 (1)
    'STA 3000H', // 2012 (3)
    'HLT',       // 2015 (1)
  ];

  // Method 3: Using masking (ANI 01H + ADD C) while preserving shifting copy in D
  const methodMasking = [
    'LDA 2050H', // 2000 (3)
    'MOV D,A',   // 2003 (1)
    'MVI B,08H', // 2004 (2)
    'MVI C,00H', // 2006 (2)
    'MOV A,D',   // 2008 (1) -> loop @ 2008
    'ANI 01H',   // 2009 (2) -> isolate LSB
    'ADD C',     // 200B (1) -> add bit to C
    'MOV C,A',   // 200C (1)
    'MOV A,D',   // 200D (1)
    'RRC',       // 200E (1) -> shift right for next bit
    'MOV D,A',   // 200F (1)
    'DCR B',     // 2010 (1)
    'JNZ 2008H', // 2011 (3)
    'MOV A,C',   // 2014 (1)
    'STA 3000H', // 2015 (3)
    'HLT',       // 2018 (1)
  ];

  // Method 4: Register-based MSB rotation (RLC) keeping original number safe in E
  const methodRlcKeepOrig = [
    'LDA 2050H', // 2000 (3)
    'MOV E,A',   // 2003 (1) -> preserve original number in E
    'MVI B,08H', // 2004 (2)
    'MVI C,00H', // 2006 (2)
    'RLC',       // 2008 (1) -> loop @ 2008
    'JNC 200DH', // 2009 (3)
    'INR C',     // 200C (1)
    'DCR B',     // 200D (1)
    'JNZ 2008H', // 200E (3)
    'MOV A,C',   // 2011 (1)
    'STA 3000H', // 2012 (3)
    'HLT',       // 2015 (1)
  ];

  // Method 5: Unrolled bit counting (8 independent RRC + JNC + INR C blocks, zero loop)
  // After MVI C,00 (2005), bit 0 check starts at 2007:
  // Each block is 5 bytes: RRC(1), JNC next(3), INR C(1)
  const methodUnrolled = [
    'LDA 2050H', // 2000 (3)
    'MOV D,A',   // 2003 (1)
    'MVI C,00H', // 2004 (2) -> first block @ 2006
    'MOV A,D',   // 2006 (1) -> first RRC @ 2007 (keep A=D, 2007+5=200C...)
  ];
  void methodUnrolled;
  const unrolled = [
    'LDA 2050H', // 2000 (3)
    'MVI C,00H', // 2003 (2) -> block 0 @ 2005
    'RRC', 'JNC 200AH', 'INR C', // 2005..2009 -> next 200A
    'RRC', 'JNC 200FH', 'INR C', // 200A..200E -> next 200F
    'RRC', 'JNC 2014H', 'INR C', // 200F..2013 -> next 2014
    'RRC', 'JNC 2019H', 'INR C', // 2014..2018 -> next 2019
    'RRC', 'JNC 201EH', 'INR C', // 2019..201D -> next 201E
    'RRC', 'JNC 2023H', 'INR C', // 201E..2022 -> next 2023
    'RRC', 'JNC 2028H', 'INR C', // 2023..2027 -> next 2028
    'RRC', 'JNC 202DH', 'INR C', // 2028..202C -> next 202D
    'MOV A,C',
    'STA 3000H',
    'HLT',
  ];

  for (const [label, lines] of [
    ['Method 2 (ORA A + RAR)', methodRar],
    ['Method 3 (ANI 01H masking)', methodMasking],
    ['Method 4 (RLC keeping original in E)', methodRlcKeepOrig],
    ['Method 5 (Unrolled 8 bits)', unrolled],
  ]) {
    for (const tc of TABLE_VECTORS) {
      const s = runCountOnes(lines, tc.val);
      assert.equal(s.memory[0x3000], tc.count, `${label} failed for 0x${formatHex2(tc.val)}`);
    }
  }
});

test('Section 5 & 8: Custom memory locations and STEP mode traces all 8 RRC iterations', () => {
  const customCases = [
    { progHex: '1400', inHex: '2500', outHex: '3500', val: 0xf5, count: 6 },
    { progHex: '2300', inHex: '4000', outHex: '5000', val: 0x7f, count: 7 },
    { progHex: '0900', inHex: 'F100', outHex: 'FFE0', val: 0xff, count: 8 },
  ];

  for (const cfg of customCases) {
    const pAddr = parseInt(cfg.progHex, 16);
    const outAddr = parseInt(cfg.outHex, 16);
    // +0: LDA in(3), +3: MVI B,08(2), +5: MVI C,00(2), +7: RRC(1), +8: JNC p+12(3),
    // +11: INR C(1), +12: DCR B(1), +13: JNZ p+7(3), +16: MOV A,C(1), +17: STA out(3), +20: HLT(1)
    const lines = [
      `LDA ${cfg.inHex}H`,
      'MVI B,08H',
      'MVI C,00H',
      'RRC',
      `JNC ${formatHex4(pAddr + 12)}H`,
      'INR C',
      'DCR B',
      `JNZ ${formatHex4(pAddr + 7)}H`,
      'MOV A,C',
      `STA ${cfg.outHex}H`,
      'HLT',
    ];
    const s = runCountOnes(lines, cfg.val, cfg.progHex, cfg.inHex);
    assert.equal(s.memory[outAddr], cfg.count);
    assert.equal(s.memory[0x3000], 0x00);
  }

  // STEP trace on 0xF5 (1111_0101 -> 6 ones) watching all 8 RRC steps
  let s = makeBootState();
  s = assembleLines(s, '2000', REFERENCE_RRC_PROGRAM);
  s = handleTrainerKey(s, 'M');
  s = typeString(s, '2050');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, 'F5');
  s = handleTrainerKey(s, 'Enter');

  while (!s.registers.halted) {
    s = stepTrainerInstruction(s);
  }

  const rrcSteps = s.executionHistory.filter((e) => e.opcode === 0x0f);
  assert.equal(rrcSteps.length, 8);
  // Bit order shifted out from LSB to MSB of 0xF5 (1111_0101): 1, 0, 1, 0, 1, 1, 1, 1
  assert.deepEqual(
    rrcSteps.map((e) => (e.carryGenerated ? 1 : 0)),
    [1, 0, 1, 0, 1, 1, 1, 1]
  );
  assert.equal(s.registers.B, 0x00);
  assert.equal(s.registers.C, 0x06);
  assert.equal(s.memory[0x3000], 0x06);
});

test.after(async () => {
  await vite.close();
});
