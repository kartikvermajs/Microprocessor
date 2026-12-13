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
const stateMod = await vite.ssrLoadModule('/src/simulator/trainerState.ts');
const cmdMod = await vite.ssrLoadModule('/src/simulator/commandProcessor.ts');
const practiceMod = await vite.ssrLoadModule('/src/simulator/practiceSetup.ts');

const { createBlankMemory, formatHex2, formatHex4 } = memMod;
const { assembleInstruction } = asmMod;
const { disassemble8085 } = disMod;
const { createInitialTrainerState, getLcdView } = stateMod;
const {
  clearFlashMessage,
  handleTrainerKey,
  inspectMemoryAddress,
  pressResetButton,
  startAssemblyAtAddress,
  togglePower,
} = cmdMod;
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

function assembleLinesViaTrainer(state, startHex, lines) {
  let s = handleTrainerKey(state, '1');
  s = handleTrainerKey(s, 'A');
  s = typeString(s, startHex);
  s = handleTrainerKey(s, 'Enter');
  for (const line of lines) {
    s = typeString(s, line);
    assert.equal(s.asmStatus, null, `Unexpected error typing ${line}`);
    s = handleTrainerKey(s, 'Enter');
    assert.ok(
      !s.asmStatus || !s.asmStatus.startsWith('ERR:'),
      `Assembly failed for "${line}": ${s.asmStatus}`
    );
  }
  return s;
}

function storeArrayViaMemoryMode(state, startHex, values) {
  let s = handleTrainerKey(state, 'Escape');
  s = handleTrainerKey(s, 'M');
  s = typeString(s, startHex);
  s = handleTrainerKey(s, 'Enter');
  for (const v of values) {
    s = typeString(s, formatHex2(v));
    s = handleTrainerKey(s, 'Enter');
  }
  return s;
}

function readMemoryViaLcd(state, addrHex) {
  let s = handleTrainerKey(state, 'M');
  s = typeString(s, addrHex);
  s = handleTrainerKey(s, 'Enter');
  return { state: s, lcd: getLcdView(s) };
}

test('Section 3: All required instructions encode, disassemble, and report exact byte lengths', () => {
  const cases = [
    ['LXI H,2050H', [0x21, 0x50, 0x20], 'LXI H,2050'],
    ['MVI B,0AH', [0x06, 0x0a], 'MVI B,0A'],
    ['MOV A,D', [0x7a], 'MOV A,D'],
    ['ADD M', [0x86], 'ADD M'],
    ['ADC E', [0x8b], 'ADC E'],
    ['SUB M', [0x96], 'SUB M'],
    ['SBB B', [0x98], 'SBB B'],
    ['INR D', [0x14], 'INR D'],
    ['DCR B', [0x05], 'DCR B'],
    ['INX H', [0x23], 'INX H'],
    ['DCX H', [0x2b], 'DCX H'],
    ['LDA 2050H', [0x3a, 0x50, 0x20], 'LDA 2050'],
    ['STA 3000H', [0x32, 0x00, 0x30], 'STA 3000'],
    ['LHLD 3000H', [0x2a, 0x00, 0x30], 'LHLD 3000'],
    ['SHLD 3000H', [0x22, 0x00, 0x30], 'SHLD 3000'],
    ['JMP 2010H', [0xc3, 0x10, 0x20], 'JMP 2010'],
    ['JNC 200EH', [0xd2, 0x0e, 0x20], 'JNC 200E'],
    ['JC 2020H', [0xda, 0x20, 0x20], 'JC 2020'],
    ['JNZ 2009H', [0xc2, 0x09, 0x20], 'JNZ 2009'],
    ['JZ 2030H', [0xca, 0x30, 0x20], 'JZ 2030'],
    ['HLT', [0x76], 'HLT'],
  ];

  const mem = createBlankMemory();
  for (const [asm, expectedBytes, expectedMnem] of cases) {
    const res = assembleInstruction(asm);
    assert.equal(res.ok, true, `Failed to assemble ${asm}: ${res.error}`);
    assert.deepEqual(res.bytes, expectedBytes, `Byte mismatch for ${asm}`);
    res.bytes.forEach((b, idx) => {
      mem[0x1000 + idx] = b;
    });
    const dis = disassemble8085(mem, 0x1000);
    assert.equal(dis.length, expectedBytes.length);
    assert.equal(dis.mnemonic, expectedMnem);
  }
});

