/**
 * CHIPWAVE assembler — a real two-pass assembler for classic CHIP-8.
 *
 * This is CHIPWAVE's own documented syntax (there is no universal CHIP-8
 * assembly syntax). Runs fully client-side; nothing is ever sent anywhere.
 *
 * ── CHIPWAVE assembly syntax ────────────────────────────────────────────
 *   ; comment until end of line
 *   label:            defines label = current address
 *   .org ADDR         set the emit address (default 0x200)
 *   .byte v, v, ...   emit raw bytes (alias: .db)
 *   .equ NAME, value  define a constant
 *   numbers: 0x1F (hex)  42 (decimal)  %1010 / 0b1010 (binary)  'A' (char)
 *   registers: V0..VF (case-insensitive)
 *
 *   cls ret sys a   jp a | jp v0, a | jp vx, a   call a
 *   se vx, n   se vx, vy   sne vx, n   sne vx, vy
 *   ld vx, n  ld vx, vy  ld i, a  ld vx, dt  ld dt, vx  ld st, vx
 *   ld f, vx  ld b, vx  ld vx, k  ld [i], vx  ld vx, [i]
 *   add vx, n  add vx, vy  add i, vx
 *   or/and/xor/sub/subn/shr/shl vx, vy   (shr/shl also: shr vx)
 *   rnd vx, n  drw vx, vy, n  skp vx  sknp vx
 *   aliases: mov = ld, jmp = jp, db = .byte
 * ────────────────────────────────────────────────────────────────────────
 */

export interface AsmError {
  line: number; // 1-based
  message: string;
}

export interface AsmResult {
  ok: boolean;
  bytes: Uint8Array; // empty when !ok
  errors: AsmError[];
  labels: Record<string, number>;
  size: number;
}

interface Line {
  num: number;
  raw: string;
}

const MNEMONICS = new Set([
  "cls", "ret", "sys", "jp", "jmp", "call", "se", "sne", "ld", "mov", "add",
  "or", "and", "xor", "sub", "subn", "shr", "shl", "rnd", "drw", "skp", "sknp",
]);

export function assemble(source: string, origin = 0x200): AsmResult {
  const errors: AsmError[] = [];
  const labels: Record<string, number> = {};
  const constants: Record<string, number> = {};
  const lines: Line[] = source
    .split(/\r?\n/)
    .map((raw, i) => ({ num: i + 1, raw }));

  type Item =
    | { kind: "ins"; line: number; mnemonic: string; operands: string[]; addr: number }
    | { kind: "byte"; line: number; values: string[]; addr: number };

  // ---------------- pass 1: labels, constants, addresses ----------------
  let addr = origin;
  const items: Item[] = [];

  for (const line of lines) {
    let text = stripComment(line.raw).trim();
    if (text === "") continue;

    // leading labels (there can be several: "a: b: ins")
    let m: RegExpMatchArray | null;
    while ((m = text.match(/^([A-Za-z_.][\w.]*):\s*/)) !== null) {
      const name = m[1].toLowerCase();
      if (name in labels || name in constants) {
        errors.push({ line: line.num, message: `label "${m[1]}" is already defined` });
      }
      labels[name] = addr;
      text = text.slice(m[0].length);
    }
    if (text === "") continue;

    const parts = text.split(/\s+/);
    const head = parts[0].toLowerCase();
    const rest = text.slice(parts[0].length).trim();

    if (head === ".org" || head === "org") {
      const v = parseNumber(rest, line.num, errors);
      if (v !== null) {
        if (v < 0x200 || v > 0xfff)
          errors.push({ line: line.num, message: `.org must be between 0x200 and 0xFFF (got ${fmt(v)})` });
        else addr = v;
      }
      continue;
    }
    if (head === ".equ" || head === "equ") {
      const eq = rest.match(/^([A-Za-z_][\w]*)\s*,\s*(.+)$/);
      if (!eq) {
        errors.push({ line: line.num, message: "usage: .equ NAME, value" });
        continue;
      }
      const v = parseNumber(eq[2], line.num, errors, constants);
      if (v !== null) constants[eq[1].toLowerCase()] = v;
      continue;
    }
    if (head === ".byte" || head === ".db" || head === "db") {
      if (rest === "") errors.push({ line: line.num, message: ".byte needs at least one value" });
      const values = rest.split(",").map((s) => s.trim()).filter((s) => s !== "");
      items.push({ kind: "byte", line: line.num, values, addr });
      addr += values.length;
      continue;
    }
    if (head.startsWith(".")) {
      errors.push({ line: line.num, message: `unknown directive "${parts[0]}"` });
      continue;
    }
    if (!MNEMONICS.has(head)) {
      errors.push({ line: line.num, message: `unknown mnemonic "${parts[0]}"` });
      continue;
    }

    const operands = rest === "" ? [] : splitOperands(rest, line.num, errors);
    items.push({ kind: "ins", line: line.num, mnemonic: head, operands, addr });
    addr += 2;
  }

  const maxAddr = items.length ? Math.max(...items.map((it) => it.addr + (it.kind === "byte" ? it.values.length : 2))) : origin;

  // ---------------- pass 2: encode ----------------
  const out = new Uint8Array(Math.max(0, maxAddr - origin));
  const put = (a: number, byte: number, line: number) => {
    if (a > 0xfff) {
      errors.push({ line, message: `address ${fmt(a)} is outside the 4 KB CHIP-8 memory space` });
      return;
    }
    out[a - origin] = byte;
  };

  for (const it of items) {
    if (it.kind === "byte") {
      it.values.forEach((expr, idx) => {
        const v = parseNumber(expr, it.line, errors, constants, labels);
        if (v === null) return;
        if (v < -128 || v > 255)
          errors.push({ line: it.line, message: `byte value ${fmt(v)} does not fit in 8 bits` });
        else put(it.addr + idx, v & 0xff, it.line);
      });
      continue;
    }
    const word = encode(it.mnemonic, it.operands, it.addr, it.line, errors, constants, labels);
    if (word !== null) {
      put(it.addr, (word >> 8) & 0xff, it.line);
      put(it.addr + 1, word & 0xff, it.line);
    }
  }

  if (out.length > 3584)
    errors.push({
      line: items.length ? items[items.length - 1].line : 1,
      message: `program is ${out.length} bytes — it must fit in 3584 bytes (0x200–0xFFF) to be a classic CHIP-8 ROM`,
    });

  return { ok: errors.length === 0, bytes: errors.length === 0 ? out : new Uint8Array(0), errors, labels, size: out.length };
}

