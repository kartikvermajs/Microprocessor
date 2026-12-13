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

function runLargestWithInputs(lines, inputs, startHex = '2000', inHex = '2500') {
  let s = makeBootState();
  s = assembleLines(s, startHex, lines);

  s = togglePower(s);
  s = togglePower(s);
  assert.equal(s.mode, 'BOOT');

  s = handleTrainerKey(s, 'M');
  s = typeString(s, inHex);
  s = handleTrainerKey(s, 'Enter');
  for (const val of inputs) {
    s = typeString(s, formatHex2(val));
    s = handleTrainerKey(s, 'Enter');
  }

  s = handleTrainerKey(s, 'G');
  s = typeString(s, startHex);
  s = handleTrainerKey(s, '.');
  assert.equal(s.flashMessage?.line1, 'EXECUTING...');
  s = clearFlashMessage(s);
  assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');
  assert.equal(s.registers.halted, true);
  return s;
}

const REFERENCE_LARGEST_PROGRAM = [
  'LXI H,2500H',
  'MOV A,M',
  'INX H',
  'MVI B,04H',
  'MOV C,M',
  'CMP C',
  'JNC 200DH',
  'MOV A,C',
  'INX H',
  'DCR B',
  'JNZ 2007H',
  'STA 3000H',
  'HLT',
];

const LARGEST_TEST_VECTORS = [
  { label: '10, 20, 30, 40, 50 decimal -> 32H', inputs: [10, 20, 30, 40, 50], largest: 0x32 },
  { label: '50, 40, 30, 20, 10 decimal -> 32H', inputs: [50, 40, 30, 20, 10], largest: 0x32 },
  { label: '25, 05, 18, 12, 30 hex -> 30H', inputs: [0x25, 0x05, 0x18, 0x12, 0x30], largest: 0x30 },
  { label: 'FF, 80, 20, 10, 05 hex -> FFH', inputs: [0xff, 0x80, 0x20, 0x10, 0x05], largest: 0xff },
  { label: '00, 20, 10, 30, 40 decimal -> 28H', inputs: [0, 20, 10, 30, 40], largest: 0x28 },
  { label: 'FF, FF, FF, FF, FF -> FFH', inputs: [0xff, 0xff, 0xff, 0xff, 0xff], largest: 0xff },
  { label: '11, 11, 05, 05, 20 -> 20H', inputs: [0x11, 0x11, 0x05, 0x05, 0x20], largest: 0x20 },
  { label: '80, 7F, FE, 01, FF (unsigned max FFH)', inputs: [0x80, 0x7f, 0xfe, 0x01, 0xff], largest: 0xff },
  { label: '80, 7F, FE, 01, 20 (unsigned max FEH)', inputs: [0x80, 0x7f, 0xfe, 0x01, 0x20], largest: 0xfe },
  { label: '00, 00, 00, 00, 00 -> 00H', inputs: [0x00, 0x00, 0x00, 0x00, 0x00], largest: 0x00 },
];

