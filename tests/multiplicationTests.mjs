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

function runMultiply(lines, n1, n2, startHex = '2000', in1Hex = '2050', in2Hex = '2051') {
  let s = makeBootState();
  s = assembleLines(s, startHex, lines);

  s = togglePower(s);
  s = togglePower(s);
  assert.equal(s.mode, 'BOOT');

  s = storeByte(s, in1Hex, n1);
  s = storeByte(s, in2Hex, n2);

  s = handleTrainerKey(s, 'G');
  s = typeString(s, startHex);
  s = handleTrainerKey(s, '.');
  assert.equal(s.flashMessage?.line1, 'EXECUTING...');
  s = clearFlashMessage(s);
  assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');
  assert.equal(s.registers.halted, true);
  return s;
}

const REFERENCE_MUL_PROGRAM = [
  'LDA 2050H',
  'MOV E,A',
  'MVI D,00H',
  'LDA 2051H',
  'MOV C,A',
  'LXI H,0000H',
  'MOV A,C',
  'ORA A',
  'JZ 2017H',
  'DAD D',
  'DCR C',
  'JMP 200DH',
  'SHLD 3000H',
  'HLT',
];

const MUL_VECTORS = [
  { a: 0x05, b: 0x03, prod: 0x000f },
  { a: 0x02, b: 0x04, prod: 0x0008 },
  { a: 0x0a, b: 0x0a, prod: 0x0064 },
  { a: 0x10, b: 0x10, prod: 0x0100 },
  { a: 0xff, b: 0x01, prod: 0x00ff },
  { a: 0xff, b: 0xff, prod: 0xfe01 },
  { a: 0x00, b: 0xff, prod: 0x0000 },
  { a: 0xff, b: 0x00, prod: 0x0000 },
  { a: 0x80, b: 0x02, prod: 0x0100 },
  { a: 0x12, b: 0x0a, prod: 0x00b4 },
  { a: 0x7f, b: 0x02, prod: 0x00fe },
];

test('Section 4: Required instructions including RLC/RRC/RAL/RAR and logical ops encode, decode, and set flags', () => {
  const instrs = [
    ['LDA 2050H', [0x3a, 0x50, 0x20], 'LDA 2050'],
    ['STA 3000H', [0x32, 0x00, 0x30], 'STA 3000'],
    ['LHLD 2050H', [0x2a, 0x50, 0x20], 'LHLD 2050'],
    ['SHLD 3000H', [0x22, 0x00, 0x30], 'SHLD 3000'],
    ['LXI H,0000H', [0x21, 0x00, 0x00], 'LXI H,0000'],
    ['MVI D,00H', [0x16, 0x00], 'MVI D,00'],
    ['MOV E,A', [0x5f], 'MOV E,A'],
    ['ADD B', [0x80], 'ADD B'],
    ['ADC D', [0x8a], 'ADC D'],
    ['SUB B', [0x90], 'SUB B'],
    ['SBB B', [0x98], 'SBB B'],
    ['INR B', [0x04], 'INR B'],
    ['DCR C', [0x0d], 'DCR C'],
    ['INX H', [0x23], 'INX H'],
    ['DCX H', [0x2b], 'DCX H'],
    ['DAD D', [0x19], 'DAD D'],
    ['ORA A', [0xb7], 'ORA A'],
    ['ORI 01H', [0xf6, 0x01], 'ORI 01'],
    ['ANA A', [0xa7], 'ANA A'],
    ['ANI 01H', [0xe6, 0x01], 'ANI 01'],
    ['XRA A', [0xaf], 'XRA A'],
    ['XRI FFH', [0xee, 0xff], 'XRI FF'],
    ['CMP C', [0xb9], 'CMP C'],
    ['JMP 200DH', [0xc3, 0x0d, 0x20], 'JMP 200D'],
    ['JZ 2017H', [0xca, 0x17, 0x20], 'JZ 2017'],
    ['JNZ 200DH', [0xc2, 0x0d, 0x20], 'JNZ 200D'],
    ['JC 2010H', [0xda, 0x10, 0x20], 'JC 2010'],
    ['JNC 2010H', [0xd2, 0x10, 0x20], 'JNC 2010'],
    ['RLC', [0x07], 'RLC'],
    ['RRC', [0x0f], 'RRC'],
    ['RAL', [0x17], 'RAL'],
    ['RAR', [0x1f], 'RAR'],
    ['HLT', [0x76], 'HLT'],
  ];

  const mem = createBlankMemory();
  for (const [asm, bytes, mnem] of instrs) {
    const res = assembleInstruction(asm);
    assert.equal(res.ok, true, `Failed assembling ${asm}: ${res.error}`);
    assert.deepEqual(res.bytes, bytes);
    res.bytes.forEach((b, i) => {
      mem[0x1000 + i] = b;
    });
    const dis = disassemble8085(mem, 0x1000);
    assert.equal(dis.length, bytes.length);
    assert.equal(dis.mnemonic, mnem);
  }

  // Verify rotate instructions update CY only and preserve S/Z/AC/P
  mem.set([0x07, 0x0f, 0x17, 0x1f], 0x2000); // RLC, RRC, RAL, RAR
  let r = createInitialRegisters(0x2000);
  r.A = 0x81; // 1000_0001
  r.F = 0xd6; // S=1, Z=1, AC=1, P=1, CY=0
  let step = stepCpu8085(r, mem); // RLC -> 0x03, CY=1
  assert.equal(step.regs.A, 0x03);
  assert.deepEqual(getFlagsDecoded(step.regs.F), { S: 1, Z: 1, AC: 1, P: 1, CY: 1 });

  step = stepCpu8085(step.regs, mem); // RRC on 0x03 -> 0x81, CY=1
  assert.equal(step.regs.A, 0x81);
  assert.equal(getFlagsDecoded(step.regs.F).CY, 1);

  step = stepCpu8085(step.regs, mem); // RAL on 0x81 with CY=1 -> 0x03, CY=1
  assert.equal(step.regs.A, 0x03);
  assert.equal(getFlagsDecoded(step.regs.F).CY, 1);

  step = stepCpu8085(step.regs, mem); // RAR on 0x03 with CY=1 -> 0x81, CY=1
  assert.equal(step.regs.A, 0x81);
  assert.equal(getFlagsDecoded(step.regs.F).CY, 1);
});

