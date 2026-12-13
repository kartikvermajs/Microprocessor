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
const stateMod = await vite.ssrLoadModule('/src/simulator/trainerState.ts');
const cmdMod = await vite.ssrLoadModule('/src/simulator/commandProcessor.ts');

const { createBlankMemory } = memMod;
const { assembleInstruction } = asmMod;
const { disassemble8085 } = disMod;
const { createInitialRegisters, stepCpu8085 } = cpuMod;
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

function assembleAndRunSub(programLines, firstHex, secondHex, powerCycleAfterAsm = false) {
  let s = makeBootState();
  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');

  for (const line of programLines) {
    s = typeString(s, line);
    s = handleTrainerKey(s, 'Enter');
    assert.equal(s.asmStatus, null, `Unexpected assemble error on "${line}": ${s.asmStatus}`);
  }

  if (powerCycleAfterAsm) {
    s = togglePower(s);
    s = togglePower(s);
  } else {
    s = handleTrainerKey(s, 'Escape');
  }

  if (firstHex !== null && secondHex !== null) {
    s = typeString(s, 'M2050');
    s = handleTrainerKey(s, 'Enter');
    s = typeString(s, firstHex);
    s = handleTrainerKey(s, 'Enter');
    s = typeString(s, secondHex);
    s = handleTrainerKey(s, 'Enter');
  }

  s = typeString(s, 'G2000.');
  s = clearFlashMessage(s);
  assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');
  assert.equal(s.registers.halted, true);
  return s;
}

test('Section 2 & 9: All subtraction & comparison opcodes encode, disassemble, and report exact lengths', () => {
  const cases = [
    ['SUB B', [0x90]], ['SUB C', [0x91]], ['SUB D', [0x92]], ['SUB E', [0x93]],
    ['SUB H', [0x94]], ['SUB L', [0x95]], ['SUB M', [0x96]], ['SUB A', [0x97]],
    ['SBB B', [0x98]], ['SBB C', [0x99]], ['SBB D', [0x9a]], ['SBB E', [0x9b]],
    ['SBB H', [0x9c]], ['SBB L', [0x9d]], ['SBB M', [0x9e]], ['SBB A', [0x9f]],
    ['SUI 03', [0xd6, 0x03]],
    ['SBI 01', [0xde, 0x01]],
    ['CMP B', [0xb8]], ['CMP C', [0xb9]], ['CMP D', [0xba]], ['CMP E', [0xbb]],
    ['CMP H', [0xbc]], ['CMP L', [0xbd]], ['CMP M', [0xbe]], ['CMP A', [0xbf]],
    ['CPI 55', [0xfe, 0x55]],
  ];

  const mem = createBlankMemory();
  for (const [mnem, expectedBytes] of cases) {
    const res = assembleInstruction(mnem);
    assert.equal(res.ok, true, `Failed to assemble ${mnem}`);
    assert.deepEqual(res.bytes, expectedBytes, `Opcode mismatch for ${mnem}`);

    res.bytes.forEach((b, idx) => {
      mem[0x4000 + idx] = b;
    });
    const dis = disassemble8085(mem, 0x4000);
    assert.equal(dis.mnemonic, mnem);
    assert.equal(dis.length, expectedBytes.length);
  }
});

