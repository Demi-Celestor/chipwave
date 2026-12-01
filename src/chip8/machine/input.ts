/**
 * CHIPWAVE — physical keyboard input.
 *
 * Classic mapping:
 *   1 2 3 4        1 2 3 C
 *   Q W E R   →    4 5 6 D
 *   A S D F        7 8 9 E
 *   Z X C V        A 0 B F
 *
 * Fully remappable. Keys are released on blur/visibility loss so games
 * never see stuck input. Listeners are attached only while enabled.
 */

/** physical KeyboardEvent.code → CHIP-8 hex key */
export type Keymap = Record<string, number>;

export const DEFAULT_KEYMAP: Keymap = {
  Digit1: 0x1, Digit2: 0x2, Digit3: 0x3, Digit4: 0xc,
  KeyQ: 0x4, KeyW: 0x5, KeyE: 0x6, KeyR: 0xd,
  KeyA: 0x7, KeyS: 0x8, KeyD: 0x9, KeyF: 0xe,
  KeyZ: 0xa, KeyX: 0x0, KeyC: 0xb, KeyV: 0xf,
};

/** CHIP-8 key → default physical key label */
export const KEY_LABELS: Record<number, string> = {
  0x1: "1", 0x2: "2", 0x3: "3", 0xc: "4",
  0x4: "Q", 0x5: "W", 0x6: "E", 0xd: "R",
  0x7: "A", 0x8: "S", 0x9: "D", 0xe: "F",
  0xa: "Z", 0x0: "X", 0xb: "C", 0xf: "V",
};

/** chip8 key → its hex glyph, laid out like the COSMAC VIP keypad */
export const KEYPAD_LAYOUT: number[][] = [
  [0x1, 0x2, 0x3, 0xc],
  [0x4, 0x5, 0x6, 0xd],
  [0x7, 0x8, 0x9, 0xe],
  [0xa, 0x0, 0xb, 0xf],
];

export class InputManager {
  private keymap: Keymap = { ...DEFAULT_KEYMAP };
  private enabled = false;
  /** currently held physical codes (for UI indicators) */
  readonly held = new Set<number>();
  private onKeyDown = (e: KeyboardEvent) => this.handle(e, true);
  private onKeyUp = (e: KeyboardEvent) => this.handle(e, false);
  private onBlur = () => this.releaseAll();
  private onVisibility = () => {
    if (document.hidden) this.releaseAll();
  };
  private target: (key: number, pressed: boolean) => void;

  constructor(target: (key: number, pressed: boolean) => void) {
    this.target = target;
  }

  setKeymap(map: Keymap): void {
    this.releaseAll();
    this.keymap = { ...map };
  }

  getKeymap(): Keymap {
    return { ...this.keymap };
  }

  setEnabled(on: boolean): void {
    if (on === this.enabled) return;
    this.enabled = on;
    if (on) {
      window.addEventListener("keydown", this.onKeyDown);
      window.addEventListener("keyup", this.onKeyUp);
      window.addEventListener("blur", this.onBlur);
      document.addEventListener("visibilitychange", this.onVisibility);
    } else {
      window.removeEventListener("keydown", this.onKeyDown);
      window.removeEventListener("keyup", this.onKeyUp);
      window.removeEventListener("blur", this.onBlur);
      document.removeEventListener("visibilitychange", this.onVisibility);
      this.releaseAll();
    }
  }

  private isTypingTarget(t: EventTarget | null): boolean {
    const el = t as HTMLElement | null;
    if (!el) return false;
    const tag = el.tagName;
    return (
      tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable
    );
  }

  private handle(e: KeyboardEvent, pressed: boolean): void {
    if (this.isTypingTarget(e.target)) return;
    const key = this.keymap[e.code];
    if (key === undefined) return;
    e.preventDefault();
    if (pressed) this.held.add(key);
    else this.held.delete(key);
    this.target(key, pressed);
  }

  releaseAll(): void {
    for (const key of Array.from(this.held)) {
      this.held.delete(key);
      this.target(key, false);
    }
  }

  dispose(): void {
    this.setEnabled(false);
  }
}
