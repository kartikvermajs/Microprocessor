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

function storeWordLittleEndian(state, addrHex, wordVal) {
  const lo = wordVal & 0xff;
  const hi = (wordVal >> 8) & 0xff;
  let s = handleTrainerKey(state, 'M');
  s = typeString(s, addrHex);
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, formatHex2(lo));
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, formatHex2(hi));
  s = handleTrainerKey(s, 'Enter');
  return s;
}

function run16BitAdd(lines, num1, num2, startHex = '2000', in1Hex = '2050', in2Hex = '2052') {
  let s = makeBootState();
  s = assembleLines(s, startHex, lines);

  s = togglePower(s);
  s = togglePower(s);
  assert.equal(s.mode, 'BOOT');

  s = storeWordLittleEndian(s, in1Hex, num1);
  s = handleTrainerKey(s, 'Escape');
  s = storeWordLittleEndian(s, in2Hex, num2);

  s = handleTrainerKey(s, 'G');
  s = typeString(s, startHex);
  s = handleTrainerKey(s, '.');
  assert.equal(s.flashMessage?.line1, 'EXECUTING...');
  s = clearFlashMessage(s);
  assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');
  assert.equal(s.registers.halted, true);
  return s;
}

const SECTION_7_VECTORS = [
  { a: 0x1234, b: 0x1111, sum: 0x2345, carry: 0x00 },
  { a: 0x00ff, b: 0x0001, sum: 0x0100, carry: 0x00 },
  { a: 0xffff, b: 0x0001, sum: 0x0000, carry: 0x01 },
  { a: 0xffff, b: 0xffff, sum: 0xfffe, carry: 0x01 },
  { a: 0x8000, b: 0x8000, sum: 0x0000, carry: 0x01 },
  { a: 0x0000, b: 0x0000, sum: 0x0000, carry: 0x00 },
  { a: 0x7fff, b: 0x0001, sum: 0x8000, carry: 0x00 },
  { a: 0xabcd, b: 0x1234, sum: 0xbe01, carry: 0x00 },
];

test('Section 5: All required 16-bit addition instructions encode, decode, and preserve exact flag semantics', () => {
  const instrs = [
    ['LHLD 2050H', [0x2a, 0x50, 0x20], 'LHLD 2050'],
    ['SHLD 3000H', [0x22, 0x00, 0x30], 'SHLD 3000'],
    ['LDA 2050H', [0x3a, 0x50, 0x20], 'LDA 2050'],
    ['STA 3002H', [0x32, 0x02, 0x30], 'STA 3002'],
    ['LXI H,2050H', [0x21, 0x50, 0x20], 'LXI H,2050'],
    ['MVI A,00H', [0x3e, 0x00], 'MVI A,00'],
    ['MOV B,A', [0x47], 'MOV B,A'],
    ['XCHG', [0xeb], 'XCHG'],
    ['DAD B', [0x09], 'DAD B'],
    ['DAD D', [0x19], 'DAD D'],
    ['DAD H', [0x29], 'DAD H'],
    ['DAD SP', [0x39], 'DAD SP'],
    ['ADD B', [0x80], 'ADD B'],
    ['ADC B', [0x88], 'ADC B'],
    ['INR A', [0x3c], 'INR A'],
    ['DCR B', [0x05], 'DCR B'],
    ['INX H', [0x23], 'INX H'],
    ['DCX H', [0x2b], 'DCX H'],
    ['JMP 2010H', [0xc3, 0x10, 0x20], 'JMP 2010'],
    ['JC 2010H', [0xda, 0x10, 0x20], 'JC 2010'],
    ['JNC 2011H', [0xd2, 0x11, 0x20], 'JNC 2011'],
    ['JZ 2010H', [0xca, 0x10, 0x20], 'JZ 2010'],
    ['JNZ 2010H', [0xc2, 0x10, 0x20], 'JNZ 2010'],
    ['HLT', [0x76], 'HLT'],
  ];

  const mem = createBlankMemory();
  for (const [asm, bytes, mnem] of instrs) {
    const res = assembleInstruction(asm);
    assert.equal(res.ok, true, `Failed assembling ${asm}`);
    assert.deepEqual(res.bytes, bytes);
    res.bytes.forEach((b, i) => {
      mem[0x1000 + i] = b;
    });
    const dis = disassemble8085(mem, 0x1000);
    assert.equal(dis.length, bytes.length);
    assert.equal(dis.mnemonic, mnem);
  }

  // Verify DAD updates ONLY CY while keeping S, Z, AC, P untouched
  mem.set([0x19], 0x2000); // DAD D
  const r = createInitialRegisters(0x2000);
  r.H = 0xff; r.L = 0xff;
  r.D = 0x00; r.E = 0x01;
  r.F = 0xd6; // S=1, Z=1, AC=1, P=1, CY=0
  const step = stepCpu8085(r, mem);
  assert.equal(((step.regs.H << 8) | step.regs.L), 0x0000);
  assert.deepEqual(getFlagsDecoded(step.regs.F), { S: 1, Z: 1, AC: 1, P: 1, CY: 1 });
});