test('Section 4: Accurate 8085 subtraction flags (S, Z, AC, P, CY) for SUB, SBB, SUI, SBI, CMP, CPI', () => {
  const runOp = (a, b, opcode, cyIn = 0) => {
    const mem = createBlankMemory();
    mem[0x2000] = opcode;
    const regs = { ...createInitialRegisters(0x2000), A: a, B: b, F: cyIn ? 0x03 : 0x02 };
    return stepCpu8085(regs, mem).regs;
  };

  // SUB B: 05 - 03 = 02 -> S=0, Z=0, AC=1 (5>=3), P=0 (02h has 1 one), CY=0
  let r = runOp(0x05, 0x03, 0x90);
  assert.equal(r.A, 0x02);
  assert.equal((r.F >> 7) & 1, 0);
  assert.equal((r.F >> 6) & 1, 0);
  assert.equal((r.F >> 4) & 1, 1);
  assert.equal((r.F >> 2) & 1, 0);
  assert.equal(r.F & 1, 0);

  // SUB B: 03 - 05 = FE -> S=1, Z=0, AC=0 (3<5), P=0 (FEh has 7 ones), CY=1
  r = runOp(0x03, 0x05, 0x90);
  assert.equal(r.A, 0xfe);
  assert.equal((r.F >> 7) & 1, 1);
  assert.equal((r.F >> 6) & 1, 0);
  assert.equal((r.F >> 4) & 1, 0);
  assert.equal((r.F >> 2) & 1, 0);
  assert.equal(r.F & 1, 1);

  // SUB B: 55 - 55 = 00 -> S=0, Z=1, AC=1, P=1, CY=0
  r = runOp(0x55, 0x55, 0x90);
  assert.equal(r.A, 0x00);
  assert.equal((r.F >> 6) & 1, 1);
  assert.equal((r.F >> 4) & 1, 1);
  assert.equal((r.F >> 2) & 1, 1);
  assert.equal(r.F & 1, 0);

  // SUB B: 10 - 01 = 0F -> S=0, Z=0, AC=0 (0<1 half-borrow!), P=1 (0Fh has 4 ones), CY=0
  r = runOp(0x10, 0x01, 0x90);
  assert.equal(r.A, 0x0f);
  assert.equal((r.F >> 4) & 1, 0);
  assert.equal((r.F >> 2) & 1, 1);
  assert.equal(r.F & 1, 0);

  // SBB B with incoming CY=1: 05 - 03 - 1 = 01 -> CY=0
  r = runOp(0x05, 0x03, 0x98, 1);
  assert.equal(r.A, 0x01);
  assert.equal(r.F & 1, 0);

  // SBB B with incoming CY=1 causing borrow: 05 - 05 - 1 = FF -> CY=1, S=1, Z=0, AC=0
  r = runOp(0x05, 0x05, 0x98, 1);
  assert.equal(r.A, 0xff);
  assert.equal(r.F & 1, 1);
  assert.equal((r.F >> 7) & 1, 1);
  assert.equal((r.F >> 4) & 1, 0);

  // CMP B: A must remain untouched while flags match SUB B
  r = runOp(0x03, 0x05, 0xb8);
  assert.equal(r.A, 0x03);
  assert.equal(r.F & 1, 1);        // CY=1 (03 < 05)
  assert.equal((r.F >> 7) & 1, 1); // S=1
  assert.equal((r.F >> 6) & 1, 0); // Z=0

  // CPI 03 when A=03: A untouched, Z=1, CY=0
  const mem = createBlankMemory();
  mem[0x2000] = 0xfe;
  mem[0x2001] = 0x03;
  r = stepCpu8085({ ...createInitialRegisters(0x2000), A: 0x03 }, mem).regs;
  assert.equal(r.A, 0x03);
  assert.equal((r.F >> 6) & 1, 1);
  assert.equal(r.F & 1, 0);
});

