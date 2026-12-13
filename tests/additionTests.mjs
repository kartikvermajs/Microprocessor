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
const { clearFlashMessage, handleTrainerKey, stepTrainerInstruction } = cmdMod;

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

function assembleAndRun(programLines, initialMemory = {}) {
  let s = makeBootState();
  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');

  for (const line of programLines) {
    s = typeString(s, line);
    s = handleTrainerKey(s, 'Enter');
    assert.equal(s.asmStatus, null, `Unexpected assemble status on "${line}": ${s.asmStatus}`);
  }

  s = handleTrainerKey(s, 'Escape');
  for (const [addrStr, hexByte] of Object.entries(initialMemory)) {
    s = typeString(s, `M${addrStr}`);
    s = handleTrainerKey(s, 'Enter');
    s = typeString(s, hexByte);
    s = handleTrainerKey(s, 'Enter');
  }

  s = typeString(s, 'G2000.');
  s = clearFlashMessage(s);
  assert.equal(getLcdView(s).line1, 'PROGRAM HALTED');
  assert.equal(s.registers.halted, true);
  return s;
}

test('Section 2 & 8: All 22 addition opcodes encode, disassemble, and report exact lengths', () => {
  const cases = [
    ['ADD B', [0x80]], ['ADD C', [0x81]], ['ADD D', [0x82]], ['ADD E', [0x83]],
    ['ADD H', [0x84]], ['ADD L', [0x85]], ['ADD M', [0x86]], ['ADD A', [0x87]],
    ['ADC B', [0x88]], ['ADC C', [0x89]], ['ADC D', [0x8a]], ['ADC E', [0x8b]],
    ['ADC H', [0x8c]], ['ADC L', [0x8d]], ['ADC M', [0x8e]], ['ADC A', [0x8f]],
    ['ADI 03', [0xc6, 0x03]],
    ['ACI 01', [0xce, 0x01]],
    ['DAD B', [0x09]], ['DAD D', [0x19]], ['DAD H', [0x29]], ['DAD SP', [0x39]],
    ['DAA', [0x27]],
  ];

  const mem = createBlankMemory();
  for (const [mnem, expectedBytes] of cases) {
    const res = assembleInstruction(mnem);
    assert.equal(res.ok, true, `Failed to assemble ${mnem}`);
    assert.deepEqual(res.bytes, expectedBytes, `Opcode mismatch for ${mnem}`);

    res.bytes.forEach((b, i) => {
      mem[0x3000 + i] = b;
    });
    const dis = disassemble8085(mem, 0x3000);
    assert.equal(dis.mnemonic, mnem);
    assert.equal(dis.length, expectedBytes.length);
  }
});

test('Section 5: Accurate 8085 flag calculations (S, Z, AC, P, CY) and DAD CY-only preservation', () => {
  const runSingleAdd = (a, b, opcode, cyIn = 0) => {
    const mem = createBlankMemory();
    mem[0x2000] = opcode;
    const regs = { ...createInitialRegisters(0x2000), A: a, B: b, F: cyIn ? 0x03 : 0x02 };
    return stepCpu8085(regs, mem).regs;
  };

  // Result == 00 -> Z=1, P=1, S=0, AC=0, CY=0
  let r = runSingleAdd(0x00, 0x00, 0x80);
  assert.equal(r.A, 0x00);
  assert.equal((r.F >> 6) & 1, 1); // Z=1
  assert.equal((r.F >> 2) & 1, 1); // P=1
  assert.equal((r.F >> 7) & 1, 0); // S=0
  assert.equal((r.F >> 4) & 1, 0); // AC=0
  assert.equal(r.F & 1, 0);        // CY=0

  // Result < FFH, odd parity (08H = 00001000b) -> P=0
  r = runSingleAdd(0x05, 0x03, 0x80);
  assert.equal(r.A, 0x08);
  assert.equal((r.F >> 2) & 1, 0); // P=0
  assert.equal(r.F & 1, 0);        // CY=0

  // Result == FFH -> S=1, Z=0, P=1, AC=0, CY=0
  r = runSingleAdd(0xf0, 0x0f, 0x80);
  assert.equal(r.A, 0xff);
  assert.equal((r.F >> 7) & 1, 1); // S=1
  assert.equal((r.F >> 6) & 1, 0); // Z=0
  assert.equal((r.F >> 2) & 1, 1); // P=1 (8 ones)
  assert.equal((r.F >> 4) & 1, 0); // AC=0
  assert.equal(r.F & 1, 0);        // CY=0

  // Result > FFH (FF + 01 = 100H) -> A=00, S=0, Z=1, AC=1, P=1, CY=1
  r = runSingleAdd(0xff, 0x01, 0x80);
  assert.equal(r.A, 0x00);
  assert.equal((r.F >> 6) & 1, 1); // Z=1
  assert.equal((r.F >> 4) & 1, 1); // AC=1
  assert.equal((r.F >> 2) & 1, 1); // P=1
  assert.equal(r.F & 1, 1);        // CY=1

  // AC bit 3 -> 4 (0F + 01 = 10) -> AC=1, CY=0, P=0
  r = runSingleAdd(0x0f, 0x01, 0x80);
  assert.equal(r.A, 0x10);
  assert.equal((r.F >> 4) & 1, 1);
  assert.equal(r.F & 1, 0);
  assert.equal((r.F >> 2) & 1, 0);

  // ADC with existing CY=1: 05 + 03 + 1 = 09 (even parity -> P=1)
  r = runSingleAdd(0x05, 0x03, 0x88, 1);
  assert.equal(r.A, 0x09);
  assert.equal((r.F >> 2) & 1, 1);
  assert.equal(r.F & 1, 0);

  // DAD preserves S, Z, AC, P and modifies ONLY CY
  const mem = createBlankMemory();
  mem[0x2000] = 0x19; // DAD D
  const start = {
    ...createInitialRegisters(0x2000),
    H: 0xff, L: 0xff,
    D: 0x00, E: 0x01,
    F: 0xd6, // S=1, Z=1, AC=1, P=1, CY=0
  };
  const dadRes = stepCpu8085(start, mem).regs;
  assert.equal(dadRes.H, 0x00);
  assert.equal(dadRes.L, 0x00);
  assert.equal(dadRes.F, 0xd7); // S,Z,AC,P untouched; CY set to 1
});