test('Section 4: Reference program LCD entry with 0- auto-prefix, exact machine code, and disassembly', () => {
  const expectedSequence = [
    ['2000', 'LXI H', ' 0-', '2050', [0x21, 0x50, 0x20], '2003', 'LXI H,2050'],
    ['2003', 'MVI B,0AH', null, null, [0x06, 0x0a], '2005', 'MVI B,0A'],
    ['2005', 'MVI D,00H', null, null, [0x16, 0x00], '2007', 'MVI D,00'],
    ['2007', 'MVI A,00H', null, null, [0x3e, 0x00], '2009', 'MVI A,00'],
    ['2009', 'ADD M', null, null, [0x86], '200A', 'ADD M'],
    ['200A', 'JNC', ' 0-', '200E', [0xd2, 0x0e, 0x20], '200D', 'JNC 200E'],
    ['200D', 'INR D', null, null, [0x14], '200E', 'INR D'],
    ['200E', 'INX H', null, null, [0x23], '200F', 'INX H'],
    ['200F', 'DCR B', null, null, [0x05], '2010', 'DCR B'],
    ['2010', 'JNZ', ' 0-', '2009', [0xc2, 0x09, 0x20], '2013', 'JNZ 2009'],
    ['2013', 'STA', ' 0-', '3000', [0x32, 0x00, 0x30], '2016', 'STA 3000'],
    ['2016', 'MOV A,D', null, null, [0x7a], '2017', 'MOV A,D'],
    ['2017', 'STA', ' 0-', '3001', [0x32, 0x01, 0x30], '201A', 'STA 3001'],
    ['201A', 'HLT', null, null, [0x76], '201B', 'HLT'],
  ];

  let s = makeBootState();
  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');

  for (const [addrHex, head, spaceSuffix, tail, bytes, nextAddrHex] of expectedSequence) {
    assert.equal(formatHex4(s.currentAddr), addrHex);
    s = typeString(s, head);
    if (spaceSuffix !== null) {
      s = handleTrainerKey(s, ' ');
      assert.equal(s.inputBuffer, `${head}${spaceSuffix}`);
      s = typeString(s, tail);
    }
    s = handleTrainerKey(s, 'Enter');
    assert.equal(formatHex4(s.currentAddr), nextAddrHex);

    const startAddr = parseInt(addrHex, 16);
    const actualBytes = Array.from(s.memory.slice(startAddr, startAddr + bytes.length));
    assert.deepEqual(actualBytes, bytes, `Machine code mismatch at ${addrHex}`);
  }

  // Verify exact full 27-byte machine code block from 2000H..201AH
  const expectedAllBytes = [
    0x21, 0x50, 0x20,
    0x06, 0x0a,
    0x16, 0x00,
    0x3e, 0x00,
    0x86,
    0xd2, 0x0e, 0x20,
    0x14,
    0x23,
    0x05,
    0xc2, 0x09, 0x20,
    0x32, 0x00, 0x30,
    0x7a,
    0x32, 0x01, 0x30,
    0x76,
  ];
  assert.deepEqual(Array.from(s.memory.slice(0x2000, 0x201b)), expectedAllBytes);

  // Verify Disassemble Mode walks every assembled instruction identically
  s = handleTrainerKey(s, 'Escape');
  s = handleTrainerKey(s, 'C');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  for (const [addrHex, , , , , , expectedDis] of expectedSequence) {
    const lcd = getLcdView(s);
    assert.equal(lcd.line1, `${addrHex}:${expectedDis}`);
    s = handleTrainerKey(s, 'Enter');
  }
});

