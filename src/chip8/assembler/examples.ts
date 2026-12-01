/**
 * CHIPWAVE FORGE — example gallery.
 *
 * Every example is a real, complete CHIP-8 program in CHIPWAVE assembly.
 * The test-suite assembles AND executes each one; the gallery ships the
 * same bytes users see.
 */

export interface Example {
  id: string;
  title: string;
  blurb: string;
  difficulty: "starter" | "easy" | "medium";
  source: string;
}

export const EXAMPLES: Example[] = [
  {
    id: "starter",
    title: "Starter template",
    blurb: "The commented skeleton: screen, registers, one sprite, one beep.",
    difficulty: "starter",
    source: `; ── CHIPWAVE starter template ─────────────────────────
; V0..VF are 8-bit registers (VF doubles as a flag).
; I is the 12-bit index register. The screen is 64x32.
; drw draws 8-wide sprites and XORs them onto the screen.
; The 60 Hz delay timer (dt) and sound timer (st) count down.
.org 0x200
start:
    cls                 ; clear the screen
    ld v0, 28           ; x = 28
    ld v1, 14           ; y = 14
    ld i, sprite        ; point I at the sprite data below
    drw v0, v1, 4       ; draw 4 rows
    ld v2, 30           ; half a second at 60 Hz
    ld st, v2           ; beep!
hang:
    jp hang             ; park the program counter

sprite:
    .byte %01101100
    .byte %11111110
    .byte %01101100
    .byte %01101100
`,
  },
  {
    id: "hello-sprite",
    title: "Hello, sprite",
    blurb: "Draw a little invader dead-centre, with a beep to say hi.",
    difficulty: "starter",
    source: `; HELLO, SPRITE — an 8x8 invader, centred on screen
.org 0x200
start:
    cls
    ld v0, 28           ; (64 - 8) / 2 = 28 → dead centre
    ld v1, 12           ; (32 - 8) / 2 = 12
    ld i, invader
    drw v0, v1, 8
    ld v3, 4
    ld st, v3           ; a short chirp
hang:
    jp hang

invader:
    .byte %00100100
    .byte %00100100
    .byte %01111110
    .byte %11011011
    .byte %11111111
    .byte %10111101
    .byte %10100101
    .byte %01000010
`,
  },
  {
    id: "moving-paddle",
    title: "Moving paddle",
    blurb: "Steer a paddle with Q (key 4) and E (key 6). Your first input.",
    difficulty: "easy",
    source: `; MOVING PADDLE — steer with Q (key 4) and E (key 6)
.org 0x200
start:
    cls
    ld v0, 28           ; paddle x
    ld v1, 29           ; paddle y
    ld i, paddle
    drw v0, v1, 1
loop:
    ld v5, 2            ; pace the loop with the delay timer
    ld dt, v5
wait:
    ld v5, dt
    se v5, 0
    jp wait

    ld v5, 4            ; key 4 (Q) pressed?
    skp v5
    jp try_right
    ld v5, v0
    se v5, 0            ; already at the left wall?
    jp go_left
    jp draw
go_left:
    ld i, paddle
    drw v0, v1, 1       ; XOR-erase at the old spot
    add v0, 254         ; x -= 2
    jp draw
try_right:
    ld v5, 6            ; key 6 (E)?
    skp v5
    jp draw
    ld v5, v0
    se v5, 56           ; right wall (64 - 8)?
    jp go_right
    jp draw
go_right:
    ld i, paddle
    drw v0, v1, 1
    add v0, 2
draw:
    ld i, paddle
    drw v0, v1, 1
    jp loop

paddle:
    .byte 0xFF
`,
  },
  {
    id: "maze-walker",
    title: "Random maze walker",
    blurb: "The 1977 screensaver: one pixel-wide walls, random turns, forever.",
    difficulty: "easy",
    source: `; RANDOM MAZE WALKER — my take on the classic COSMAC VIP screensaver.
; Draw a 1-px-wide, 4-px-tall wall piece, then randomly step right
; or down and wrap around the screen. Mazes appear out of nothing.
.org 0x200
start:
    cls
    ld v0, 0            ; x
    ld v1, 0            ; y
loop:
    ld i, wall
    drw v0, v1, 4
    rnd v2, 1           ; 0 → step right, 1 → step down
    se v2, 0
    jp step_down
    add v0, 4
    ld v3, 63
    and v0, v3          ; wrap x within 0..63
    jp loop
step_down:
    add v1, 4
    ld v3, 31
    and v1, v3          ; wrap y within 0..31
    jp loop

wall:
    .byte 0x80, 0x80, 0x80, 0x80
`,
  },
  {
    id: "tiny-beep",
    title: "Tiny beep",
    blurb: "The sound timer is a square-wave buzzer. Three tones, one lesson.",
    difficulty: "easy",
    source: `; TINY BEEP — melody via the 60 Hz sound timer.
; st > 0 means "buzzer on". A visual tick blinks with each note.
.org 0x200
start:
    cls
    ld i, tick
    ld v1, 28
    ld v2, 15

    drw v1, v2, 1       ; tick ON
    ld v0, 9
    ld st, v0           ; note 1: 9/60 sec
    ld dt, v0
w1: ld v3, dt
    se v3, 0
    jp w1

    drw v1, v2, 1       ; tick OFF
    ld v0, 9
    ld st, v0           ; note 2
    ld dt, v0
    drw v1, v2, 1       ; tick ON
w2: ld v3, dt
    se v3, 0
    jp w2

    ld v0, 20
    ld st, v0           ; note 3: long
hang:
    jp hang

tick:
    .byte 0xFF
`,
  },
  {
    id: "bouncing-ball",
    title: "Bouncing ball",
    blurb: "Velocity registers, four walls, zero excuses. Physics in 30 instructions.",
    difficulty: "medium",
    source: `; BOUNCING BALL — one sprite, four walls.
; v2 = dx (+1 / -1 stored as 1 / 255), v3 = dy.
.org 0x200
start:
    cls
    ld v0, 28           ; x
    ld v1, 12           ; y
    ld v2, 1            ; dx
    ld v3, 1            ; dy
    ld i, ball
    drw v0, v1, 4
loop:
    ld v4, 1            ; 60 Hz pacing via delay timer
    ld dt, v4
pace:
    ld v4, dt
    se v4, 0
    jp pace

    ld i, ball
    drw v0, v1, 4       ; erase (XOR)

    ld v4, v0           ; bounce off the left wall?
    se v4, 0
    jp chk_right
    ld v2, 1
chk_right:
    ld v4, v0           ; right wall (64 - 8)?
    se v4, 56
    jp x_ok
    ld v2, 255          ; dx = -1
x_ok:
    ld v4, v1           ; ceiling?
    se v4, 0
    jp chk_floor
    ld v3, 1
chk_floor:
    ld v4, v1           ; floor (32 - 4)?
    se v4, 28
    jp y_ok
    ld v3, 255
y_ok:
    add v0, v2          ; x += dx
    add v1, v3          ; y += dy
    drw v0, v1, 4
    jp loop

ball:
    .byte %00111100
    .byte %01100110
    .byte %01100110
    .byte %00111100
`,
  },
];