test('Section 5, 6 & 7: Reference subtraction program exact machine code, disasm, power-cycle, and all 10 input pairs', () => {
  const refProg = [
    ['LXI H,2050H', 0x2003],
    ['MOV A,M', 0x2004],
    ['INX H', 0x2005],
    ['SUB M', 0x2006],
    ['JNC 200EH', 0x2009],
    ['MVI C,01H', 0x200b],
    ['JMP 2010H', 0x200e],
    ['MVI C,00H', 0x2010],
    ['STA 3001H', 0x2013],
    ['MOV A,C', 0x2014],
    ['STA 3000H', 0x2017],
    ['HLT', 0x2018],
  ];

  // Verify exact address progression through LCD Assemble Mode
  let base = makeBootState();
  base = handleTrainerKey(base, '1');
  base = handleTrainerKey(base, 'A');
  base = typeString(base, '2000');
  base = handleTrainerKey(base, 'Enter');

  for (const [instr, nextAddr] of refProg) {
    base = typeString(base, instr);
    base = handleTrainerKey(base, 'Enter');
    assert.equal(base.currentAddr, nextAddr, `Address mismatch after ${instr}`);
  }

  // Verify exact 24 machine code bytes at 2000..2017
  const expectedMachineCode = [
    0x21, 0x50, 0x20, // 2000: LXI H,2050
    0x7e,             // 2003: MOV A,M
    0x23,             // 2004: INX H
    0x96,             // 2005: SUB M
    0xd2, 0x0e, 0x20, // 2006: JNC 200E
    0x0e, 0x01,       // 2009: MVI C,01
    0xc3, 0x10, 0x20, // 200B: JMP 2010
    0x0e, 0x00,       // 200E: MVI C,00
    0x32, 0x01, 0x30, // 2010: STA 3001
    0x79,             // 2013: MOV A,C
    0x32, 0x00, 0x30, // 2014: STA 3000
    0x76,             // 2017: HLT
  ];
  expectedMachineCode.forEach((b, off) => {
    assert.equal(base.memory[0x2000 + off], b, `Byte mismatch at 0x${(0x2000 + off).toString(16)}`);
  });

  // Verify Disassemble Mode decodes the reference program cleanly via C -> 2000
  let disState = handleTrainerKey(base, 'Escape');
  disState = handleTrainerKey(disState, 'C');
  disState = typeString(disState, '2000');
  disState = handleTrainerKey(disState, 'Enter');
  assert.equal(getLcdView(disState).line1, '2000:LXI H,2050');
  disState = handleTrainerKey(disState, 'Enter');
  assert.equal(getLcdView(disState).line1, '2003:MOV A,M');
  disState = handleTrainerKey(disState, 'Enter');
  assert.equal(getLcdView(disState).line1, '2004:INX H');
  disState = handleTrainerKey(disState, 'Enter');
  assert.equal(getLcdView(disState).line1, '2005:SUB M');

  // Test all 10 required input pairs (including Power OFF/ON before M2050/M2051 & M3000/M3001 LCD inspection)
  const truthTable = [
    ['05', '03', 0x02, 0x00],
    ['03', '05', 0xfe, 0x01],
    ['FF', '01', 0xfe, 0x00],
    ['00', '01', 0xff, 0x01],
    ['FF', 'FF', 0x00, 0x00],
    ['55', '55', 0x00, 0x00],
    ['80', '01', 0x7f, 0x00],
    ['01', 'FF', 0x02, 0x01],
    ['10', '01', 0x0f, 0x00],
    ['00', '00', 0x00, 0x00],
  ];

  for (const [firstHex, secondHex, expectedResult, expectedBorrow] of truthTable) {
    let s = togglePower(base);
    s = togglePower(s);
    s = typeString(s, 'M2050');
    s = handleTrainerKey(s, 'Enter');
    s = typeString(s, firstHex);
    s = handleTrainerKey(s, 'Enter');
    s = typeString(s, secondHex);
    s = handleTrainerKey(s, 'Enter');

    s = typeString(s, 'G2000.');
    s = clearFlashMessage(s);
    assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');
    assert.equal(s.registers.PC, 0x2018);

    // Inspect M3000 and M3001 via LCD
    s = typeString(s, 'M3000');
    s = handleTrainerKey(s, 'Enter');
    assert.equal(
      getLcdView(s).line1,
      `3000:${expectedBorrow.toString(16).toUpperCase().padStart(2, '0')}-`,
      `LCD borrow mismatch for ${firstHex}-${secondHex}`
    );
    s = handleTrainerKey(s, 'Enter');
    assert.equal(
      getLcdView(s).line2,
      `3001:${expectedResult.toString(16).toUpperCase().padStart(2, '0')}-`,
      `LCD result mismatch for ${firstHex}-${secondHex}`
    );
  }
});