test('Section 7 & 8: Reference program real execution across all 6 input datasets with Power OFF/ON & RESET', () => {
  const refProgram = [
    'LXI H,2050H',
    'MVI B,0AH',
    'MVI D,00H',
    'MVI A,00H',
    'ADD M',
    'JNC 200EH',
    'INR D',
    'INX H',
    'DCR B',
    'JNZ 2009H',
    'STA 3000H',
    'MOV A,D',
    'STA 3001H',
    'HLT',
  ];

  const datasets = [
    { name: '01 to 0A', inputs: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], lo: 0x37, hi: 0x00 },
    { name: 'Ten 01', inputs: Array(10).fill(0x01), lo: 0x0a, hi: 0x00 },
    { name: 'Ten 10H', inputs: Array(10).fill(0x10), lo: 0xa0, hi: 0x00 },
    { name: 'Ten 20H', inputs: Array(10).fill(0x20), lo: 0x40, hi: 0x01 },
    { name: 'Ten 80H', inputs: Array(10).fill(0x80), lo: 0x00, hi: 0x05 },
    { name: 'Ten FFH', inputs: Array(10).fill(0xff), lo: 0xf6, hi: 0x09 },
    { name: 'Ten 00H', inputs: Array(10).fill(0x00), lo: 0x00, hi: 0x00 },
  ];

  let s = makeBootState();
  s = assembleLinesViaTrainer(s, '2000', refProgram);

  // Power OFF -> ON retains assembled program in RAM
  s = togglePower(s);
  assert.equal(s.isPowerOn, false);
  s = togglePower(s);
  assert.equal(s.isPowerOn, true);
  assert.equal(s.mode, 'BOOT');

  for (const ds of datasets) {
    // Enter numbers into 2050H..2059H via M2050 workflow
    s = storeArrayViaMemoryMode(s, '2050', ds.inputs);

    // RESET button must retain both program and input RAM
    s = pressResetButton(s);
    s = clearFlashMessage(s);
    assert.equal(s.mode, 'BOOT');

    // Run G2000 + '.' (DOT)
    s = handleTrainerKey(s, 'G');
    s = typeString(s, '2000');
    s = handleTrainerKey(s, '.');
    assert.equal(s.flashMessage?.line1, 'EXECUTING...');
    s = clearFlashMessage(s);
    assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');
    assert.equal(s.registers.halted, true);
    assert.equal(s.registers.B, 0x00);

    // Verify 3000H (low) and 3001H (high) through LCD Memory Inspection
    const loRead = readMemoryViaLcd(s, '3000');
    assert.equal(loRead.lcd.line1, `3000:${formatHex2(ds.lo)}-`, `Failed low byte for ${ds.name}`);
    const hiRead = readMemoryViaLcd(loRead.state, '3001');
    assert.equal(hiRead.lcd.line1, `3001:${formatHex2(ds.hi)}-`, `Failed high byte for ${ds.name}`);
    assert.equal(hiRead.state.memory[0x3000], ds.lo);
    assert.equal(hiRead.state.memory[0x3001], ds.hi);

    // Power cycle and reset back to BOOT before next dataset
    s = togglePower(hiRead.state);
    s = togglePower(s);
  }
});

