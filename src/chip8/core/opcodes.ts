/**
 * CHIPWAVE — disassembler + plain-English explainer.
 *
 * Shared by the LAB debugger, the terminal, and the test-suite so the
 * interpretation of an opcode can never drift from the core: both decode
 * from the same memory with the same masks.
 */

export interface DisasmLine {
  addr: number;
  opcode: number;
  /** e.g. "DRW V3, V6, 5" */
  text: string;
  /** e.g. "draws a 5-row sprite from memory at I onto the screen at (V3, V6); sets VF if it erases pixels" */
  desc: string;
  /** false when the opcode is not a classic CHIP-8 instruction */
  valid: boolean;
}

const h = (n: number, digits = 3) => n.toString(16).toUpperCase().padStart(digits, "0");
const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");

export function disassemble(opcode: number, addr = 0): DisasmLine {
  const n1 = (opcode & 0xf000) >> 12;
  const n2 = (opcode & 0x0f00) >> 8;
  const n3 = (opcode & 0x00f0) >> 4;
  const n4 = opcode & 0x000f;
  const x = n2;
  const y = n3;
  const nn = opcode & 0xff;
  const nnn = opcode & 0xfff;
  const vx = `V${x.toString(16).toUpperCase()}`;
  const vy = `V${y.toString(16).toUpperCase()}`;

  const mk = (text: string, desc: string): DisasmLine => ({ addr, opcode, text, desc, valid: true });

  switch (n1) {
    case 0x0:
      if (opcode === 0x00e0) return mk("CLS", "clears the screen — every pixel goes dark");
      if (opcode === 0x00ee) return mk("RET", "returns from a subroutine — pops the address the CALL pushed");
      if (n1 === 0 && nnn === opcode && n2 === 0) {
        return mk(`SYS 0x${h(nnn)}`, "RCA 1802 machine-code call — ignored by this interpreter (no 1802 inside)");
      }
      return mk(`SYS 0x${h(nnn)}`, "RCA 1802 machine-code call — ignored by this interpreter (no 1802 inside)");
    case 0x1:
      return mk(`JP 0x${h(nnn)}`, `jumps to 0x${h(nnn)} — no way back`);
    case 0x2:
      return mk(`CALL 0x${h(nnn)}`, `calls the subroutine at 0x${h(nnn)} — the return address is pushed on the stack`);
    case 0x3:
      return mk(`SE ${vx}, 0x${hex2(nn)}`, `skips the next instruction if ${vx} equals 0x${hex2(nn)}`);
    case 0x4:
      return mk(`SNE ${vx}, 0x${hex2(nn)}`, `skips the next instruction if ${vx} does not equal 0x${hex2(nn)}`);
    case 0x5:
      if (n4 !== 0) break;
      return mk(`SE ${vx}, ${vy}`, `skips the next instruction if ${vx} equals ${vy}`);
    case 0x6:
      return mk(`LD ${vx}, 0x${hex2(nn)}`, `loads the constant 0x${hex2(nn)} (${nn}) into ${vx}`);
    case 0x7:
      return mk(`ADD ${vx}, 0x${hex2(nn)}`, `adds 0x${hex2(nn)} to ${vx} — the carry flag VF is deliberately left alone`);
    case 0x8:
      switch (n4) {
        case 0x0:
          return mk(`LD ${vx}, ${vy}`, `copies ${vy} into ${vx}`);
        case 0x1:
          return mk(`OR ${vx}, ${vy}`, `${vx} = ${vx} OR ${vy} — bit-by-bit union of the two bytes`);
        case 0x2:
          return mk(`AND ${vx}, ${vy}`, `${vx} = ${vx} AND ${vy} — keeps only bits set in both bytes`);
        case 0x3:
          return mk(`XOR ${vx}, ${vy}`, `${vx} = ${vx} XOR ${vy} — flips bits that differ between the two bytes`);
        case 0x4:
          return mk(`ADD ${vx}, ${vy}`, `adds ${vy} to ${vx}, stashing overflow in VF (1 if the sum exceeded 255)`);
        case 0x5:
          return mk(`SUB ${vx}, ${vy}`, `subtracts ${vy} from ${vx}; VF = 1 when nothing was borrowed`);
        case 0x6:
          return mk(`SHR ${vx}, ${vy}`, `shifts right one bit — the dropped bit lands in VF (source register depends on the compatibility profile)`);
        case 0x7:
          return mk(`SUBN ${vx}, ${vy}`, `subtracts ${vx} from ${vy} into ${vx}; VF = 1 when nothing was borrowed`);
        case 0xe:
          return mk(`SHL ${vx}, ${vy}`, `shifts left one bit — the bit pushed out lands in VF (source register depends on the compatibility profile)`);
      }
      break;
    case 0x9:
      if (n4 !== 0) break;
      return mk(`SNE ${vx}, ${vy}`, `skips the next instruction if ${vx} and ${vy} differ`);
    case 0xa:
      return mk(`LD I, 0x${h(nnn)}`, `points the index register I at memory address 0x${h(nnn)}`);
    case 0xb:
      return mk(`JP V0, 0x${h(nnn)}`, `jumps to 0x${h(nnn)} plus V0 — a relocatable jump`);
    case 0xc:
      return mk(`RND ${vx}, 0x${hex2(nn)}`, `rolls the dice: a random byte AND 0x${hex2(nn)} goes into ${vx}`);
    case 0xd:
      return mk(
        `DRW ${vx}, ${vy}, ${n4}`,
        `draws a ${n4}-row sprite from memory at I onto the screen at (${vx}, ${vy}) — pixels XOR; VF = 1 if it erased anything`,
      );
    case 0xe:
      if (nn === 0x9e)
        return mk(`SKP ${vx}`, `skips the next instruction if the hex key held in ${vx} is currently down`);
      if (nn === 0xa1)
        return mk(`SKNP ${vx}`, `skips the next instruction if the hex key held in ${vx} is currently up`);
      break;
    case 0xf:
      switch (nn) {
        case 0x07:
          return mk(`LD ${vx}, DT`, `copies the delay timer's current value into ${vx}`);
        case 0x0a:
          return mk(`LD ${vx}, K`, `stops the machine and waits until a fresh key press, then stores its value in ${vx}`);
        case 0x15:
          return mk(`LD DT, ${vx}`, `sets the 60 Hz delay timer from ${vx} — the program's metronome`);
        case 0x18:
          return mk(`LD ST, ${vx}`, `sets the 60 Hz sound timer from ${vx} — the buzzer sounds while it is non-zero`);
        case 0x1e:
          return mk(`ADD I, ${vx}`, `adds ${vx} to the index register I`);
        case 0x29:
          return mk(`LD F, ${vx}`, `points I at the built-in font sprite for the hex digit in ${vx}`);
        case 0x33:
          return mk(`BCD ${vx}`, `writes ${vx} as three decimal digits (hundreds, tens, ones) into memory at I`);
        case 0x55:
          return mk(`LD [I], ${vx}`, `stores registers V0..${vx} into memory starting at I`);
        case 0x65:
          return mk(`LD ${vx}, [I]`, `loads registers V0..${vx} from memory starting at I`);
      }
      break;
  }
  return {
    addr,
    opcode,
    text: `??? 0x${h(opcode, 4)}`,
    desc: "not a classic CHIP-8 instruction — the machine halts if it tries to execute this",
    valid: false,
  };
}

/** Disassemble a window of memory. */
export function disassembleWindow(memory: Uint8Array, start: number, count: number): DisasmLine[] {
  const out: DisasmLine[] = [];
  for (let i = 0; i < count; i++) {
    const addr = start + i * 2;
    if (addr + 1 >= memory.length) break;
    const opcode = (memory[addr] << 8) | memory[addr + 1];
    out.push(disassemble(opcode, addr));
  }
  return out;
}

export const MNEMONIC_LIST = [
  "CLS", "RET", "SYS", "JP", "CALL", "SE", "SNE", "LD", "ADD", "OR", "AND", "XOR",
  "SUB", "SHR", "SUBN", "SHL", "RND", "DRW", "SKP", "SKNP", "BCD",
] as const;