test('Section 5: Required instructions encode, disassemble, and CMP/JNC work identically to 8085 hardware', () => {
  const instrs = [
    ['LXI H,2500H', [0x21, 0x00, 0x25], 'LXI H,2500'],
    ['MVI B,04H', [0x06, 0x04], 'MVI B,04'],
    ['MOV A,M', [0x7e], 'MOV A,M'],
    ['LDA 2500H', [0x3a, 0x00, 0x25], 'LDA 2500'],
    ['STA 3000H', [0x32, 0x00, 0x30], 'STA 3000'],
    ['INX H', [0x23], 'INX H'],
    ['DCX H', [0x2b], 'DCX H'],
    ['INR B', [0x04], 'INR B'],
    ['DCR B', [0x05], 'DCR B'],
    ['CMP B', [0xb8], 'CMP B'],
    ['CMP C', [0xb9], 'CMP C'],
    ['CMP D', [0xba], 'CMP D'],
    ['CMP E', [0xbb], 'CMP E'],
    ['CMP H', [0xbc], 'CMP H'],
    ['CMP L', [0xbd], 'CMP L'],
    ['CPI 20H', [0xfe, 0x20], 'CPI 20'],
    ['SUB C', [0x91], 'SUB C'],
    ['SBB C', [0x99], 'SBB C'],
    ['JMP 200DH', [0xc3, 0x0d, 0x20], 'JMP 200D'],
    ['JC 200DH', [0xda, 0x0d, 0x20], 'JC 200D'],
    ['JNC 200DH', [0xd2, 0x0d, 0x20], 'JNC 200D'],
    ['JZ 200DH', [0xca, 0x0d, 0x20], 'JZ 200D'],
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

  // Verify CMP C flags for JNC logic
  mem.set([0xb9], 0x2000);
  for (const [a, c, cy, z] of [
    [0x10, 0x30, 1, 0], // A < C -> CY=1 -> JNC falls through to MOV A,C
    [0x30, 0x10, 0, 0], // A > C -> CY=0 -> JNC skips MOV A,C
    [0x20, 0x20, 0, 1], // A == C -> CY=0, Z=1 -> JNC skips MOV A,C
  ]) {
    const r = createInitialRegisters(0x2000);
    r.A = a;
    r.C = c;
    const step = stepCpu8085(r, mem);
    assert.equal(step.regs.A, a);
    const fl = getFlagsDecoded(step.regs.F);
    assert.equal(fl.CY, cy);
    assert.equal(fl.Z, z);
  }
});

test('Section 3 & 7: Reference largest-number LCD entry, 0- prefix, exact machine code, and disassembler', () => {
  const steps = [
    ['2000', 'LXI H', ' 0-', '2500', [0x21, 0x00, 0x25], '2003', 'LXI H,2500'],
    ['2003', 'MOV A,M', null, null, [0x7e], '2004', 'MOV A,M'],
    ['2004', 'INX H', null, null, [0x23], '2005', 'INX H'],
    ['2005', 'MVI B,04H', null, null, [0x06, 0x04], '2007', 'MVI B,04'],
    ['2007', 'MOV C,M', null, null, [0x4e], '2008', 'MOV C,M'],
    ['2008', 'CMP C', null, null, [0xb9], '2009', 'CMP C'],
    ['2009', 'JNC', ' 0-', '200D', [0xd2, 0x0d, 0x20], '200C', 'JNC 200D'],
    ['200C', 'MOV A,C', null, null, [0x79], '200D', 'MOV A,C'],
    ['200D', 'INX H', null, null, [0x23], '200E', 'INX H'],
    ['200E', 'DCR B', null, null, [0x05], '200F', 'DCR B'],
    ['200F', 'JNZ', ' 0-', '2007', [0xc2, 0x07, 0x20], '2012', 'JNZ 2007'],
    ['2012', 'STA', ' 0-', '3000', [0x32, 0x00, 0x30], '2015', 'STA 3000'],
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
    0x21, 0x00, 0x25,
    0x7e,
    0x23,
    0x06, 0x04,
    0x4e,
    0xb9,
    0xd2, 0x0d, 0x20,
    0x79,
    0x23,
    0x05,
    0xc2, 0x07, 0x20,
    0x32, 0x00, 0x30,
    0x76,
  ]);

  // Verify disassembler across the entire program
  s = handleTrainerKey(s, 'Escape');
  s = handleTrainerKey(s, 'C');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  for (const [addrHex, , , , , , expectedMnem] of steps) {
    assert.equal(getLcdView(s).line1, `${addrHex}:${expectedMnem}`);
    s = handleTrainerKey(s, 'Enter');
  }
});

test('Section 6 & 7: Reference program executes all input combinations accurately and inspects via M3000', () => {
  for (const tc of LARGEST_TEST_VECTORS) {
    const s = runLargestWithInputs(REFERENCE_LARGEST_PROGRAM, tc.inputs);
    assert.equal(s.memory[0x3000], tc.largest, `Failed largest for ${tc.label}`);
    assert.equal(s.registers.B, 0x00);

    let inspect = handleTrainerKey(s, 'M');
    inspect = typeString(inspect, '3000');
    inspect = handleTrainerKey(inspect, 'Enter');
    assert.equal(getLcdView(inspect).line1, `3000:${formatHex2(tc.largest)}-`);
  }
});