test('Section 2 Methods 1-6: All 6 valid programming approaches execute accurately via real CPU', () => {
  // Method 1: HL pointer using MOV E,M and ADD E with separate carry accumulator
  const method1 = [
    'LXI H,2050H', // 2000 (3)
    'MVI C,0AH',   // 2003 (2)
    'MVI D,00H',   // 2005 (2)
    'MVI A,00H',   // 2007 (2)
    'MOV E,M',     // 2009 (1) -> loop @ 2009
    'ADD E',       // 200A (1)
    'JNC 200FH',   // 200B (3)
    'INR D',       // 200E (1)
    'INX H',       // 200F (1)
    'DCR C',       // 2010 (1)
    'JNZ 2009H',   // 2011 (3)
    'STA 3000H',   // 2014 (3)
    'MOV A,D',     // 2017 (1)
    'STA 3001H',   // 2018 (3)
    'HLT',         // 201B (1)
  ];

  // Method 2: Loop-based addition (standard B counter + ADD M + INR D + INX H)
  const method2 = [
    'LXI H,2050H', // 2000 (3)
    'MVI B,0AH',   // 2003 (2)
    'MVI D,00H',   // 2005 (2)
    'MVI A,00H',   // 2007 (2)
    'ADD M',       // 2009 (1)
    'JNC 200EH',   // 200A (3)
    'INR D',       // 200D (1)
    'INX H',       // 200E (1)
    'DCR B',       // 200F (1)
    'JNZ 2009H',   // 2010 (3)
    'STA 3000H',   // 2013 (3)
    'MOV A,D',     // 2016 (1)
    'STA 3001H',   // 2017 (3)
    'HLT',         // 201A (1)
  ];

  // Method 3: 16-bit accumulator using register pair DE (with XCHG + DAD B + SHLD)
  // Uses XCHG, DAD B, SHLD
  const method3 = [
    'LXI H,2050H', // 2000 (3)
    'LXI D,0000H', // 2003 (3) -> 16-bit accumulator DE
    'MVI C,0AH',   // 2006 (2)
    'MVI B,00H',   // 2008 (2) -> upper byte of BC=00
    'MOV A,M',     // 200A (1) -> loop @ 200A
    'INX H',       // 200B (1) -> save updated pointer in HL, swap below
    'XCHG',        // 200C (1) -> HL = sum, DE = next ptr
    'ADD L',       // 200D (1) -> low byte A = A + L
    'MOV L,A',     // 200E (1)
    'MVI A,00H',   // 200F (2)
    'ADC H',       // 2011 (1) -> high byte A = 0 + H + CY
    'MOV H,A',     // 2012 (1)
    'XCHG',        // 2013 (1) -> HL = ptr, DE = sum
    'DCR C',       // 2014 (1)
    'JNZ 200AH',   // 2015 (3)
    'XCHG',        // 2018 (1) -> HL = final 16-bit sum
    'SHLD 3000H',  // 2019 (3) -> L -> 3000H, H -> 3001H
    'HLT',         // 201C (1)
  ];

  // Method 4: Multi-byte carry propagation using ADD + ADC with register pair B (hi), C (lo)
  const method4 = [
    'LXI H,2050H', // 2000 (3)
    'MVI E,0AH',   // 2003 (2) -> counter
    'MVI C,00H',   // 2005 (2) -> low sum
    'MVI B,00H',   // 2007 (2) -> high sum
    'MOV A,C',     // 2009 (1) -> loop @ 2009
    'ADD M',       // 200A (1)
    'MOV C,A',     // 200B (1)
    'MVI A,00H',   // 200C (2) -> MVI leaves CY intact
    'ADC B',       // 200E (1)
    'MOV B,A',     // 200F (1)
    'INX H',       // 2010 (1)
    'DCR E',       // 2011 (1)
    'JNZ 2009H',   // 2012 (3)
    'MOV A,C',     // 2015 (1)
    'STA 3000H',   // 2016 (3)
    'MOV A,B',     // 2019 (1)
    'STA 3001H',   // 201A (3)
    'HLT',         // 201D (1)
  ];

  // Method 5: Intermediate memory storage maintaining running 16-bit sum directly in RAM (3000H..3001H)
  const method5 = [
    'LXI H,0000H', // 2000 (3)
    'SHLD 3000H',  // 2003 (3) -> initialize RAM 3000H=00, 3001H=00
    'LXI D,2050H', // 2006 (3) -> DE = input pointer
    'MVI C,0AH',   // 2009 (2) -> counter
    'LXI H,3000H', // 200B (3) -> loop @ 200B: HL -> running sum low byte
    'LDAX D',      // 200E (1)
    'ADD M',       // 200F (1)
    'MOV M,A',     // 2010 (1) -> store updated low byte directly to 3000H
    'INX H',       // 2011 (1) -> HL -> 3001H (preserves CY)
    'MVI A,00H',   // 2012 (2)
    'ADC M',       // 2014 (1) -> add CY to high byte in RAM
    'MOV M,A',     // 2015 (1) -> store updated high byte directly to 3001H
    'DCX H',       // 2016 (1) -> back to 3000H (testing DCX too)
    'INX D',       // 2017 (1) -> next input number
    'DCR C',       // 2018 (1)
    'JNZ 200BH',   // 2019 (3)
    'HLT',         // 201C (1)
  ];

  // Method 6: Unrolled addition (accesses all ten 2050H..2059H sequentially with no loop)
  const method6 = [
    'MVI D,00H',
    'LDA 2050H',
    'MOV B,A',
    'LDA 2051H', 'ADD B', 'MOV B,A', 'JNC 2010H', 'INR D', // idx=2006+1+1=8 -> 200E? Use HL pointer unroll for crystal-clear jumps:
  ];
  void method6;

  // Clean unrolled addition with LDA/ADD M/JNC/INR D/INX H (zero loop instructions)
  const unrolled = [
    'LXI H,2050H', // 2000 (3)
    'MVI D,00H',   // 2003 (2)
    'MOV A,M',     // 2005 (1) -> num 1
    // 9 unrolled blocks of: INX H (+1), ADD M (+1), JNC next (+3), INR D (+1) = 6 bytes each
    // Start of block 0: 2006 -> skip target 200C
    'INX H', 'ADD M', 'JNC 200CH', 'INR D',
    // block 1: 200C -> target 2012
    'INX H', 'ADD M', 'JNC 2012H', 'INR D',
    // block 2: 2012 -> target 2018
    'INX H', 'ADD M', 'JNC 2018H', 'INR D',
    // block 3: 2018 -> target 201E
    'INX H', 'ADD M', 'JNC 201EH', 'INR D',
    // block 4: 201E -> target 2024
    'INX H', 'ADD M', 'JNC 2024H', 'INR D',
    // block 5: 2024 -> target 202A
    'INX H', 'ADD M', 'JNC 202AH', 'INR D',
    // block 6: 202A -> target 2030
    'INX H', 'ADD M', 'JNC 2030H', 'INR D',
    // block 7: 2030 -> target 2036
    'INX H', 'ADD M', 'JNC 2036H', 'INR D',
    // block 8: 2036 -> target 203C
    'INX H', 'ADD M', 'JNC 203CH', 'INR D',
    // Final store at 203C
    'STA 3000H',
    'MOV A,D',
    'STA 3001H',
    'HLT',
  ];

  const methods = [
    ['Method 1 (HL pointer + MOV E,M)', method1],
    ['Method 2 (Loop MVI B,0AH / ADD M)', method2],
    ['Method 3 (16-bit DE accumulator + SHLD)', method3],
    ['Method 4 (ADD + ADC carry propagation)', method4],
    ['Method 5 (Intermediate RAM running sum)', method5],
    ['Method 6 (Unrolled 10 additions, no loop)', unrolled],
  ];

  const vectors = [
    { inputs: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], lo: 0x37, hi: 0x00 },
    { inputs: Array(10).fill(0x80), lo: 0x00, hi: 0x05 },
    { inputs: Array(10).fill(0xff), lo: 0xf6, hi: 0x09 },
  ];

  for (const [label, lines] of methods) {
    for (const vec of vectors) {
      let s = makeBootState();
      s = assembleLinesViaTrainer(s, '2000', lines);
      s = storeArrayViaMemoryMode(s, '2050', vec.inputs);
      s = handleTrainerKey(s, 'G');
      s = typeString(s, '2000');
      s = handleTrainerKey(s, '.');
      s = clearFlashMessage(s);

      assert.equal(s.registers.halted, true, `${label} failed to halt`);
      assert.equal(s.memory[0x3000], vec.lo, `${label} low byte mismatch`);
      assert.equal(s.memory[0x3001], vec.hi, `${label} high byte mismatch`);
    }
  }
});