test('Programs 1–4 & Acceptance Tests A–B: Register, Immediate, Memory, and Carry Addition', () => {
  // Program 1: Registers
  let s = assembleAndRun(['MVI B,05', 'MVI C,03', 'MOV A,B', 'ADD C', 'STA 2500', 'HLT']);
  assert.equal(s.memory[0x2500], 0x08);
  assert.equal(s.registers.PC, 0x200a);

  // Program 2: Immediate ADI
  s = assembleAndRun(['MVI A,05', 'ADI 03', 'STA 2500', 'HLT']);
  assert.equal(s.memory[0x2500], 0x08);

  // Program 3 & Acceptance Test A: Two numbers in memory (05 + 03 = 08)
  s = assembleAndRun(['LDA 2500', 'MOV B,A', 'LDA 2501', 'ADD B', 'STA 2502', 'HLT'], {
    2500: '05',
    2501: '03',
  });
  assert.equal(s.memory[0x2502], 0x08);

  // Program 4: Addition with carry using JNC (8F + 9A = 129 -> 2502=29, 2503=01)
  const carryProg = [
    'MVI C,00',
    'LDA 2500',
    'MOV B,A',
    'LDA 2501',
    'ADD B',
    'JNC 200E',
    'INR C',
    'STA 2502',
    'MOV A,C',
    'STA 2503',
    'HLT',
  ];
  s = assembleAndRun(carryProg, { 2500: '8F', 2501: '9A' });
  assert.equal(s.memory[0x2502], 0x29);
  assert.equal(s.memory[0x2503], 0x01);

  // Acceptance Test B: FF + 01 -> 2502=00, 2503=01
  s = assembleAndRun(carryProg, { 2500: 'FF', 2501: '01' });
  assert.equal(s.memory[0x2502], 0x00);
  assert.equal(s.memory[0x2503], 0x01);
});

test('Programs 5–7 & Acceptance Test C: ADC, ACI (with STC), and Memory-Indirect ADD M / ADC M', () => {
  // Program 5 & Acceptance Test C: ADC B with CY=0 and CY=1
  let s = assembleAndRun(['MVI A,05', 'MVI B,03', 'ADC B', 'HLT']);
  assert.equal(s.registers.A, 0x08);

  s = assembleAndRun(['MVI A,05', 'MVI B,03', 'STC', 'ADC B', 'HLT']);
  assert.equal(s.registers.A, 0x09);

  // Program 6: ACI with STC
  s = assembleAndRun(['MVI A,05', 'STC', 'ACI 03', 'HLT']);
  assert.equal(s.registers.A, 0x09);
  assert.equal(s.registers.F & 1, 0);

  // Program 7: ADD M and ADC M reading actual RAM pointed to by HL
  s = assembleAndRun(
    ['LXI H,2500', 'MVI A,FF', 'ADD M', 'INX H', 'ADC M', 'STA 2502', 'HLT'],
    { 2500: '02', 2501: '04' } // FF+02 = 01 (CY=1), then 01+04+1 = 06
  );
  assert.equal(s.memory[0x2502], 0x06);
});