test('Section 2 Methods 1-5: All valid largest-number approaches produce identical results', () => {
  // Method 1 & 2 (CMP M directly with JNC/MOV A,M)
  const methodCmpMemory = [
    'LXI H,2500H', // 2000 (3)
    'MOV A,M',     // 2003 (1)
    'INX H',       // 2004 (1)
    'MVI B,04H',   // 2005 (2)
    'CMP M',       // 2007 (1) -> loop @ 2007
    'JNC 200CH',   // 2008 (3) -> CY=0 => A >= M => keep A
    'MOV A,M',     // 200B (1) -> CY=1 => replace A with larger M
    'INX H',       // 200C (1)
    'DCR B',       // 200D (1)
    'JNZ 2007H',   // 200E (3)
    'STA 3000H',   // 2011 (3)
    'HLT',         // 2014 (1)
  ];

  // Method 2b (JC replace + JNZ loop using explicit JC)
  const methodJc = [
    'LXI H,2500H', // 2000 (3)
    'MOV A,M',     // 2003 (1)
    'MVI D,04H',   // 2004 (2)
    'INX H',       // 2006 (1) -> loop @ 2006
    'CMP M',       // 2007 (1)
    'JC 200EH',    // 2008 (3) -> A < M => go update A=M
    'JMP 200FH',   // 200B (3) -> A >= M => skip update
    'MOV A,M',     // 200E (1)
    'DCR D',       // 200F (1)
    'JNZ 2006H',   // 2010 (3)
    'STA 3000H',   // 2013 (3)
    'HLT',         // 2016 (1)
  ];

  // Method 3: Register-based comparison using CMP B..L
  const methodRegisters = [
    'LDA 2500H', 'MOV B,A',
    'LDA 2501H', 'MOV C,A',
    'LDA 2502H', 'MOV D,A',
    'LDA 2503H', 'MOV E,A',
    'LDA 2504H', 'MOV L,A',
    'MOV A,B',   // 2014
    'CMP C',     // 2015
    'JNC 201AH', // 2016
    'MOV A,C',   // 2019
    'CMP D',     // 201A
    'JNC 201FH', // 201B
    'MOV A,D',   // 201E
    'CMP E',     // 201F
    'JNC 2024H', // 2020
    'MOV A,E',   // 2023
    'CMP L',     // 2024
    'JNC 2029H', // 2025
    'MOV A,L',   // 2028
    'STA 3000H', // 2029
    'HLT',       // 202C
  ];

  // Method 4: SUB-based comparison preserving current largest in D and candidate in E
  const methodSub = [
    'LXI H,2500H', // 2000 (3)
    'MOV D,M',     // 2003 (1) -> D = current max
    'MVI B,04H',   // 2004 (2)
    'INX H',       // 2006 (1) -> loop @ 2006
    'MOV E,M',     // 2007 (1) -> E = candidate
    'MOV A,D',     // 2008 (1)
    'SUB E',       // 2009 (1) -> CY=1 means D < E (borrow)
    'JNC 200EH',   // 200A (3)
    'MOV D,E',     // 200D (1) -> replace D with larger E
    'DCR B',       // 200E (1)
    'JNZ 2006H',   // 200F (3)
    'MOV A,D',     // 2012 (1)
    'STA 3000H',   // 2013 (3)
    'HLT',         // 2016 (1)
  ];

  // Method 5: Unrolled comparison without loops
  const methodUnrolled = [
    'LXI H,2500H', // 2000 (3)
    'MOV A,M',     // 2003 (1)
    'INX H',       // 2004 (1)
    'CMP M', 'JNC 200AH', 'MOV A,M', // 2005 (1), 2006 (3), 2009 (1) -> 200A
    'INX H',       // 200A (1)
    'CMP M', 'JNC 2010H', 'MOV A,M', // 200B (1), 200C (3), 200F (1) -> 2010
    'INX H',       // 2010 (1)
    'CMP M', 'JNC 2016H', 'MOV A,M', // 2011 (1), 2012 (3), 2015 (1) -> 2016
    'INX H',       // 2016 (1)
    'CMP M', 'JNC 201CH', 'MOV A,M', // 2017 (1), 2018 (3), 201B (1) -> 201C
    'STA 3000H',   // 201C (3)
    'HLT',         // 201F (1)
  ];

  const methods = [
    ['Method 1 & 2 (CMP M + JNC)', methodCmpMemory],
    ['Method 2b (JC/JMP branch)', methodJc],
    ['Method 3 (Registers CMP B..L)', methodRegisters],
    ['Method 4 (SUB + JNC)', methodSub],
    ['Method 5 (Unrolled, no loop)', methodUnrolled],
  ];

  for (const [label, lines] of methods) {
    for (const tc of LARGEST_TEST_VECTORS) {
      const s = runLargestWithInputs(lines, tc.inputs);
      assert.equal(s.memory[0x3000], tc.largest, `${label} failed for ${tc.label}`);
    }
  }
});