test('Section 5: Fully customizable memory addresses (0000H-FFFFH) & configurable setup without hardcoded 2050/3000', () => {
  const customCases = [
    {
      progHex: '1000',
      inHex: '2500',
      outLoHex: '3500',
      outHiHex: '3501',
      count: 10,
      inputs: Array(10).fill(0xff),
      expectedLo: 0xf6,
      expectedHi: 0x09,
    },
    {
      progHex: '3200',
      inHex: '4000',
      outLoHex: '5000',
      outHiHex: '5001',
      count: 10,
      inputs: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      expectedLo: 0x37,
      expectedHi: 0x00,
    },
    {
      // Near top of 64KB memory space
      progHex: '0100',
      inHex: 'F000',
      outLoHex: 'FFE0',
      outHiHex: 'FFE1',
      count: 5,
      inputs: [0x90, 0x90, 0x80, 0x80, 0x20], // sum = 0x240
      expectedLo: 0x40,
      expectedHi: 0x02,
    },
  ];

  for (const cfg of customCases) {
    const progAddr = parseInt(cfg.progHex, 16);
    // Relative instruction offsets from progAddr:
    // +0: LXI H,<in> (3)
    // +3: MVI B,<count> (2)
    // +5: MVI D,00 (2)
    // +7: MVI A,00 (2)
    // +9: ADD M (1)
    // +10: JNC <prog+14> (3)
    // +13: INR D (1)
    // +14: INX H (1)
    // +15: DCR B (1)
    // +16: JNZ <prog+9> (3)
    // +19: STA <outLo> (3)
    // +22: MOV A,D (1)
    // +23: STA <outHi> (3)
    // +26: HLT (1)
    const loopAddr = formatHex4(progAddr + 9);
    const skipAddr = formatHex4(progAddr + 14);
    const lines = [
      `LXI H,${cfg.inHex}H`,
      `MVI B,${formatHex2(cfg.count)}H`,
      'MVI D,00H',
      'MVI A,00H',
      'ADD M',
      `JNC ${skipAddr}H`,
      'INR D',
      'INX H',
      'DCR B',
      `JNZ ${loopAddr}H`,
      `STA ${cfg.outLoHex}H`,
      'MOV A,D',
      `STA ${cfg.outHiHex}H`,
      'HLT',
    ];

    let s = makeBootState();
    s = startAssemblyAtAddress(s, progAddr);
    assert.equal(s.mode, 'ASM_ENTRY');
    assert.equal(s.currentAddr, progAddr);

    s = makeBootState();
    s = assembleLinesViaTrainer(s, cfg.progHex, lines);

    // Inspect custom input address using inspectMemoryAddress helper (just like Practice Setup quick jump)
    s = inspectMemoryAddress(s, parseInt(cfg.inHex, 16));
    assert.equal(s.mode, 'MEM_ENTRY');
    assert.equal(getLcdView(s).line1, `${cfg.inHex}:00-`);

    s = storeArrayViaMemoryMode(s, cfg.inHex, cfg.inputs);
    s = handleTrainerKey(s, 'G');
    s = typeString(s, cfg.progHex);
    s = handleTrainerKey(s, '.');
    s = clearFlashMessage(s);

    assert.equal(s.registers.halted, true);
    const loAddr = parseInt(cfg.outLoHex, 16);
    const hiAddr = parseInt(cfg.outHiHex, 16);
    assert.equal(s.memory[loAddr], cfg.expectedLo);
    assert.equal(s.memory[hiAddr], cfg.expectedHi);

    // Ensure default sample output addresses 3000H/3001H remained untouched (00H)
    assert.equal(s.memory[0x3000], 0x00);
    assert.equal(s.memory[0x3001], 0x00);

    // Verify practice setup analysis reports no overlaps for cleanly separated custom config
    const analysis = analyzePracticeSetup(
      {
        programStartHex: cfg.progHex,
        inputStartHex: cfg.inHex,
        countInput: String(cfg.count),
        resultStartHex: cfg.outLoHex,
      },
      s.memory,
      s.sourceLines
    );
    assert.equal(analysis.valid, true);
    assert.equal(analysis.overlaps.length, 0);
    assert.equal(analysis.codeSpan?.length, 27);
  }
});

