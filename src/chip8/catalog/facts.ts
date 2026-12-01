/**
 * CHIPWAVE — verified CHIP-8 facts for the landing-page ticker.
 * Every line is checkable history, no invented trivia.
 */
export const CHIP8_FACTS: string[] = [
  "CHIP-8 was created in 1977 by Joseph Weisbecker at RCA",
  "It ran on the COSMAC VIP microcomputer, built around the RCA CDP1802 CPU",
  "CHIP-8 is a language, not hardware — an interpreter written in the 1970s",
  "The screen is 64 x 32 pixels, one bit deep",
  "The whole machine state fits in 4 KB of memory",
  "Programs start at address 0x200 — everything below belongs to the interpreter",
  "There are exactly 35 opcodes in classic CHIP-8",
  "Every instruction is two bytes, big-endian",
  "16 registers, V0 through VF — VF doubles as the flag register",
  "The delay and sound timers tick at exactly 60 Hz",
  "The original keypad had 16 hex keys: 0 to F",
  "Built-in font sprites live at 0x000–0x04F: 16 digits, 5 bytes each",
  "Sprites are XOR-drawn — drawing twice erases",
  "RCA sold the COSMAC VIP as a build-it-yourself kit for hobbyists",
  "CHIP-8 made game programming accessible without assembly on bare metal",
  "The 1990s hobbyist scene revived CHIP-8 with CHIP-48 and SUPER-CHIP",
  "The buzzer is a single square wave gated by the sound timer",
  "Every draw checks for erased pixels and reports a collision in VF",
  "The BCD instruction converts a register into three decimal digits",
  "An entire CHIP-8 game can fit in 3584 bytes — the size of a tiny GIF",
];

/** Section copy for the landing page. */
export const LANDING_SECTIONS = {
  machine: {
    title: "The Machine",
    lead: "A complete 1977 computer, rebuilt instruction by instruction.",
    body: "CHIPWAVE implements the classic COSMAC VIP interpreter faithfully: 4 KB of memory, sixteen registers, two 60 Hz timers, a 16-key hex pad and a 64×32 XOR framebuffer. Every opcode is unit-tested; the compatibility quirks that split CHIP-8 implementations are explicit, documented switches.",
    stats: [
      { value: "4 KB", label: "memory" },
      { value: "35", label: "opcodes" },
      { value: "64×32", label: "display" },
      { value: "60 Hz", label: "timers" },
    ],
  },
  archive: {
    title: "The Archive",
    lead: "Originals only. Every program's source is one click away.",
    body: "No murky ROM copyright here: every bundled program was written for CHIPWAVE in CHIPWAVE's own assembly — including a full snake game, an arcade keep-up and a self-test ROM that verifies the CPU from the inside. Bring your own .ch8 files too; they never leave your browser.",
  },
  hood: {
    title: "Under the Hood",
    lead: "Open the Lab mid-game and watch the machine think.",
    body: "Registers flash when they're written. Memory glows where programs store their data. Set a breakpoint anywhere, single-step and read every instruction in plain English. Slow PONG down to a quarter speed and it becomes meditation.",
  },
  forge: {
    title: "The Playground",
    lead: "Write software for a 1977 computer in your browser.",
    body: "A real two-pass assembler with labels, line-numbered diagnostics and a one-click share link: assemble your program into a URL and it runs on any device. Your code compiles on your machine — nothing is uploaded, ever.",
  },
};