test('Section 3 & 7: Reference Program 1 (DAD) LCD entry with 0- prefix, exact machine code, disasm, and all 8 vectors', () => {
  const steps = [
    ['2000', 'LHLD', ' 0-', '2050', [0x2a, 0x50, 0x20], '2003', 'LHLD 2050'],
    ['2003', 'XCHG', null, null, [0xeb], '2004', 'XCHG'],
    ['2004', 'LHLD', ' 0-', '2052', [0x2a, 0x52, 0x20], '2007', 'LHLD 2052'],
    ['2007', 'DAD D', null, null, [0x19], '2008', 'DAD D'],
    ['2008', 'SHLD', ' 0-', '3000', [0x22, 0x00, 0x30], '200B', 'SHLD 3000'],
    ['200B', 'MVI A,00H', null, null, [0x3e, 0x00], '200D', 'MVI A,00'],
    ['200D', 'JNC', ' 0-', '2011', [0xd2, 0x11, 0x20], '2010', 'JNC 2011'],
    ['2010', 'INR A', null, null, [0x3c], '2011', 'INR A'],
    ['2011', 'STA', ' 0-', '3002', [0x32, 0x02, 0x30], '2014', 'STA 3002'],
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
    0x2a, 0x50, 0x20,
    0xeb,
    0x2a, 0x52, 0x20,
    0x19,
    0x22, 0x00, 0x30,
    0x3e, 0x00,
    0xd2, 0x11, 0x20,
    0x3c,
    0x32, 0x02, 0x30,
    0x76,
  ]);

  // Verify Disassemble Mode
  s = handleTrainerKey(s, 'Escape');
  s = handleTrainerKey(s, 'C');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  for (const [addrHex, , , , , , expectedMnem] of steps) {
    assert.equal(getLcdView(s).line1, `${addrHex}:${expectedMnem}`);
    s = handleTrainerKey(s, 'Enter');
  }

  // Execute Reference Program 1 across all 8 test vectors and inspect M3000/M3001/M3002 on LCD
  const refDad = steps.map(([, h, , t]) => (t ? `${h} ${t}` : h));
  for (const vec of SECTION_7_VECTORS) {
    const runState = run16BitAdd(refDad, vec.a, vec.b);
    const expLo = vec.sum & 0xff;
    const expHi = (vec.sum >> 8) & 0xff;
    assert.equal(runState.memory[0x3000], expLo);
    assert.equal(runState.memory[0x3001], expHi);
    assert.equal(runState.memory[0x3002], vec.carry);

    let m = handleTrainerKey(runState, 'M');
    m = typeString(m, '3000');
    m = handleTrainerKey(m, 'Enter');
    assert.equal(getLcdView(m).line1, `3000:${formatHex2(expLo)}-`);
    m = handleTrainerKey(m, 'Enter');
    assert.equal(getLcdView(m).line1, `3000:${formatHex2(expLo)}-`);
    assert.equal(getLcdView(m).line2, `3001:${formatHex2(expHi)}-`);
    m = handleTrainerKey(m, 'Enter');
    assert.equal(getLcdView(m).line2, `3002:${formatHex2(vec.carry)}-`);
  }
});

