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

const { createBlankMemory, formatHex4 } = memMod;
const { assembleInstruction } = asmMod;
const { disassemble8085 } = disMod;
const { createInitialTrainerState, getLcdView } = stateMod;
const { clearFlashMessage, handleTrainerKey } = cmdMod;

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

test('Section 1, 2 & 7: Commas only in MOV; H suffix optional; identical machine code for both formats', () => {
  const equivalentPairs = [
    ['LXI H 2500', 'LXI H 2500H', [0x21, 0x00, 0x25], 'LXI H 2500'],
    ['MVI A 0A', 'MVI A 0AH', [0x3e, 0x0a], 'MVI A 0A'],
    ['JNC 200C', 'JNC 200CH', [0xd2, 0x0c, 0x20], 'JNC 200C'],
    ['LDA 2050', 'LDA 2050H', [0x3a, 0x50, 0x20], 'LDA 2050'],
    ['LDA 0-2050', 'LDA 0-2050H', [0x3a, 0x50, 0x20], 'LDA 2050'],
    ['STA 3000', 'STA 3000H', [0x32, 0x00, 0x30], 'STA 3000'],
    ['ADI 05', 'ADI 05H', [0xc6, 0x05], 'ADI 05'],
    ['SUI 0F', 'SUI 0FH', [0xd6, 0x0f], 'SUI 0F'],
    ['LXI B 1234', 'LXI B 1234H', [0x01, 0x34, 0x12], 'LXI B 1234'],
    ['LXI H 0-2500', 'LXI H 0-2500H', [0x21, 0x00, 0x25], 'LXI H 2500'],
    // Lowercase support & register H distinction
    ['mvi h 0a', 'MVI H 0AH', [0x26, 0x0a], 'MVI H 0A'],
    ['lhld 2500', 'LHLD 2500H', [0x2a, 0x00, 0x25], 'LHLD 2500'],
    ['shld 3000', 'SHLD 3000H', [0x22, 0x00, 0x30], 'SHLD 3000'],
    // Numbers without H must be interpreted as hex, never decimal (10 = 0x10 = 16, not 0x0A)
    ['MVI B 10', 'MVI B 10H', [0x06, 0x10], 'MVI B 10'],
  ];

  const mem = createBlankMemory();
  for (const [noH, withH, expectedBytes, expectedNormalized] of equivalentPairs) {
    const r1 = assembleInstruction(noH);
    const r2 = assembleInstruction(withH);
    assert.equal(r1.ok, true, `Failed assembling ${noH}: ${r1.error}`);
    assert.equal(r2.ok, true, `Failed assembling ${withH}: ${r2.error}`);
    assert.deepEqual(r1.bytes, expectedBytes);
    assert.deepEqual(r2.bytes, expectedBytes);
    assert.equal(r1.normalized, expectedNormalized);
    assert.equal(r2.normalized, expectedNormalized);

    // Disassembler matches rule: NO commas on non-MOV instructions, NO trailing H
    r1.bytes.forEach((b, i) => {
      mem[0x1000 + i] = b;
    });
    const dis = disassemble8085(mem, 0x1000);
    assert.equal(dis.mnemonic, expectedNormalized);
    assert.equal(dis.mnemonic.includes(','), false);
  }

  // Register H instructions keep H intact
  assert.deepEqual(assembleInstruction('DAD H').bytes, [0x29]);
  assert.deepEqual(assembleInstruction('MOV H,A').bytes, [0x67]);
  assert.equal(assembleInstruction('MOV H,A').normalized, 'MOV H,A');

  // Disassembly retains commas ONLY on MOV
  mem.set([0x47, 0x7e, 0x4f, 0x79], 0x1000); // MOV B,A; MOV A,M; MOV C,A; MOV A,C
  assert.equal(disassemble8085(mem, 0x1000).mnemonic, 'MOV B,A');
  assert.equal(disassemble8085(mem, 0x1001).mnemonic, 'MOV A,M');
  assert.equal(disassemble8085(mem, 0x1002).mnemonic, 'MOV C,A');
  assert.equal(disassemble8085(mem, 0x1003).mnemonic, 'MOV A,C');

  // Backward compatibility: legacy comma input still assembles and normalizes without comma (except MOV)
  const legacyLxi = assembleInstruction('LXI H,2500H');
  assert.equal(legacyLxi.ok, true);
  assert.deepEqual(legacyLxi.bytes, [0x21, 0x00, 0x25]);
  assert.equal(legacyLxi.normalized, 'LXI H 2500');

  const legacyMvi = assembleInstruction('MVI C,00H');
  assert.equal(legacyMvi.ok, true);
  assert.deepEqual(legacyMvi.bytes, [0x0e, 0x00]);
  assert.equal(legacyMvi.normalized, 'MVI C 00');

  // Malformed comma after single-operand mnemonic is rejected
  assert.equal(assembleInstruction('LDA,2050').ok, false);
  assert.equal(assembleInstruction('STA,3000').ok, false);
  assert.equal(assembleInstruction('ADI,01').ok, false);
});

