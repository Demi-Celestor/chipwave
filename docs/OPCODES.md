# The classic CHIP-8 instruction set (as implemented)

All 35 opcodes are implemented and unit-tested (`src/chip8/__tests__/core.test.ts`).
Registers V0..VF (VF = flag), 12-bit addresses NNN, bytes NN, nibbles N/X/Y.

| Opcode | Mnemonic | Behaviour | Notes |
|---|---|---|---|
| 00E0 | CLS | clear screen | |
| 00EE | RET | return | halt on empty stack |
| 0NNN | SYS | ignored | documented no-op (no RCA 1802 inside) |
| 1NNN | JP NNN | jump | |
| 2NNN | CALL NNN | push PC+2, jump | halt on stack overflow (16) |
| 3XNN | SE Vx,NN | skip if equal | |
| 4XNN | SNE Vx,NN | skip if not equal | |
| 5XY0 | SE Vx,Vy | skip if equal | X≠0 nibble halts |
| 6XNN | LD Vx,NN | load byte | |
| 7XNN | ADD Vx,NN | add byte | VF deliberately untouched |
| 8XY0 | LD Vx,Vy | copy | |
| 8XY1 | OR | bitwise or | quirk: VF = result (VIP) |
| 8XY2 | AND | bitwise and | quirk: VF = result (VIP) |
| 8XY3 | XOR | bitwise xor | quirk: VF = result (VIP) |
| 8XY4 | ADD Vx,Vy | add with carry | VF=1 on overflow |
| 8XY5 | SUB Vx,Vy | subtract | VF=1 when no borrow |
| 8XY6 | SHR | shift right 1 | quirk: source VX (modern) or VY (VIP); VF = dropped bit |
| 8XY7 | SUBN | reversed subtract | VF=1 when no borrow |
| 8XYE | SHL | shift left 1 | same source quirk; VF = bit pushed out |
| 9XY0 | SNE Vx,Vy | skip if different | |
| ANNN | LD I,NNN | index load | |
| BNNN | JP V0 | jump + V0 | quirk: CHIP-48 VX variant supported |
| CXNN | RND | xorshift32 & NN | PRNG state serialized in snapshots |
| DXYN | DRW | XOR sprite, N rows | VF=1 iff pixels erased; quirk: clip (VIP) or wrap |
| EX9E | SKP Vx | skip if key down | key index masked to 0..F |
| EXA1 | SKNP Vx | skip if key up | |
| FX07 | LD Vx,DT | read delay timer | |
| FX0A | LD Vx,K | wait for key | **edge-triggered**: completes only on a fresh key-down while waiting; burns no cycles |
| FX15 | LD DT,Vx | set delay timer | |
| FX18 | LD ST,Vx | set sound timer | buzzer while > 0 |
| FX1E | ADD I,Vx | index add | |
| FX29 | LD F,Vx | font sprite address | (Vx & F) × 5 |
| FX33 | BCD | hundreds/tens/ones at I..I+2 | |
| FX55 | LD [I],Vx | store V0..Vx | quirk: I += X+1 (VIP) or unchanged |
| FX65 | LD Vx,[I] | load V0..Vx | same I quirk |

Unknown/invalid opcodes halt the machine with the opcode and address in the
reason string; the UI offers a reset. `loadRom` validates size (≤ 3584),
empty files, and all-printable "text" uploads.