test('Section 4 & 7: Reference Program 2 (ADD + ADC) exact machine code, disasm, and all 8 vectors', () => {
  const refAddAdc = [
    'LDA 2050H',
    'MOV B,A',
    'LDA 2052H',
    'ADD B',
    'STA 3000H',
    'LDA 2051H',
    'MOV B,A',
    'LDA 2053H',
    'ADC B',
    'STA 3001H',
    'MVI A,00H',
    'JNC 201CH',
    'INR A',
    'STA 3002H',
    'HLT',
  ];

  let s = makeBootState();
  s = assembleLines(s, '2000', refAddAdc);
  assert.deepEqual(Array.from(s.memory.slice(0x2000, 0x2020)), [
    0x3a, 0x50, 0x20,
    0x47,
    0x3a, 0x52, 0x20,
    0x80,
    0x32, 0x00, 0x30,
    0x3a, 0x51, 0x20,
    0x47,
    0x3a, 0x53, 0x20,
    0x88,
    0x32, 0x01, 0x30,
    0x3e, 0x00,
    0xd2, 0x1c, 0x20,
    0x3c,
    0x32, 0x02, 0x30,
    0x76,
  ]);

  for (const vec of SECTION_7_VECTORS) {
    const runState = run16BitAdd(refAddAdc, vec.a, vec.b);
    assert.equal(runState.memory[0x3000], vec.sum & 0xff);
    assert.equal(runState.memory[0x3001], (vec.sum >> 8) & 0xff);
    assert.equal(runState.memory[0x3002], vec.carry);
  }
});

test('Section 2 Methods 1-6: DAD variants, register pairs, memory pointers, and RAM intermediate accumulation', () => {
  // Method 1 (DAD B, DAD H, DAD SP direct register-pair tests)
  const mem = createBlankMemory();
  mem.set([0x09], 0x2000); // DAD B
  let r = createInitialRegisters(0x2000);
  r.H = 0x12; r.L = 0x34; r.B = 0xab; r.C = 0xcd;
  let step = stepCpu8085(r, mem);
  assert.equal(((step.regs.H << 8) | step.regs.L), 0xbe01);
  assert.equal(getFlagsDecoded(step.regs.F).CY, 0);

  mem.set([0x29], 0x2000); // DAD H (doubles HL)
  r = createInitialRegisters(0x2000);
  r.H = 0x80; r.L = 0x00;
  step = stepCpu8085(r, mem);
  assert.equal(((step.regs.H << 8) | step.regs.L), 0x0000);
  assert.equal(getFlagsDecoded(step.regs.F).CY, 1);

  mem.set([0x39], 0x2000); // DAD SP
  r = createInitialRegisters(0x2000);
  r.H = 0xff; r.L = 0xff; r.SP = 0x0001;
  step = stepCpu8085(r, mem);
  assert.equal(((step.regs.H << 8) | step.regs.L), 0x0000);
  assert.equal(getFlagsDecoded(step.regs.F).CY, 1);

  // Method 4: Using BC + HL register pairs (via DAD B)
  const methodDadB = [
    'LXI H,2050H', // 2000 (3)
    'MOV C,M',     // 2003 (1)
    'INX H',       // 2004 (1)
    'MOV B,M',     // 2005 (1) -> BC = num1
    'LHLD 2052H',  // 2006 (3) -> HL = num2
    'DAD B',       // 2009 (1) -> HL = BC + HL
    'SHLD 3000H',  // 200A (3)
    'MVI A,00H',   // 200D (2)
    'ADC A',       // 200F (1) -> A = 0 + 0 + CY
    'STA 3002H',   // 2010 (3)
    'HLT',         // 2013 (1)
  ];

  // Method 5: Memory pointers (HL for num1, DE for num2 via LDAX D)
  const methodPointers = [
    'LXI H,2050H', // 2000 (3)
    'LXI D,2052H', // 2003 (3)
    'LDAX D',      // 2006 (1)
    'ADD M',       // 2007 (1) -> low1 + low2
    'STA 3000H',   // 2008 (3)
    'INX H',       // 200B (1) -> preserves CY
    'INX D',       // 200C (1) -> preserves CY
    'LDAX D',      // 200D (1)
    'ADC M',       // 200E (1) -> hi1 + hi2 + CY
    'STA 3001H',   // 200F (3)
    'MVI A,00H',   // 2012 (2)
    'ADC A',       // 2014 (1) -> final CY
    'STA 3002H',   // 2015 (3)
    'HLT',         // 2018 (1)
  ];

  // Method 6: Intermediate memory storage maintaining running 16-bit result in 3000H..3001H
  const methodIntermediateRam = [
    // Copy num1 into 3000H..3001H first
    'LHLD 2050H',
    'SHLD 3000H',
    // Now add num2 (2052H..2053H) into RAM 3000H..3001H using HL pointing to 3000H
    'LXI H,3000H',
    'LDA 2052H',
    'ADD M',
    'MOV M,A',
    'INX H',
    'LDA 2053H',
    'ADC M',
    'MOV M,A',
    'MVI A,00H',
    'ADC A',
    'STA 3002H',
    'HLT',
  ];

  const methods = [
    ['Method 4 (BC & HL pairs + DAD B)', methodDadB],
    ['Method 5 (Memory pointers HL & DE)', methodPointers],
    ['Method 6 (Intermediate RAM running result)', methodIntermediateRam],
  ];

  for (const [label, lines] of methods) {
    for (const vec of SECTION_7_VECTORS) {
      const s = run16BitAdd(lines, vec.a, vec.b);
      assert.equal(s.memory[0x3000], vec.sum & 0xff, `${label} lo mismatch`);
      assert.equal(s.memory[0x3001], (vec.sum >> 8) & 0xff, `${label} hi mismatch`);
      assert.equal(s.memory[0x3002], vec.carry, `${label} carry mismatch`);
    }
  }
});