test('Section 4: Custom input/output memory locations and non-five quantities across 64KB RAM', () => {
  const customCases = [
    {
      progHex: '1200',
      inHex: '4000',
      outHex: '5000',
      inputs: [0x25, 0x05, 0x18, 0x12, 0x30],
      expected: 0x30,
    },
    {
      progHex: '2200',
      inHex: '2050',
      outHex: '3500',
      inputs: [0xff, 0x80, 0x20, 0x10, 0x05],
      expected: 0xff,
    },
    {
      // 7 numbers near top of 64KB address space
      progHex: '0400',
      inHex: 'F200',
      outHex: 'FFF0',
      inputs: [0x11, 0x44, 0x99, 0x22, 0xaa, 0x00, 0x7f],
      expected: 0xaa,
    },
  ];

  for (const cfg of customCases) {
    const pAddr = parseInt(cfg.progHex, 16);
    const remaining = cfg.inputs.length - 1;
    const lines = [
      `LXI H,${cfg.inHex}H`,
      'MOV A,M',
      'INX H',
      `MVI B,${formatHex2(remaining)}H`,
      'MOV C,M',
      'CMP C',
      `JNC ${formatHex4(pAddr + 13)}H`,
      'MOV A,C',
      'INX H',
      'DCR B',
      `JNZ ${formatHex4(pAddr + 7)}H`,
      `STA ${cfg.outHex}H`,
      'HLT',
    ];

    const s = runLargestWithInputs(lines, cfg.inputs, cfg.progHex, cfg.inHex);
    const outAddr = parseInt(cfg.outHex, 16);
    assert.equal(s.memory[outAddr], cfg.expected);
    assert.equal(s.memory[0x3000], 0x00);

    const analysis = analyzePracticeSetup(
      {
        programStartHex: cfg.progHex,
        inputStartHex: cfg.inHex,
        countInput: String(cfg.inputs.length),
        resultStartHex: cfg.outHex,
        outputCountInput: '1',
      },
      s.memory,
      s.sourceLines
    );
    assert.equal(analysis.valid, true);
    assert.equal(analysis.outputSpan?.length, 1);
    assert.equal(analysis.overlaps.length, 0);
  }
});

test('Section 8: STEP execution tracks HL pointer, counter B, candidate C, current largest A, CMP CY/Z, and PC', () => {
  let s = makeBootState();
  s = assembleLines(s, '2000', REFERENCE_LARGEST_PROGRAM);

  // Inputs at 2500..2504: [25, 30, 18, 12, 05]
  s = handleTrainerKey(s, 'M');
  s = typeString(s, '2500');
  s = handleTrainerKey(s, 'Enter');
  for (const v of [0x25, 0x30, 0x18, 0x12, 0x05]) {
    s = typeString(s, formatHex2(v));
    s = handleTrainerKey(s, 'Enter');
  }

  s = stepTrainerInstruction(s); // LXI H,2500
  assert.equal(((s.registers.H << 8) | s.registers.L), 0x2500);
  s = stepTrainerInstruction(s); // MOV A,M -> A=25 (initial max)
  assert.equal(s.registers.A, 0x25);
  s = stepTrainerInstruction(s); // INX H -> HL=2501
  assert.equal(((s.registers.H << 8) | s.registers.L), 0x2501);
  s = stepTrainerInstruction(s); // MVI B,04 -> B=04
  assert.equal(s.registers.B, 0x04);
  s = stepTrainerInstruction(s); // MOV C,M -> C=30
  assert.equal(s.registers.C, 0x30);

  s = stepTrainerInstruction(s); // CMP C -> 25 vs 30 -> A < C -> CY=1, Z=0
  const cmp1 = s.executionHistory[s.executionHistory.length - 1];
  assert.equal(cmp1.opcode, 0xb9);
  assert.equal(cmp1.operandInfo, 'C=30');
  assert.equal(getFlagsDecoded(cmp1.afterF).CY, 1);
  assert.equal(getFlagsDecoded(cmp1.afterF).Z, 0);

  s = stepTrainerInstruction(s); // JNC 200D -> NOT taken since CY=1 -> falls through to 200C
  assert.equal(s.registers.PC, 0x200c);
  s = stepTrainerInstruction(s); // MOV A,C -> A updated to 30
  assert.equal(s.registers.A, 0x30);

  s = stepTrainerInstruction(s); // INX H -> 2502
  s = stepTrainerInstruction(s); // DCR B -> B=03
  assert.equal(s.registers.B, 0x03);
  s = stepTrainerInstruction(s); // JNZ 2007
  assert.equal(s.registers.PC, 0x2007);

  s = stepTrainerInstruction(s); // MOV C,M -> C=18
  s = stepTrainerInstruction(s); // CMP C -> 30 vs 18 -> A > C -> CY=0, Z=0
  const cmp2 = s.executionHistory[s.executionHistory.length - 1];
  assert.equal(getFlagsDecoded(cmp2.afterF).CY, 0);

  s = stepTrainerInstruction(s); // JNC 200D -> TAKEN! retains A=30
  assert.equal(s.registers.PC, 0x200d);
  assert.equal(s.registers.A, 0x30);
});

test.after(async () => {
  await vite.close();
});