test('Section 3, 6 & 7: Reference multiplication LCD entry, 0- prefix, exact machine code, disasm, and all 11 vectors', () => {
  const steps = [
    ['2000', 'LDA', ' 0-', '2050', [0x3a, 0x50, 0x20], '2003', 'LDA 2050'],
    ['2003', 'MOV E,A', null, null, [0x5f], '2004', 'MOV E,A'],
    ['2004', 'MVI D,00H', null, null, [0x16, 0x00], '2006', 'MVI D,00'],
    ['2006', 'LDA', ' 0-', '2051', [0x3a, 0x51, 0x20], '2009', 'LDA 2051'],
    ['2009', 'MOV C,A', null, null, [0x4f], '200A', 'MOV C,A'],
    ['200A', 'LXI H', ' 0-', '0000', [0x21, 0x00, 0x00], '200D', 'LXI H,0000'],
    ['200D', 'MOV A,C', null, null, [0x79], '200E', 'MOV A,C'],
    ['200E', 'ORA A', null, null, [0xb7], '200F', 'ORA A'],
    ['200F', 'JZ', ' 0-', '2017', [0xca, 0x17, 0x20], '2012', 'JZ 2017'],
    ['2012', 'DAD D', null, null, [0x19], '2013', 'DAD D'],
    ['2013', 'DCR C', null, null, [0x0d], '2014', 'DCR C'],
    ['2014', 'JMP', ' 0-', '200D', [0xc3, 0x0d, 0x20], '2017', 'JMP 200D'],
    ['2017', 'SHLD', ' 0-', '3000', [0x22, 0x00, 0x30], '201A', 'SHLD 3000'],
    ['201A', 'HLT', null, null, [0x76], '201B', 'HLT'],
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

  assert.deepEqual(Array.from(s.memory.slice(0x2000, 0x201b)), [
    0x3a, 0x50, 0x20,
    0x5f,
    0x16, 0x00,
    0x3a, 0x51, 0x20,
    0x4f,
    0x21, 0x00, 0x00,
    0x79,
    0xb7,
    0xca, 0x17, 0x20,
    0x19,
    0x0d,
    0xc3, 0x0d, 0x20,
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

  // Execute across all 11 vectors via full trainer workflow and verify M3000/M3001
  for (const vec of MUL_VECTORS) {
    const runState = runMultiply(REFERENCE_MUL_PROGRAM, vec.a, vec.b);
    const expLo = vec.prod & 0xff;
    const expHi = (vec.prod >> 8) & 0xff;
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

test('Section 2 Methods 1-5: ADD/ADC loop, BC/DE/HL pairs, Binary Shift-and-Add, and Memory-based multiplication', () => {
  // Method 2: Repeated addition using ADD (low byte) + ADC (high byte carry propagation)
  const methodAddAdc = [
    'LDA 2050H', // 2000 (3)
    'MOV E,A',   // 2003 (1) -> E = multiplicand
    'LDA 2051H', // 2004 (3)
    'MOV B,A',   // 2007 (1) -> B = counter
    'MVI C,00H', // 2008 (2) -> C = low product
    'MVI D,00H', // 200A (2) -> D = high product
    'MOV A,B',   // 200C (1) -> loop @ 200C
    'ORA A',     // 200D (1)
    'JZ 201BH',  // 200E (3)
    'MOV A,C',   // 2011 (1)
    'ADD E',     // 2012 (1)
    'MOV C,A',   // 2013 (1)
    'MVI A,00H', // 2014 (2) -> preserves CY
    'ADC D',     // 2016 (1)
    'MOV D,A',   // 2017 (1)
    'DCR B',     // 2018 (1)
    'JMP 200CH', // 2019 (3)
    'MOV A,C',   // 201C? Wait: 2019 + 3 = 201C -> fix JZ target below!
  ];
  void methodAddAdc;

  const methodAddAdcFixed = [
    'LDA 2050H', // 2000 (3)
    'MOV E,A',   // 2003 (1)
    'LDA 2051H', // 2004 (3)
    'MOV B,A',   // 2007 (1)
    'MVI C,00H', // 2008 (2)
    'MVI D,00H', // 200A (2)
    'MOV A,B',   // 200C (1)
    'ORA A',     // 200D (1)
    'JZ 201CH',  // 200E (3)
    'MOV A,C',   // 2011 (1)
    'ADD E',     // 2012 (1)
    'MOV C,A',   // 2013 (1)
    'MVI A,00H', // 2014 (2)
    'ADC D',     // 2016 (1)
    'MOV D,A',   // 2017 (1)
    'DCR B',     // 2018 (1)
    'JMP 200CH', // 2019 (3) -> next 201C
    'MOV A,C',   // 201C (1)
    'STA 3000H', // 201D (3)
    'MOV A,D',   // 2020 (1)
    'STA 3001H', // 2021 (3)
    'HLT',       // 2024 (1)
  ];

  // Method 3: Multiplication using BC (multiplicand), D (multiplier), HL (product) with DAD B
  const methodRegisterPairs = [
    'LDA 2050H', // 2000 (3)
    'MOV C,A',   // 2003 (1)
    'MVI B,00H', // 2004 (2) -> BC = multiplicand
    'LDA 2051H', // 2006 (3)
    'MOV D,A',   // 2009 (1) -> D = multiplier
    'LXI H,0000H', // 200A (3) -> HL = product
    'MOV A,D',   // 200D (1)
    'ORA A',     // 200E (1)
    'JZ 2017H',  // 200F (3)
    'DAD B',     // 2012 (1)
    'DCR D',     // 2013 (1)
    'JMP 200DH', // 2014 (3)
    'SHLD 3000H', // 2017 (3)
    'HLT',       // 201A (1)
  ];

  // Method 4: Binary shift-and-add multiplication (8 iterations using DAD H, RLC, JNC, DAD D)
  const methodShiftAndAdd = [
    'LDA 2050H',   // 2000 (3)
    'MOV E,A',     // 2003 (1)
    'MVI D,00H',   // 2004 (2) -> DE = 16-bit multiplicand
    'LDA 2051H',   // 2006 (3)
    'MOV C,A',     // 2009 (1) -> C = multiplier bits
    'LXI H,0000H', // 200A (3) -> HL = 16-bit product
    'MVI B,08H',   // 200D (2) -> 8 bits
    'DAD H',       // 200F (1) -> loop @ 200F: shift HL left 1
    'MOV A,C',     // 2010 (1)
    'RLC',         // 2011 (1) -> MSB into CY
    'MOV C,A',     // 2012 (1)
    'JNC 2017H',   // 2013 (3) -> skip DAD D if bit=0
    'DAD D',       // 2016 (1) -> add DE if bit=1
    'DCR B',       // 2017 (1)
    'JNZ 200FH',   // 2018 (3)
    'SHLD 3000H',  // 201B (3)
    'HLT',         // 201E (1)
  ];

  // Method 5: Memory-based multiplication using HL pointer + intermediate RAM partial product at 3000H..3001H
  const methodMemoryBased = [
    'LXI H,0000H', // 2000 (3)
    'SHLD 3000H',  // 2003 (3) -> RAM [3000..3001] = 0000H
    'LXI H,2050H', // 2006 (3)
    'MOV E,M',     // 2009 (1) -> E = [2050]
    'INX H',       // 200A (1)
    'MOV B,M',     // 200B (1) -> B = [2051] counter
    'MOV A,B',     // 200C (1) -> loop @ 200C
    'ORA A',       // 200D (1)
    'JZ 201EH',    // 200E (3)
    'LXI H,3000H', // 2011 (3)
    'MOV A,M',     // 2014 (1)
    'ADD E',       // 2015 (1)
    'MOV M,A',     // 2016 (1)
    'INX H',       // 2017 (1) -> preserves CY
    'MVI A,00H',   // 2018 (2)
    'ADC M',       // 201A (1)
    'MOV M,A',     // 201B (1)
    'DCR B',       // 201C (1)
    'JNZ 2011H',   // 201D (3) -> wait: after loop check, let's check address math cleanly
  ];
  void methodMemoryBased;

  // Clean memory-based method: check JZ first, then update RAM [3000..3001] with HL pointer
  const methodMemoryClean = [
    'LXI H,0000H', // 2000 (3)
    'SHLD 3000H',  // 2003 (3)
    'LXI H,2050H', // 2006 (3)
    'MOV E,M',     // 2009 (1)
    'INX H',       // 200A (1)
    'MOV B,M',     // 200B (1) -> B = [2051]
    'MOV A,B',     // 200C (1)
    'ORA A',       // 200D (1)
    'JZ 2022H',    // 200E (3)
    'LXI H,3000H', // 2011 (3) -> add loop @ 2011
    'MOV A,M',     // 2014 (1)
    'ADD E',       // 2015 (1)
    'MOV M,A',     // 2016 (1)
    'INX H',       // 2017 (1)
    'MVI A,00H',   // 2018 (2)
    'ADC M',       // 201A (1)
    'MOV M,A',     // 201B (1)
    'DCR B',       // 201C (1)
    'JNZ 2011H',   // 201D (3) -> 2020
    'HLT',         // 2020 (1) -> update JZ target to 2020H!
  ];
  methodMemoryClean[8] = 'JZ 2020H';

  const methods = [
    ['Method 2 (ADD + ADC loop)', methodAddAdcFixed],
    ['Method 3 (BC/D/HL pairs + DAD B)', methodRegisterPairs],
    ['Method 4 (Binary Shift-and-Add)', methodShiftAndAdd],
    ['Method 5 (HL pointer + RAM partial sum)', methodMemoryClean],
  ];

  for (const [label, lines] of methods) {
    for (const vec of MUL_VECTORS) {
      const s = runMultiply(lines, vec.a, vec.b);
      assert.equal(s.memory[0x3000], vec.prod & 0xff, `${label} lo mismatch for ${vec.a}*${vec.b}`);
      assert.equal(s.memory[0x3001], (vec.prod >> 8) & 0xff, `${label} hi mismatch for ${vec.a}*${vec.b}`);
    }
  }
});

test('Section 5: Custom memory locations & Practice Setup with 1-byte separate inputs and 2-byte output', () => {
  const customCases = [
    {
      progHex: '1400',
      in1Hex: '2500',
      in2Hex: '2501',
      outHex: '3500',
      a: 0xff,
      b: 0xff,
      prod: 0xfe01,
      contiguousCount: '2',
      separateSecond: undefined,
    },
    {
      progHex: '2200',
      in1Hex: '4000',
      in2Hex: '4100',
      outHex: '5000',
      a: 0x12,
      b: 0x0a,
      prod: 0x00b4,
      contiguousCount: '1',
      separateSecond: '4100',
    },
    {
      progHex: '0800',
      in1Hex: 'F100',
      in2Hex: 'F200',
      outHex: 'FFE0',
      a: 0x80,
      b: 0x02,
      prod: 0x0100,
      contiguousCount: '1',
      separateSecond: 'F200',
    },
  ];

  for (const cfg of customCases) {
    const pAddr = parseInt(cfg.progHex, 16);
    const outAddr = parseInt(cfg.outHex, 16);
    // Reference DAD program offsets from pAddr:
    // +0: LDA in1 (3), +3: MOV E,A (1), +4: MVI D,00 (2), +6: LDA in2 (3), +9: MOV C,A (1),
    // +10: LXI H,0000 (3), +13: MOV A,C (1), +14: ORA A (1), +15: JZ p+23 (3),
    // +18: DAD D (1), +19: DCR C (1), +20: JMP p+13 (3), +23: SHLD out (3), +26: HLT (1)
    const lines = [
      `LDA ${cfg.in1Hex}H`,
      'MOV E,A',
      'MVI D,00H',
      `LDA ${cfg.in2Hex}H`,
      'MOV C,A',
      'LXI H,0000H',
      'MOV A,C',
      'ORA A',
      `JZ ${formatHex4(pAddr + 23)}H`,
      'DAD D',
      'DCR C',
      `JMP ${formatHex4(pAddr + 13)}H`,
      `SHLD ${cfg.outHex}H`,
      'HLT',
    ];

    const s = runMultiply(lines, cfg.a, cfg.b, cfg.progHex, cfg.in1Hex, cfg.in2Hex);
    assert.equal(s.memory[outAddr], cfg.prod & 0xff);
    assert.equal(s.memory[outAddr + 1], (cfg.prod >> 8) & 0xff);
    assert.equal(s.memory[0x3000], 0x00);

    const analysis = analyzePracticeSetup(
      {
        programStartHex: cfg.progHex,
        inputStartHex: cfg.in1Hex,
        countInput: cfg.contiguousCount,
        secondInputStartHex: cfg.separateSecond,
        resultStartHex: cfg.outHex,
        outputCountInput: '2',
      },
      s.memory,
      s.sourceLines
    );
    assert.equal(analysis.valid, true);
    assert.equal(analysis.overlaps.length, 0);
    if (cfg.separateSecond) {
      assert.equal(analysis.secondInputSpan?.length, 1);
    }
  }
});

test('Section 8 & 9: STEP execution traces multiplicand DE, multiplier/counter C, product HL, DAD D, CY/Z flags, and SHLD writes', () => {
  let s = makeBootState();
  s = assembleLines(s, '2000', REFERENCE_MUL_PROGRAM);
  s = storeByte(s, '2050', 0x05);
  s = storeByte(s, '2051', 0x03);

  s = stepTrainerInstruction(s); // LDA 2050 -> A=05
  assert.deepEqual(s.executionHistory[0].memReads, [{ addr: 0x2050, value: 0x05 }]);
  s = stepTrainerInstruction(s); // MOV E,A -> E=05
  s = stepTrainerInstruction(s); // MVI D,00 -> DE=0005
  assert.equal(((s.registers.D << 8) | s.registers.E), 0x0005);
  s = stepTrainerInstruction(s); // LDA 2051 -> A=03
  s = stepTrainerInstruction(s); // MOV C,A -> C=03
  assert.equal(s.registers.C, 0x03);
  s = stepTrainerInstruction(s); // LXI H,0000 -> HL=0000
  assert.equal(((s.registers.H << 8) | s.registers.L), 0x0000);

  // Iteration 1: 0000 + 0005 = 0005, C=02
  s = stepTrainerInstruction(s); // MOV A,C
  s = stepTrainerInstruction(s); // ORA A -> Z=0
  assert.equal(getFlagsDecoded(s.registers.F).Z, 0);
  s = stepTrainerInstruction(s); // JZ -> not taken
  s = stepTrainerInstruction(s); // DAD D -> HL=0005
  const dad1 = s.executionHistory[s.executionHistory.length - 1];
  assert.equal(dad1.opcode, 0x19);
  assert.equal(dad1.afterHL, 0x0005);
  s = stepTrainerInstruction(s); // DCR C -> C=02
  assert.equal(s.registers.C, 0x02);
  s = stepTrainerInstruction(s); // JMP 200D

  // Step through remaining iterations to HLT
  while (!s.registers.halted) {
    s = stepTrainerInstruction(s);
  }
  assert.equal(((s.registers.H << 8) | s.registers.L), 0x000f);
  assert.equal(s.registers.C, 0x00);
  assert.equal(getFlagsDecoded(s.registers.F).Z, 1);
  assert.equal(s.memory[0x3000], 0x0f);
  assert.equal(s.memory[0x3001], 0x00);
});

test.after(async () => {
  await vite.close();
});