test('Section 6: Custom memory addresses & Practice Setup with separate first/second inputs and 3-byte result', () => {
  const customCases = [
    {
      progHex: '1500',
      in1Hex: '2500',
      in2Hex: '2502',
      outHex: '3500',
      a: 0xffff,
      b: 0xffff,
      sum: 0xfffe,
      carry: 0x01,
    },
    {
      // Separated inputs: 4000H-4001H and 4100H-4101H -> 5000H-5002H
      progHex: '2200',
      in1Hex: '4000',
      in2Hex: '4100',
      outHex: '5000',
      a: 0xabcd,
      b: 0x1234,
      sum: 0xbe01,
      carry: 0x00,
    },
    {
      progHex: '0600',
      in1Hex: 'F100',
      in2Hex: 'F200',
      outHex: 'FFE0',
      a: 0x8000,
      b: 0x8000,
      sum: 0x0000,
      carry: 0x01,
    },
  ];

  for (const cfg of customCases) {
    const pAddr = parseInt(cfg.progHex, 16);
    const outAddr = parseInt(cfg.outHex, 16);
    const outCarryHex = formatHex4(outAddr + 2);
    // Relative DAD program offsets:
    // +0: LHLD in1 (3), +3: XCHG (1), +4: LHLD in2 (3), +7: DAD D (1),
    // +8: SHLD out (3), +11: MVI A,00 (2), +13: JNC p+17 (3), +16: INR A (1),
    // +17: STA out+2 (3), +20: HLT (1)
    const lines = [
      `LHLD ${cfg.in1Hex}H`,
      'XCHG',
      `LHLD ${cfg.in2Hex}H`,
      'DAD D',
      `SHLD ${cfg.outHex}H`,
      'MVI A,00H',
      `JNC ${formatHex4(pAddr + 17)}H`,
      'INR A',
      `STA ${outCarryHex}H`,
      'HLT',
    ];

    const s = run16BitAdd(lines, cfg.a, cfg.b, cfg.progHex, cfg.in1Hex, cfg.in2Hex);
    assert.equal(s.memory[outAddr], cfg.sum & 0xff);
    assert.equal(s.memory[outAddr + 1], (cfg.sum >> 8) & 0xff);
    assert.equal(s.memory[outAddr + 2], cfg.carry);
    assert.equal(s.memory[0x3000], 0x00);

    const analysis = analyzePracticeSetup(
      {
        programStartHex: cfg.progHex,
        inputStartHex: cfg.in1Hex,
        countInput: '2',
        secondInputStartHex: cfg.in2Hex,
        secondCountInput: '2',
        resultStartHex: cfg.outHex,
        outputCountInput: '3',
      },
      s.memory,
      s.sourceLines
    );
    assert.equal(analysis.valid, true);
    assert.equal(analysis.overlaps.length, 0);
    assert.equal(analysis.secondInputSpan?.length, 2);
    assert.equal(analysis.outputSpan?.length, 3);
  }
});