test('Section 3 Methods 1–7: All valid 8085 subtraction approaches (2050H - 2051H -> 3001H, borrow -> 3000H)', () => {
  // Method 1: SUB using registers (LDA 2051 -> B, LDA 2050 -> A, SUB B)
  const method1 = [
    'MVI C,00',   // 2000 (2)
    'LDA 2051',   // 2002 (3)
    'MOV B,A',    // 2005 (1)
    'LDA 2050',   // 2006 (3)
    'SUB B',      // 2009 (1)
    'JNC 200E',   // 200A (3)
    'INR C',      // 200D (1)
    'STA 3001',   // 200E (3)
    'MOV A,C',    // 2011 (1)
    'STA 3000',   // 2012 (3)
    'HLT',        // 2015 (1)
  ];
  let s = assembleAndRunSub(method1, '05', '03');
  assert.equal(s.memory[0x3001], 0x02);
  assert.equal(s.memory[0x3000], 0x00);
  s = assembleAndRunSub(method1, '03', '05');
  assert.equal(s.memory[0x3001], 0xfe);
  assert.equal(s.memory[0x3000], 0x01);

  // Method 3: SUB using different registers (MOV A,D; SUB E)
  const method3 = [
    'MVI B,00',   // 2000 (2)
    'LDA 2050',   // 2002 (3)
    'MOV D,A',    // 2005 (1)
    'LDA 2051',   // 2006 (3)
    'MOV E,A',    // 2009 (1)
    'MOV A,D',    // 200A (1)
    'SUB E',      // 200B (1)
    'JNC 2010',   // 200C (3)
    'INR B',      // 200F (1)
    'STA 3001',   // 2010 (3)
    'MOV A,B',    // 2013 (1)
    'STA 3000',   // 2014 (3)
    'HLT',        // 2017 (1)
  ];
  s = assembleAndRunSub(method3, '10', '01');
  assert.equal(s.memory[0x3001], 0x0f);
  assert.equal(s.memory[0x3000], 0x00);
  s = assembleAndRunSub(method3, '00', '01');
  assert.equal(s.memory[0x3001], 0xff);
  assert.equal(s.memory[0x3000], 0x01);

  // Method 4a: SBB with CY explicitly initialized to 0 (ORA A clears CY)
  const method4NoIncomingBorrow = [
    'MVI C,00',   // 2000 (2)
    'LDA 2051',   // 2002 (3)
    'MOV B,A',    // 2005 (1)
    'LDA 2050',   // 2006 (3)
    'ORA A',      // 2009 (1) -> clears CY=0
    'SBB B',      // 200A (1)
    'JNC 200F',   // 200B (3)
    'INR C',      // 200E (1)
    'STA 3001',   // 200F (3)
    'MOV A,C',    // 2012 (1)
    'STA 3000',   // 2013 (3)
    'HLT',        // 2016 (1)
  ];
  s = assembleAndRunSub(method4NoIncomingBorrow, '05', '03');
  assert.equal(s.memory[0x3001], 0x02);
  assert.equal(s.memory[0x3000], 0x00);

  // Method 4b: SBB with genuine incoming borrow (STC -> CY=1: 05 - 03 - 1 = 01, borrow=00; 03 - 03 - 1 = FF, borrow=01)
  const method4WithIncomingBorrow = [
    'MVI C,00',   // 2000 (2)
    'LDA 2051',   // 2002 (3)
    'MOV B,A',    // 2005 (1)
    'LDA 2050',   // 2006 (3)
    'STC',        // 2009 (1) -> CY=1
    'SBB B',      // 200A (1)
    'JNC 200F',   // 200B (3)
    'INR C',      // 200E (1)
    'STA 3001',   // 200F (3)
    'MOV A,C',    // 2012 (1)
    'STA 3000',   // 2013 (3)
    'HLT',        // 2016 (1)
  ];
  s = assembleAndRunSub(method4WithIncomingBorrow, '05', '03');
  assert.equal(s.memory[0x3001], 0x01);
  assert.equal(s.memory[0x3000], 0x00);
  s = assembleAndRunSub(method4WithIncomingBorrow, '03', '03');
  assert.equal(s.memory[0x3001], 0xff);
  assert.equal(s.memory[0x3000], 0x01);

  // Method 5: Two's complement method (CMA, INR A, ADD B; CY=1 -> no borrow (00), CY=0 -> borrow (01))
  const method5TwosComp = [
    'MVI C,00',   // 2000 (2)
    'LDA 2051',   // 2002 (3)
    'CMA',        // 2005 (1)
    'INR A',      // 2006 (1)
    'MOV B,A',    // 2007 (1)
    'LDA 2050',   // 2008 (3)
    'ADD B',      // 200B (1)
    'JC 2010',    // 200C (3) -> CY=1 means NO borrow in 2's complement addition
    'INR C',      // 200F (1)
    'STA 3001',   // 2010 (3)
    'MOV A,C',    // 2013 (1)
    'STA 3000',   // 2014 (3)
    'HLT',        // 2017 (1)
  ];
  s = assembleAndRunSub(method5TwosComp, '05', '03');
  assert.equal(s.memory[0x3001], 0x02);
  assert.equal(s.memory[0x3000], 0x00);
  s = assembleAndRunSub(method5TwosComp, '03', '05');
  assert.equal(s.memory[0x3001], 0xfe);
  assert.equal(s.memory[0x3000], 0x01);
  s = assembleAndRunSub(method5TwosComp, '55', '55');
  assert.equal(s.memory[0x3001], 0x00);
  assert.equal(s.memory[0x3000], 0x00);
  s = assembleAndRunSub(method5TwosComp, '01', 'FF');
  assert.equal(s.memory[0x3001], 0x02);
  assert.equal(s.memory[0x3000], 0x01);

  // Method 6: CMP-based borrow detection (CMP B sets CY without modifying A, then SUB B computes result)
  const method6Cmp = [
    'MVI C,00',   // 2000 (2)
    'LDA 2051',   // 2002 (3)
    'MOV B,A',    // 2005 (1)
    'LDA 2050',   // 2006 (3)
    'CMP B',      // 2009 (1) -> flags only; A unchanged
    'JNC 200E',   // 200A (3)
    'INR C',      // 200D (1)
    'SUB B',      // 200E (1)
    'STA 3001',   // 200F (3)
    'MOV A,C',    // 2012 (1)
    'STA 3000',   // 2013 (3)
    'HLT',        // 2016 (1)
  ];
  s = assembleAndRunSub(method6Cmp, 'FF', '01');
  assert.equal(s.memory[0x3001], 0xfe);
  assert.equal(s.memory[0x3000], 0x00);
  s = assembleAndRunSub(method6Cmp, '00', '01');
  assert.equal(s.memory[0x3001], 0xff);
  assert.equal(s.memory[0x3000], 0x01);

  // Method 7: Immediate subtraction (SUI and SBI)
  s = assembleAndRunSub(['MVI A,10', 'SUI 03', 'STA 3001', 'HLT'], null, null);
  assert.equal(s.memory[0x3001], 0x0d);
  assert.equal(s.registers.F & 1, 0);

  s = assembleAndRunSub(['MVI A,10', 'STC', 'SBI 03', 'STA 3001', 'HLT'], null, null);
  assert.equal(s.memory[0x3001], 0x0c);
  assert.equal(s.registers.F & 1, 0);
});