// ---------------------------------------------------------------- helpers

function stripComment(s: string): string {
  // ';' starts a comment; but not inside a char literal like ';'
  let inChar = false;
  for (let k = 0; k < s.length; k++) {
    const c = s[k];
    if (c === "'" && (k === 0 || s[k - 1] !== "\\")) inChar = !inChar;
    if (c === ";" && !inChar) return s.slice(0, k);
  }
  return s;
}

function splitOperands(s: string, line: number, errors: AsmError[]): string[] {
  const parts: string[] = [];
  let cur = "";
  let inChar = false;
  for (const c of s) {
    if (c === "'") inChar = !inChar;
    if (c === "," && !inChar) {
      parts.push(cur.trim());
      cur = "";
    } else cur += c;
  }
  parts.push(cur.trim());
  if (parts.some((p) => p === ""))
    errors.push({ line, message: "empty operand — check for a stray comma" });
  return parts.filter((p) => p !== "");
}

function fmt(n: number): string {
  return `0x${n.toString(16).toUpperCase()}`;
}

/** Parse a number / char / constant / label reference. */
function parseNumber(
  expr: string,
  line: number,
  errors: AsmError[],
  constants?: Record<string, number>,
  labels?: Record<string, number>,
): number | null {
  const e = expr.trim();
  if (e === "") {
    errors.push({ line, message: "missing value" });
    return null;
  }
  if (/^'.{1}'$/.test(e)) return e.charCodeAt(1);
  let m = e.match(/^(?:0x[0-9a-f]+|0X[0-9A-F]+)$/i);
  if (m) return parseInt(e, 16);
  m = e.match(/^(?:%[01]+|0b[01]+)$/i);
  if (m) return parseInt(e.replace(/^[ %0b]+/i, ""), 2);
  if (/^-?\d+$/.test(e)) return parseInt(e, 10);
  if (/^[A-Za-z_][\w]*$/.test(e)) {
    const key = e.toLowerCase();
    if (constants && key in constants) return constants[key];
    if (labels && key in labels) return labels[key];
    errors.push({ line, message: `undefined name "${e}" (labels must be defined with "name:" or .equ)` });
    return null;
  }
  errors.push({ line, message: `cannot parse value "${e}"` });
  return null;
}

function parseReg(
  expr: string,
  line: number,
  errors: AsmError[],
): number | null {
  const m = expr.trim().match(/^[vV]([0-9a-fA-F])$/);
  if (!m) return null;
  return parseInt(m[1], 16);
}

