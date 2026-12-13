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

function runSmallestWithInputs(lines, inputs, startHex = '2000', inHex = '2500') {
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

const REFERENCE_PROGRAM = [
  'LXI H,2500H',
  'MOV A,M',
  'INX H',
  'MVI B,04H',
  'MOV C,M',
  'CMP C',
  'JC 200DH',
  'MOV A,C',
  'INX H',
  'DCR B',
  'JNZ 2007H',
  'STA 3000H',
  'HLT',
];

const TEST_COMBINATIONS = [
  { label: '10, 20, 30, 40, 50 (decimal as hex bytes)', inputs: [10, 20, 30, 40, 50], smallest: 0x0a },
  { label: '50, 40, 30, 20, 10 (descending)', inputs: [50, 40, 30, 20, 10], smallest: 0x0a },
  { label: '10H, 20H, 30H, 40H, 50H (hex ascending)', inputs: [0x10, 0x20, 0x30, 0x40, 0x50], smallest: 0x10 },
  { label: '25, 05, 18, 12, 30', inputs: [0x25, 0x05, 0x18, 0x12, 0x30], smallest: 0x05 },
  { label: 'FF, 80, 20, 10, 05', inputs: [0xff, 0x80, 0x20, 0x10, 0x05], smallest: 0x05 },
  { label: '00, 20, 10, 30, 40', inputs: [0x00, 0x20, 0x10, 0x30, 0x40], smallest: 0x00 },
  { label: 'FF, FF, FF, FF, FF', inputs: [0xff, 0xff, 0xff, 0xff, 0xff], smallest: 0xff },
  { label: '11, 11, 05, 05, 20 (repeated)', inputs: [0x11, 0x11, 0x05, 0x05, 0x20], smallest: 0x05 },
  { label: '80, 7F, FE, 01, FF (unsigned range)', inputs: [0x80, 0x7f, 0xfe, 0x01, 0xff], smallest: 0x01 },
];

test('Section 5: All required instructions encode, disassemble, and CMP leaves A unchanged', () => {
  const instrCases = [
    ['LXI H,2500H', [0x21, 0x00, 0x25], 'LXI H,2500'],
    ['MVI B,04H', [0x06, 0x04], 'MVI B,04'],
    ['MOV A,C', [0x79], 'MOV A,C'],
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
    ['CMP M', [0xbe], 'CMP M'],
    ['CMP A', [0xbf], 'CMP A'],
    ['CPI 10H', [0xfe, 0x10], 'CPI 10'],
    ['SUB C', [0x91], 'SUB C'],
    ['SBB C', [0x99], 'SBB C'],
    ['ADD C', [0x81], 'ADD C'],
    ['ADC C', [0x89], 'ADC C'],
    ['JMP 2012H', [0xc3, 0x12, 0x20], 'JMP 2012'],
    ['JC 200DH', [0xda, 0x0d, 0x20], 'JC 200D'],
    ['JNC 200DH', [0xd2, 0x0d, 0x20], 'JNC 200D'],
    ['JZ 200DH', [0xca, 0x0d, 0x20], 'JZ 200D'],
    ['JNZ 2007H', [0xc2, 0x07, 0x20], 'JNZ 2007'],
    ['HLT', [0x76], 'HLT'],
  ];

  const mem = createBlankMemory();
  for (const [asm, bytes, mnem] of instrCases) {
    const res = assembleInstruction(asm);
    assert.equal(res.ok, true, `Failed assembling ${asm}: ${res.error}`);
    assert.deepEqual(res.bytes, bytes);
    bytes.forEach((b, i) => {
      mem[0x1000 + i] = b;
    });
    const dis = disassemble8085(mem, 0x1000);
    assert.equal(dis.length, bytes.length);
    assert.equal(dis.mnemonic, mnem);
  }

  // Verify unsigned comparison behavior of CMP C (A vs C without modifying A)
  mem.set([0xb9], 0x2000); // CMP C
  for (const [aVal, cVal, expCy, expZ] of [
    [0x05, 0x10, 1, 0], // A < C -> CY=1
    [0x25, 0x05, 0, 0], // A > C -> CY=0, Z=0
    [0x11, 0x11, 0, 1], // A == C -> CY=0, Z=1
  ]) {
    const r = createInitialRegisters(0x2000);
    r.A = aVal;
    r.C = cVal;
    const res = stepCpu8085(r, mem);
    assert.equal(res.regs.A, aVal, 'CMP must preserve A');
    const fl = getFlagsDecoded(res.regs.F);
    assert.equal(fl.CY, expCy);
    assert.equal(fl.Z, expZ);
  }
});

test('Section 3 & 7: Reference smallest-number LCD entry, 0- prefix, exact machine code, and disassembler', () => {
  const steps = [
    ['2000', 'LXI H', ' 0-', '2500', [0x21, 0x00, 0x25], '2003', 'LXI H,2500'],
    ['2003', 'MOV A,M', null, null, [0x7e], '2004', 'MOV A,M'],
    ['2004', 'INX H', null, null, [0x23], '2005', 'INX H'],
    ['2005', 'MVI B,04H', null, null, [0x06, 0x04], '2007', 'MVI B,04'],
    ['2007', 'MOV C,M', null, null, [0x4e], '2008', 'MOV C,M'],
    ['2008', 'CMP C', null, null, [0xb9], '2009', 'CMP C'],
    ['2009', 'JC', ' 0-', '200D', [0xda, 0x0d, 0x20], '200C', 'JC 200D'],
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
    0xda, 0x0d, 0x20,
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

test('Section 6 & 7: Reference program executes all input combinations accurately and displays at M3000', () => {
  for (const tc of TEST_COMBINATIONS) {
    const s = runSmallestWithInputs(REFERENCE_PROGRAM, tc.inputs);
    assert.equal(s.memory[0x3000], tc.smallest, `Failed smallest for ${tc.label}`);
    assert.equal(s.registers.B, 0x00, 'Loop counter B must terminate at 0');

    let inspect = handleTrainerKey(s, 'M');
    inspect = typeString(inspect, '3000');
    inspect = handleTrainerKey(inspect, 'Enter');
    assert.equal(getLcdView(inspect).line1, `3000:${formatHex2(tc.smallest)}-`);
  }
});

test('Section 2 Methods 1-5: All valid 8085 comparison approaches produce identical smallest results', () => {
  // Method 1 & 2 (CMP M directly in loop without extra MOV C,M, using JNC/JC + MOV A,M)
  const methodCmpMemory = [
    'LXI H,2500H', // 2000 (3)
    'MOV A,M',     // 2003 (1)
    'INX H',       // 2004 (1)
    'MVI B,04H',   // 2005 (2)
    'CMP M',       // 2007 (1) -> loop @ 2007
    'JC 200CH',    // 2008 (3) -> if A < M, skip replace
    'MOV A,M',     // 200B (1) -> new min = M
    'INX H',       // 200C (1)
    'DCR B',       // 200D (1)
    'JNZ 2007H',   // 200E (3)
    'STA 3000H',   // 2011 (3)
    'HLT',         // 2014 (1)
  ];

  // Alternative JNC/JZ variant (CMP M -> JZ skip; JNC replace; skip...)
  const methodJnc = [
    'LXI H,2500H', // 2000 (3)
    'MOV A,M',     // 2003 (1)
    'MVI D,04H',   // 2004 (2)
    'INX H',       // 2006 (1) -> loop @ 2006
    'CMP M',       // 2007 (1)
    'JC 200FH',    // 2008 (3) -> CY=1 => A < M => keep A
    'JZ 200FH',    // 200B (3) -> Z=1 => equal => keep A
    'MOV A,M',     // 200E (1) -> replace
    'DCR D',       // 200F (1)
    'JNZ 2006H',   // 2010 (3)
    'STA 3000H',   // 2013 (3)
    'HLT',         // 2016 (1)
  ];

  // Method 3: Load numbers into registers B, C, D, E, L and use CMP B..L
  const methodRegisters = [
    'LDA 2500H', // 2000 (3)
    'MOV B,A',   // 2003 (1)
    'LDA 2501H', // 2004 (3)
    'MOV C,A',   // 2007 (1)
    'LDA 2502H', // 2008 (3)
    'MOV D,A',   // 200B (1)
    'LDA 2503H', // 200C (3)
    'MOV E,A',   // 200F (1)
    'LDA 2504H', // 2010 (3)
    'MOV L,A',   // 2013 (1)
    'MOV A,B',   // 2014 (1) -> A = min
    'CMP C',     // 2015 (1)
    'JC 201AH',  // 2016 (3)
    'MOV A,C',   // 2019 (1)
    'CMP D',     // 201A (1)
    'JC 201FH',  // 201B (3)
    'MOV A,D',   // 201E (1)
    'CMP E',     // 201F (1)
    'JC 2024H',  // 2020 (3)
    'MOV A,E',   // 2023 (1)
    'CMP L',     // 2024 (1)
    'JC 2029H',  // 2025 (3)
    'MOV A,L',   // 2028 (1)
    'STA 3000H', // 2029 (3)
    'HLT',       // 202C (1)
  ];

  // Method 4: Using SUB and CY flag (preserve current min in D and candidate in E, restore min via MOV A,D)
  const methodSub = [
    'LXI H,2500H', // 2000 (3)
    'MOV D,M',     // 2003 (1) -> D = current min
    'MVI B,04H',   // 2004 (2)
    'INX H',       // 2006 (1) -> loop @ 2006
    'MOV E,M',     // 2007 (1) -> E = candidate
    'MOV A,D',     // 2008 (1)
    'SUB E',       // 2009 (1) -> CY=1 means D < E
    'JC 200EH',    // 200A (3)
    'MOV D,E',     // 200D (1) -> D = E (new min)
    'DCR B',       // 200E (1)
    'JNZ 2006H',   // 200F (3)
    'MOV A,D',     // 2012 (1)
    'STA 3000H',   // 2013 (3)
    'HLT',         // 2016 (1)
  ];

  // Method 5: Unrolled comparison without a loop (LDA + sequential comparisons)
  const methodUnrolled = [
    'LXI H,2500H', // 2000 (3)
    'MOV A,M',     // 2003 (1)
    'INX H',       // 2004 (1)
    'CMP M', 'JC 200AH', 'MOV A,M', // 2005 (1), 2006 (3), 2009 (1) -> 200A
    'INX H',       // 200A (1)
    'CMP M', 'JC 2010H', 'MOV A,M', // 200B (1), 200C (3), 200F (1) -> 2010
    'INX H',       // 2010 (1)
    'CMP M', 'JC 2016H', 'MOV A,M', // 2011 (1), 2012 (3), 2015 (1) -> 2016
    'INX H',       // 2016 (1)
    'CMP M', 'JC 201CH', 'MOV A,M', // 2017 (1), 2018 (3), 201B (1) -> 201C
    'STA 3000H',   // 201C (3)
    'HLT',         // 201F (1)
  ];

  const methods = [
    ['Method 1 & 2 (CMP M + JC)', methodCmpMemory],
    ['Method 2b (JC + JZ + MOV)', methodJnc],
    ['Method 3 (Registers CMP B..L)', methodRegisters],
    ['Method 4 (SUB + CY branching)', methodSub],
    ['Method 5 (Unrolled, no loop)', methodUnrolled],
  ];

  for (const [label, lines] of methods) {
    for (const tc of TEST_COMBINATIONS) {
      const s = runSmallestWithInputs(lines, tc.inputs);
      assert.equal(s.memory[0x3000], tc.smallest, `${label} failed for ${tc.label}`);
    }
  }
});

test('Section 4: Custom input/output memory locations and custom item counts across 64KB RAM', () => {
  const customCases = [
    {
      progHex: '1000',
      inHex: '4000',
      outHex: '5000',
      inputs: [0x25, 0x05, 0x18, 0x12, 0x30], // 5 numbers -> 05
      expected: 0x05,
    },
    {
      progHex: '2200',
      inHex: '2050',
      outHex: '3100',
      inputs: [0x80, 0x7f, 0xfe, 0x01, 0xff], // 5 numbers -> 01
      expected: 0x01,
    },
    {
      // Non-five quantity (8 numbers near top of 64KB address space)
      progHex: '0300',
      inHex: 'F100',
      outHex: 'FFE8',
      inputs: [0xaa, 0x99, 0x00, 0x77, 0xff, 0x12, 0x01, 0x34],
      expected: 0x00,
    },
  ];

  for (const cfg of customCases) {
    const pAddr = parseInt(cfg.progHex, 16);
    const remainingCount = cfg.inputs.length - 1;
    // Standard loop offsets from pAddr:
    // +0: LXI H,<in> (3), +3: MOV A,M (1), +4: INX H (1), +5: MVI B,<N-1> (2),
    // +7: MOV C,M (1), +8: CMP C (1), +9: JC <p+13> (3), +12: MOV A,C (1),
    // +13: INX H (1), +14: DCR B (1), +15: JNZ <p+7> (3), +18: STA <out> (3), +21: HLT (1)
    const lines = [
      `LXI H,${cfg.inHex}H`,
      'MOV A,M',
      'INX H',
      `MVI B,${formatHex2(remainingCount)}H`,
      'MOV C,M',
      'CMP C',
      `JC ${formatHex4(pAddr + 13)}H`,
      'MOV A,C',
      'INX H',
      'DCR B',
      `JNZ ${formatHex4(pAddr + 7)}H`,
      `STA ${cfg.outHex}H`,
      'HLT',
    ];

    const s = runSmallestWithInputs(lines, cfg.inputs, cfg.progHex, cfg.inHex);
    const outAddr = parseInt(cfg.outHex, 16);
    assert.equal(s.memory[outAddr], cfg.expected);

    // Ensure default 3000H was untouched
    assert.equal(s.memory[0x3000], 0x00);

    // Practice setup with 1-byte output reports clean non-overlapping span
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

test('Section 8: STEP execution mode tracks HL pointer, counter B, candidate C, current min A, CMP CY/Z, and PC', () => {
  let s = makeBootState();
  s = assembleLines(s, '2000', REFERENCE_PROGRAM);

  // Inputs at 2500..2504: [25, 05, 18, 12, 30]
  s = handleTrainerKey(s, 'M');
  s = typeString(s, '2500');
  s = handleTrainerKey(s, 'Enter');
  for (const v of [0x25, 0x05, 0x18, 0x12, 0x30]) {
    s = typeString(s, formatHex2(v));
    s = handleTrainerKey(s, 'Enter');
  }

  s = stepTrainerInstruction(s); // LXI H,2500
  assert.equal(((s.registers.H << 8) | s.registers.L), 0x2500);
  s = stepTrainerInstruction(s); // MOV A,M -> A=25 (initial min)
  assert.equal(s.registers.A, 0x25);
  s = stepTrainerInstruction(s); // INX H -> HL=2501
  assert.equal(((s.registers.H << 8) | s.registers.L), 0x2501);
  s = stepTrainerInstruction(s); // MVI B,04 -> B=04 (remaining count)
  assert.equal(s.registers.B, 0x04);
  s = stepTrainerInstruction(s); // MOV C,M -> C=05 (candidate)
  assert.equal(s.registers.C, 0x05);

  s = stepTrainerInstruction(s); // CMP C -> 25 vs 05 -> A > C, CY=0, Z=0
  const cmp1 = s.executionHistory[s.executionHistory.length - 1];
  assert.equal(cmp1.opcode, 0xb9);
  assert.equal(cmp1.operandInfo, 'C=05');
  assert.equal(getFlagsDecoded(cmp1.afterF).CY, 0);
  assert.equal(getFlagsDecoded(cmp1.afterF).Z, 0);

  s = stepTrainerInstruction(s); // JC 200D -> skipped because CY=0
  assert.equal(s.registers.PC, 0x200c);
  s = stepTrainerInstruction(s); // MOV A,C -> A updated to 05
  assert.equal(s.registers.A, 0x05);

  s = stepTrainerInstruction(s); // INX H -> 2502
  s = stepTrainerInstruction(s); // DCR B -> B=03
  assert.equal(s.registers.B, 0x03);
  s = stepTrainerInstruction(s); // JNZ 2007 -> loop back
  assert.equal(s.registers.PC, 0x2007);

  s = stepTrainerInstruction(s); // MOV C,M -> C=18
  s = stepTrainerInstruction(s); // CMP C -> 05 vs 18 -> A < C -> CY=1
  const cmp2 = s.executionHistory[s.executionHistory.length - 1];
  assert.equal(getFlagsDecoded(cmp2.afterF).CY, 1);

  s = stepTrainerInstruction(s); // JC 200D -> taken! retains A=05
  assert.equal(s.registers.PC, 0x200d);
  assert.equal(s.registers.A, 0x05);
});

test.after(async () => {
  await vite.close();
});