test('Step-by-step diagnostics telemetry during SUB M execution', () => {
  let s = makeBootState();
  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  for (const line of ['LXI H,2050', 'MOV A,M', 'INX H', 'SUB M', 'STA 3001', 'HLT']) {
    s = typeString(s, line);
    s = handleTrainerKey(s, 'Enter');
  }
  s = handleTrainerKey(s, 'Escape');
  s = typeString(s, 'M2050');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, '03');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, '05');
  s = handleTrainerKey(s, 'Enter');

  s = stepTrainerInstruction(s); // LXI H,2050
  s = stepTrainerInstruction(s); // MOV A,M -> A=03
  s = stepTrainerInstruction(s); // INX H -> HL=2051
  s = stepTrainerInstruction(s); // SUB M -> 03 - 05 = FE, CY=1
  const subStep = s.executionHistory[3];
  assert.equal(subStep.opcode, 0x96);
  assert.equal(subStep.operandInfo, '[2051]=05');
  assert.equal(subStep.prevA, 0x03);
  assert.equal(subStep.afterA, 0xfe);
  assert.equal(subStep.carryGenerated, true);
  assert.deepEqual(subStep.memReads, [{ addr: 0x2051, value: 0x05 }]);

  s = stepTrainerInstruction(s); // STA 3001
  assert.deepEqual(s.executionHistory[4].memWrites, [{ addr: 0x3001, value: 0xfe }]);
});

test.after(async () => {
  await vite.close();
});