function needVal(
  expr: string,
  line: number,
  errors: AsmError[],
  constants: Record<string, number>,
  labels: Record<string, number>,
): number | null {
  return parseNumber(expr, line, errors, constants, labels);
}

function expectOperands(operands: string[], count: number, mnemonic: string, line: number, errors: AsmError[]): boolean {
  if (operands.length !== count) {
    errors.push({ line, message: `"${mnemonic}" expects ${count} operand${count === 1 ? "" : "s"}, got ${operands.length}` });
    return false;
  }
  return true;
}

function encode(
  mnemonic: string,
  operands: string[],
  addr: number,
  line: number,
  errors: AsmError[],
  constants: Record<string, number>,
  labels: Record<string, number>,
): number | null {
  const err = (msg: string) => {
    errors.push({ line, message: msg });
    return null;
  };
  const val = (i: number) => needVal(operands[i], line, errors, constants, labels);
  const reg = (i: number) => {
    const r = parseReg(operands[i], line, errors);
    if (r === null) err(`"${operands[i]}" is not a register (expected V0..VF)`);
    return r as number | null;
  };

  switch (mnemonic) {
    case "cls":
      return expectOperands(operands, 0, mnemonic, line, errors) ? 0x00e0 : null;
    case "ret":
      return expectOperands(operands, 0, mnemonic, line, errors) ? 0x00ee : null;

    case "sys": {
      if (!expectOperands(operands, 1, mnemonic, line, errors)) return null;
      const a = val(0);
      if (a === null) return null;
      if (a < 0 || a > 0xfff) return err(`SYS address ${fmt(a)} is out of range (0x000–0xFFF)`);
      return 0x0000 | a;
    }

    case "jp":
    case "jmp": {
      if (operands.length === 1) {
        const a = val(0);
        if (a === null) return null;
        if (a < 0 || a > 0xfff) return err(`jump target ${fmt(a)} is out of range (0x000–0xFFF)`);
        return 0x1000 | a;
      }
      if (operands.length === 2) {
        // jp v0, addr  /  jp vx, addr  (CHIP-48 form: addr's high nibble = x)
        const r = parseReg(operands[0], line, errors);
        const a = val(1);
        if (r === null) return err(`"${operands[0]}" must be a register for "jp vx, addr"`);
        if (a === null) return null;
        if (a < 0 || a > 0xfff) return err(`jump target ${fmt(a)} is out of range`);
        if (r === 0) return 0xb000 | a;
        if (((a >> 8) & 0xf) !== r)
          return err(
            `"jp V${r.toString(16).toUpperCase()}, ${fmt(a)}" is a CHIP-48 style jump — the address's high nibble must equal the register (V${r.toString(16).toUpperCase()} needs 0x${r.toString(16)}XX)`,
          );
        return 0xb000 | a;
      }
      return err(`"jp" expects 1 or 2 operands, got ${operands.length}`);
    }

    case "call": {
      if (!expectOperands(operands, 1, mnemonic, line, errors)) return null;
      const a = val(0);
      if (a === null) return null;
      if (a < 0x200 || a > 0xfff) return err(`call target ${fmt(a)} should be inside program memory (0x200–0xFFF)`);
      return 0x2000 | a;
    }

    case "se":
    case "sne": {
      const base = mnemonic === "se" ? 0x3000 : 0x4000;
      const baseReg = mnemonic === "se" ? 0x5000 : 0x9000;
      if (!expectOperands(operands, 2, mnemonic, line, errors)) return null;
      const x = reg(0);
      if (x === null) return null;
      const secondReg = parseReg(operands[1], line, errors);
      if (secondReg !== null) return baseReg | (x << 8) | (secondReg << 4);
      const n = val(1);
      if (n === null) return null;
      if (n < 0 || n > 0xff) return err(`"${operands[1]}" does not fit in a byte (0x00–0xFF)`);
      return base | (x << 8) | n;
    }

    case "ld":
    case "mov":
      return encodeLd(operands, line, errors, constants, labels, err, val, reg);

    case "add": {
      if (!expectOperands(operands, 2, mnemonic, line, errors)) return null;
      // add i, vx
      if (operands[0].toLowerCase() === "i") {
        const r = reg(1);
        if (r === null) return null;
        return 0xf01e | (r << 8);
      }
      const x = reg(0);
      if (x === null) return null;
      const secondReg = parseReg(operands[1], line, errors);
      if (secondReg !== null) return 0x8004 | (x << 8) | (secondReg << 4);
      const n = val(1);
      if (n === null) return null;
      if (n < 0 || n > 0xff) return err(`"${operands[1]}" does not fit in a byte (0x00–0xFF)`);
      return 0x7000 | (x << 8) | n;
    }

    case "or":
    case "and":
    case "xor":
    case "sub":
    case "subn":
    case "shr":
    case "shl": {
      const code = { or: 1, and: 2, xor: 3, sub: 5, subn: 7, shr: 6, shl: 0xe }[mnemonic]!;
      if (operands.length === 1 && (mnemonic === "shr" || mnemonic === "shl")) {
        const x = reg(0);
        if (x === null) return null;
        return 0x8000 | (x << 8) | (x << 4) | code;
      }
      if (!expectOperands(operands, 2, mnemonic, line, errors)) return null;
      const x = reg(0);
      if (x === null) return null;
      const y = reg(1);
      if (y === null) return null;
      return 0x8000 | (x << 8) | (y << 4) | code;
    }

    case "rnd": {
      if (!expectOperands(operands, 2, mnemonic, line, errors)) return null;
      const x = reg(0);
      if (x === null) return null;
      const n = val(1);
      if (n === null) return null;
      if (n < 0 || n > 0xff) return err(`"${operands[1]}" does not fit in a byte (0x00–0xFF)`);
      return 0xc000 | (x << 8) | n;
    }

    case "drw": {
      if (!expectOperands(operands, 3, mnemonic, line, errors)) return null;
      const x = reg(0);
      const y = reg(1);
      if (x === null || y === null) return null;
      const n = val(2);
      if (n === null) return null;
      if (n < 0 || n > 15) return err(`sprite height "${operands[2]}" must be 0–15`);
      return 0xd000 | (x << 8) | (y << 4) | n;
    }

    case "skp":
    case "sknp": {
      if (!expectOperands(operands, 1, mnemonic, line, errors)) return null;
      const x = reg(0);
      if (x === null) return null;
      return 0xe000 | (x << 8) | (mnemonic === "skp" ? 0x9e : 0xa1);
    }
  }
  return err(`unknown mnemonic "${mnemonic}"`);
}