test('Section 3 & 7: Automatic 0- insertion works with or without H; Addition, Complement & Subtraction programs run without H', () => {
  // Verify automatic 0- insertion with SPACE (no comma inserted)
  let s = makeBootState();
  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');

  s = typeString(s, 'LXI H');
  s = handleTrainerKey(s, ' ');
  assert.equal(s.inputBuffer, 'LXI H 0-');
  s = typeString(s, '2500');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(formatHex4(s.currentAddr), '2003');

  const addProgNoH = [
    'MVI C 00',
    'MOV A,M',
    'INX H',
    'ADD M',
    'JNC 200C',
    'INR C',
    'STA 2503',
    'MOV A,C',
    'STA 2504',
    'HLT',
  ];
  for (const line of addProgNoH) {
    s = typeString(s, line);
    s = handleTrainerKey(s, 'Enter');
    assert.ok(!s.asmStatus || !s.asmStatus.startsWith('ERR:'), `Error on ${line}: ${s.asmStatus}`);
  }
  assert.equal(formatHex4(s.currentAddr), '2014');

  // Verify disassembled listing displays space syntax & MOV comma only
  s = handleTrainerKey(s, 'Escape');
  s = handleTrainerKey(s, 'C');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line1, '2000:LXI H 2500');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line1, '2003:MVI C 00');
  s = handleTrainerKey(s, 'Enter');
  assert.equal(getLcdView(s).line1, '2005:MOV A,M');

  // Execute Addition program: 99 + 88 = 121 -> 21, carry 01
  s = handleTrainerKey(s, 'Escape');
  s = handleTrainerKey(s, 'M');
  s = typeString(s, '2500');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, '99');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, '88');
  s = handleTrainerKey(s, 'Enter');
  s = handleTrainerKey(s, 'G');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, '.');
  s = clearFlashMessage(s);
  assert.equal(s.memory[0x2503], 0x21);
  assert.equal(s.memory[0x2504], 0x01);

  // Section 7: 1's and 2's complement without H (using LDA 0-2050 + CMA + INR A + STA 2051 + HLT)
  s = makeBootState();
  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, 'LDA');
  s = handleTrainerKey(s, ' ');
  assert.equal(s.inputBuffer, 'LDA 0-');
  s = typeString(s, '2050');
  s = handleTrainerKey(s, 'Enter');
  for (const line of ['CMA', 'INR A', 'STA 2051', 'HLT']) {
    s = typeString(s, line);
    s = handleTrainerKey(s, 'Enter');
  }
  s = handleTrainerKey(s, 'Escape');
  s = handleTrainerKey(s, 'M');
  s = typeString(s, '2050');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, '55');
  s = handleTrainerKey(s, 'Enter');
  s = handleTrainerKey(s, 'G');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, '.');
  s = clearFlashMessage(s);
  assert.equal(s.memory[0x2051], 0xab);

  // Section 7: Subtraction without H (LXI H 2050 / MOV A,M / INX H / SUB M / HLT)
  s = makeBootState();
  s = handleTrainerKey(s, '1');
  s = handleTrainerKey(s, 'A');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, 'Enter');
  for (const line of ['LXI H 2050', 'MOV A,M', 'INX H', 'SUB M', 'HLT']) {
    s = typeString(s, line);
    s = handleTrainerKey(s, 'Enter');
  }
  s = handleTrainerKey(s, 'Escape');
  s = handleTrainerKey(s, 'M');
  s = typeString(s, '2050');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, '15');
  s = handleTrainerKey(s, 'Enter');
  s = typeString(s, '03');
  s = handleTrainerKey(s, 'Enter');
  s = handleTrainerKey(s, 'G');
  s = typeString(s, '2000');
  s = handleTrainerKey(s, '.');
  s = clearFlashMessage(s);
  assert.equal(s.registers.A, 0x12);
});

test.after(async () => {
  await vite.close();
});