test('Programs 8–10 & Acceptance Tests D–E: DAD (B/D/H/SP), 16-bit ADD+ADC, 24-bit & 32-bit Multi-Byte', () => {
  // Program 8 & Acceptance Test D: DAD B (1234 + 1111 = 2345, little-endian 45 23)
  let s = assembleAndRun(['LXI H,1234', 'LXI B,1111', 'DAD B', 'SHLD 2500', 'HLT']);
  assert.equal(s.memory[0x2500], 0x45);
  assert.equal(s.memory[0x2501], 0x23);
  assert.equal(s.registers.F & 1, 0);

  // Acceptance Test E: DAD B overflow (FFFF + 0001 = 0000, CY=1)
  s = assembleAndRun(['LXI H,FFFF', 'LXI B,0001', 'DAD B', 'SHLD 2500', 'HLT']);
  assert.equal(s.registers.H, 0x00);
  assert.equal(s.registers.L, 0x00);
  assert.equal(s.memory[0x2500], 0x00);
  assert.equal(s.memory[0x2501], 0x00);
  assert.equal(s.registers.F & 1, 1);

  // DAD D, DAD H, DAD SP
  s = assembleAndRun(['LXI H,1000', 'LXI D,2222', 'DAD D', 'HLT']);
  assert.equal((s.registers.H << 8) | s.registers.L, 0x3222);

  s = assembleAndRun(['LXI H,1234', 'DAD H', 'HLT']);
  assert.equal((s.registers.H << 8) | s.registers.L, 0x2468);

  s = assembleAndRun(['LXI SP,0010', 'LXI H,0025', 'DAD SP', 'HLT']);
  assert.equal((s.registers.H << 8) | s.registers.L, 0x0035);

  // Program 9: 16-bit addition using ADD + ADC (12F5 + 0123 = 1418 -> [2504]=18, [2505]=14)
  s = assembleAndRun(
    [
      'LDA 2500',
      'LXI H,2502',
      'ADD M',
      'STA 2504',
      'LDA 2501',
      'INX H',
      'ADC M',
      'STA 2505',
      'HLT',
    ],
    { 2500: 'F5', 2501: '12', 2502: '23', 2503: '01' }
  );
  assert.equal(s.memory[0x2504], 0x18);
  assert.equal(s.memory[0x2505], 0x14);

  // Program 10a: 24-bit multi-byte addition (01F0A0 + 022080 = 041120)
  s = assembleAndRun(
    [
      'LXI H,2500',
      'LXI D,2503',
      'LXI B,2506',
      'LDAX D', 'ADD M', 'STAX B',
      'INX H', 'INX D', 'INX B',
      'LDAX D', 'ADC M', 'STAX B',
      'INX H', 'INX D', 'INX B',
      'LDAX D', 'ADC M', 'STAX B',
      'HLT',
    ],
    {
      2500: 'A0', 2501: 'F0', 2502: '01',
      2503: '80', 2504: '20', 2505: '02',
    }
  );
  assert.equal(s.memory[0x2506], 0x20);
  assert.equal(s.memory[0x2507], 0x11);
  assert.equal(s.memory[0x2508], 0x04);

  // Program 10b: 32-bit multi-byte addition (12FF8001 + 010190FF = 14011100)
  s = assembleAndRun(
    [
      'LXI H,2500',
      'LXI D,2504',
      'LXI B,2508',
      'LDAX D', 'ADD M', 'STAX B',
      'INX H', 'INX D', 'INX B',
      'LDAX D', 'ADC M', 'STAX B',
      'INX H', 'INX D', 'INX B',
      'LDAX D', 'ADC M', 'STAX B',
      'INX H', 'INX D', 'INX B',
      'LDAX D', 'ADC M', 'STAX B',
      'HLT',
    ],
    {
      2500: '01', 2501: '80', 2502: 'FF', 2503: '12',
      2504: 'FF', 2505: '90', 2506: '01', 2507: '01',
    }
  );
  assert.equal(s.memory[0x2508], 0x00);
  assert.equal(s.memory[0x2509], 0x11);
  assert.equal(s.memory[0x250a], 0x01);
  assert.equal(s.memory[0x250b], 0x14);
});