function encodeLd(
  operands: string[],
  line: number,
  errors: AsmError[],
  constants: Record<string, number>,
  labels: Record<string, number>,
  err: (msg: string) => null,
  val: (i: number) => number | null,
  reg: (i: number) => number | null,
): number | null {
  if (operands.length !== 2) {
    errors.push({ line, message: `"ld" expects 2 operands, got ${operands.length}` });
    return null;
  }
  const dst = operands[0].toLowerCase();
  const src = operands[1].toLowerCase();

  // ld i, addr
  if (dst === "i") {
    const a = val(1);
    if (a === null) return null;
    if (a < 0 || a > 0xfff) return err(`address ${fmt(a)} is out of range (0x000–0xFFF)`);
    return 0xa000 | a;
  }
  // ld dt/st, vx
  if (dst === "dt" || dst === "st") {
    const r = reg(1);
    if (r === null) return null;
    return 0xf000 | (r << 8) | (dst === "dt" ? 0x15 : 0x18);
  }
  // ld f, vx / ld b, vx
  if (dst === "f") {
    const r = reg(1);
    if (r === null) return null;
    return 0xf000 | (r << 8) | 0x29;
  }
  if (dst === "b") {
    const r = reg(1);
    if (r === null) return null;
    return 0xf000 | (r << 8) | 0x33;
  }
  // ld [i], vx
  if (dst === "[i]") {
    const r = reg(1);
    if (r === null) return null;
    return 0xf000 | (r << 8) | 0x55;
  }
  // ld vx, [i] | ld vx, dt | ld vx, k | ld vx, nn | ld vx, vy
  const x = parseReg(operands[0], line, errors);
  if (x === null) return err(`cannot use "${operands[0]}" as a destination for "ld"`);
  if (src === "[i]") return 0xf000 | (x << 8) | 0x65;
  if (src === "dt") return 0xf000 | (x << 8) | 0x07;
  if (src === "k") return 0xf000 | (x << 8) | 0x0a;
  const y = parseReg(operands[1], line, errors);
  if (y !== null) return 0x8000 | (x << 8) | (y << 4);
  if (
    /^[vV][0-9a-zA-Z]+$/.test(src) &&
    !(src.toLowerCase() in constants) &&
    !(src.toLowerCase() in labels)
  )
    return err(`"${operands[1]}" is not a register (expected V0..VF)`);
  const n = val(1);
  if (n === null) return null;
  if (n < 0 || n > 0xff) return err(`"${operands[1]}" does not fit in a byte (0x00–0xFF)`);
  return 0x6000 | (x << 8) | n;
}
