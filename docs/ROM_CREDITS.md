# ROM credits & licenses

CHIPWAVE bundles **zero third-party ROMs**. Every cartridge was written for
this project in CHIPWAVE assembly (`roms/*.ch8asm`) and is MIT-licensed like
the rest of the code.

| Cartridge | Author | License | Source |
|---|---|---|---|
| Signal Storm | CHIPWAVE (2026) | MIT | `roms/attract.ch8asm` |
| Snake '26 | CHIPWAVE (2026) | MIT | `roms/snake.ch8asm` |
| Glide | CHIPWAVE (2026) | MIT | `roms/glide.ch8asm` |
| Breakout '26 | CHIPWAVE (2026) | MIT | `roms/breakout.ch8asm` |
| Pong '26 | CHIPWAVE (2026) | MIT | `roms/pong.ch8asm` |
| Keep-Up | CHIPWAVE (2026) | MIT | `roms/keepup.ch8asm` |
| Maze Walker | CHIPWAVE (2026) | MIT | `roms/maze.ch8asm` — an original implementation of the classic 1977 screensaver *algorithm* (the algorithm itself is folklore; this code is ours) |
| Bounce | CHIPWAVE (2026) | MIT | `roms/bounce.ch8asm` |
| Hello, Invader | CHIPWAVE (2026) | MIT | `roms/hello.ch8asm` |
| Beeper | CHIPWAVE (2026) | MIT | `roms/beep.ch8asm` |
| Crosscheck | CHIPWAVE (2026) | MIT | `roms/crosscheck.ch8asm` |

The original 1970s ROM *files* (the historical Pong, Blinky, Space Invaders
binaries, …) are deliberately **not** bundled: their redistribution status is
murky. The **Pong '26** and **Breakout '26** cartridges in the library are
original re-implementations of those game *concepts*, written from scratch in
CHIPWAVE assembly. Users can still load their own `.ch8` files — they are
stored in the browser's IndexedDB and never leave the device.

No external test ROMs (IBM Logo, bc8test, Timendus suite) are bundled for the
same reason; opcode correctness is covered by the 104-test Vitest suite plus
the in-VM Crosscheck ROM.

The font data (`src/chip8/core/fonts.ts`) is the standard 4×5 CHIP-8 hex font
that has been re-implemented in every tutorial and interpreter for decades.