test('Programs 11–12: Signed two\'s-complement addition & Packed BCD addition with DAA', () => {
  // Program 11: Signed addition (+5 + (-3) = +2; +3 + (-5) = -2 = FE; (-5) + (-3) = -8 = F8)
  let s = assembleAndRun(['MVI A,05', 'MVI B,FD', 'ADD B', 'HLT']);
  assert.equal(s.registers.A, 0x02);
  assert.equal((s.registers.F >> 7) & 1, 0); // S=0 (positive)

  s = assembleAndRun(['MVI A,03', 'MVI B,FB', 'ADD B', 'HLT']);
  assert.equal(s.registers.A, 0xfe); // -2 in 8-bit two's complement
  assert.equal((s.registers.F >> 7) & 1, 1); // S=1 (negative)
  assert.equal(s.registers.F & 1, 0);        // CY=0

  s = assembleAndRun(['MVI A,FB', 'MVI B,FD', 'ADD B', 'HLT']);
  assert.equal(s.registers.A, 0xf8); // -8 in 8-bit two's complement
  assert.equal((s.registers.F >> 7) & 1, 1); // S=1
  assert.equal(s.registers.F & 1, 1);        // CY=1

  // Signed overflow case (+127 + +1 = 80H): S=1, CY=0 (no dedicated V flag on 8085)
  s = assembleAndRun(['MVI A,7F', 'ADI 01', 'HLT']);
  assert.equal(s.registers.A, 0x80);
  assert.equal((s.registers.F >> 7) & 1, 1);
  assert.equal(s.registers.F & 1, 0);

  // Program 12: Packed BCD addition with DAA
  // 28 + 37 = 65 (28H + 37H = 5FH -> DAA -> 65H, CY=0)
  s = assembleAndRun(['MVI A,28', 'MVI B,37', 'ADD B', 'DAA', 'STA 2500', 'HLT']);
  assert.equal(s.memory[0x2500], 0x65);
  assert.equal(s.registers.F & 1, 0);

  // 89 + 45 = 134 (89H + 45H = CEH -> DAA -> 34H, CY=1)
  s = assembleAndRun(['MVI A,89', 'ADI 45', 'DAA', 'STA 2500', 'HLT']);
  assert.equal(s.memory[0x2500], 0x34);
  assert.equal(s.registers.F & 1, 1);

  // 99 + 01 = 100 (99H + 01H = 9AH -> DAA -> 00H, CY=1, Z=1)
  s = assembleAndRun(['MVI A,99', 'ADI 01', 'DAA', 'HLT']);
  assert.equal(s.registers.A, 0x00);
  assert.equal(s.registers.F & 1, 1);
  assert.equal((s.registers.F >> 6) & 1, 1);
});

test('Section 7: Step-by-step CPU diagnostics telemetry captures opcode, operands, A delta, CY, and mem R/W', () => {
  let s = makeBootState();
  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  for (const line of ['LXI H,2500', 'MVI A,FF', 'ADD M', 'STA 2501', 'HLT']) {
    s = typeString(s, line);
    s = handleTrainerKey(s, 'Enter');
  }
  s = handleTrainerKey(s, 'Escape');
  s = typeString(s, 'M2500');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, '05');
  s = handleTrainerKey(s, 'Enter');

  // Step 1: LXI H,2500
  s = stepTrainerInstruction(s);
  assert.equal(s.executionHistory[0].opcode, 0x21);
  assert.equal(s.executionHistory[0].operandInfo, 'HL=2500');

  // Step 2: MVI A,FF
  s = stepTrainerInstruction(s);
  assert.equal(s.executionHistory[1].opcode, 0x3e);
  assert.equal(s.executionHistory[1].prevA, 0x00);
  assert.equal(s.executionHistory[1].afterA, 0xff);

  // Step 3: ADD M (reads 2500 -> 05, FF + 05 = 04, CY=1)
  s = stepTrainerInstruction(s);
  const addEntry = s.executionHistory[2];
  assert.equal(addEntry.opcode, 0x86);
  assert.equal(addEntry.operandInfo, '[2500]=05');
  assert.equal(addEntry.prevA, 0xff);
  assert.equal(addEntry.afterA, 0x04);
  assert.equal(addEntry.carryGenerated, true);
  assert.deepEqual(addEntry.memReads, [{ addr: 0x2500, value: 0x05 }]);
  assert.deepEqual(addEntry.memWrites, []);

  // Step 4: STA 2501 (writes 2501 <- 04)
  s = stepTrainerInstruction(s);
  const staEntry = s.executionHistory[3];
  assert.equal(staEntry.opcode, 0x32);
  assert.deepEqual(staEntry.memReads, []);
  assert.deepEqual(staEntry.memWrites, [{ addr: 0x2501, value: 0x04 }]);
});

test.after(async () => {
  await vite.close();
});