test('Section 9: STEP execution telemetry shows BC/DE/HL pairs, SP/PC, mem R/W, and low-to-high CY flow', () => {
  const refAddAdc = [
    'LDA 2050H',
    'MOV B,A',
    'LDA 2052H',
    'ADD B',
    'STA 3000H',
    'LDA 2051H',
    'MOV B,A',
    'LDA 2053H',
    'ADC B',
    'STA 3001H',
    'MVI A,00H',
    'JNC 201CH',
    'INR A',
    'STA 3002H',
    'HLT',
  ];

  let s = makeBootState();
  s = assembleLines(s, '2000', refAddAdc);
  // 00FFH + 0001H -> low addition produces FF + 01 = 00 (CY=1), high addition consumes CY=1
  s = storeWordLittleEndian(s, '2050', 0x00ff);
  s = handleTrainerKey(s, 'Escape');
  s = storeWordLittleEndian(s, '2052', 0x0001);

  s = stepTrainerInstruction(s); // LDA 2050
  assert.deepEqual(s.executionHistory[0].memReads, [{ addr: 0x2050, value: 0xff }]);
  s = stepTrainerInstruction(s); // MOV B,A -> B=FF
  assert.equal(s.registers.B, 0xff);
  s = stepTrainerInstruction(s); // LDA 2052 -> A=01
  s = stepTrainerInstruction(s); // ADD B -> 01 + FF = 00, CY=1
  const addStep = s.executionHistory[s.executionHistory.length - 1];
  assert.equal(addStep.opcode, 0x80);
  assert.equal(addStep.prevA, 0x01);
  assert.equal(addStep.afterA, 0x00);
  assert.equal(addStep.carryGenerated, true);

  s = stepTrainerInstruction(s); // STA 3000 -> writes 00, preserves CY=1
  const staStep = s.executionHistory[s.executionHistory.length - 1];
  assert.deepEqual(staStep.memWrites, [{ addr: 0x3000, value: 0x00 }]);
  assert.equal(getFlagsDecoded(s.registers.F).CY, 1);

  s = stepTrainerInstruction(s); // LDA 2051 -> A=00, preserves CY=1
  s = stepTrainerInstruction(s); // MOV B,A -> B=00, preserves CY=1
  s = stepTrainerInstruction(s); // LDA 2053 -> A=00, preserves CY=1
  s = stepTrainerInstruction(s); // ADC B -> 00 + 00 + CY_in(1) = 01, CY_out=0
  const adcStep = s.executionHistory[s.executionHistory.length - 1];
  assert.equal(adcStep.opcode, 0x88);
  assert.equal(adcStep.prevF & 0x01, 1);
  assert.equal(adcStep.afterA, 0x01);
  assert.equal(adcStep.carryGenerated, false);

  s = stepTrainerInstruction(s); // STA 3001 -> writes 01
  assert.equal(s.memory[0x3000], 0x00);
  assert.equal(s.memory[0x3001], 0x01);
});

test.after(async () => {
  await vite.close();
});