test('Section 5: Practice Setup detects code/input/output memory overlaps without restricting valid addresses', () => {
  let s = makeBootState();
  s = assembleLinesViaTrainer(s, '2000', [
    'LXI H,2050H',
    'MVI B,0AH',
    'MVI D,00H',
    'MVI A,00H',
    'ADD M',
    'JNC 200EH',
    'INR D',
    'INX H',
    'DCR B',
    'JNZ 2009H',
    'STA 3000H',
    'MOV A,D',
    'STA 3001H',
    'HLT',
  ]);

  // Code covers 2000H-201AH. Place input at 2015H and output at 2018H so all three overlap!
  const overlapAnalysis = analyzePracticeSetup(
    {
      programStartHex: '2000',
      inputStartHex: '2015',
      countInput: '10',
      resultStartHex: '2018',
    },
    s.memory,
    s.sourceLines
  );

  assert.equal(overlapAnalysis.valid, true);
  const kinds = new Set(overlapAnalysis.overlaps.map((o) => o.kind));
  assert.equal(kinds.has('INPUT_OUTPUT'), true);
  assert.equal(kinds.has('CODE_INPUT'), true);
  assert.equal(kinds.has('CODE_OUTPUT'), true);

  // Also detects FFFFH boundary wraparound cleanly
  const wrapAnalysis = analyzePracticeSetup(
    {
      programStartHex: '2000',
      inputStartHex: 'FFFC',
      countInput: '10',
      resultStartHex: 'FFFF',
    },
    s.memory,
    s.sourceLines
  );
  assert.equal(wrapAnalysis.valid, true);
  assert.equal(wrapAnalysis.overlaps.some((o) => o.kind === 'WRAP'), true);
  assert.equal(wrapAnalysis.overlaps.some((o) => o.kind === 'INPUT_OUTPUT'), true);
});

test.after(async () => {
  await vite.close();
});
