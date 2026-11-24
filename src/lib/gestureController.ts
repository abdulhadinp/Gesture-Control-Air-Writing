/**
 * gestureController.ts
 * --------------------
 * Translates finger states into high-level Gesture enums.
 * Uses a majority-vote sliding window (7 frames) for rock-solid temporal stability.
 */

export enum Gesture {
  IDLE     = "IDLE",
  DRAW     = "DRAW",
  ERASE    = "ERASE",
  CLEAR    = "CLEAR",
  PAN      = "PAN",
}

export interface FingerStates {
  thumb: boolean;
  index: boolean;
  middle: boolean;
  ring: boolean;
  pinky: boolean;
}

const GESTURE_WIN = 7;
const MIN_VOTES   = 3;

export class GestureController {
  private history: Gesture[] = [];
  current: Gesture = Gesture.IDLE;

  private classify(states: FingerStates | null): Gesture {
    if (!states) return Gesture.IDLE;
    const { thumb: t, index: i, middle: m, ring: r, pinky: p } = states;

    // 1. Open palm (all 5 fingers extended) → CLEAR
    if (t && i && m && r && p) return Gesture.CLEAR;

    // 2. Four fingers up (no thumb) → PAN
    if (!t && i && m && r && p) return Gesture.PAN;

    // 3. Index + Middle fingers up → ERASE
    const auxOpen = (r ? 1 : 0) + (p ? 1 : 0);
    if (i && m && auxOpen <= 1) return Gesture.ERASE;

    // 4. Index finger only up → DRAW
    if (i && !m && auxOpen <= 1) return Gesture.DRAW;

    // 5. Default idle
    return Gesture.IDLE;
  }

  update(states: FingerStates | null): Gesture {
    const raw = this.classify(states);
    this.history.push(raw);
    if (this.history.length > GESTURE_WIN) this.history.shift();

    if (this.history.length >= MIN_VOTES) {
      const counts: Record<string, number> = {};
      for (const g of this.history) counts[g] = (counts[g] ?? 0) + 1;
      const winner = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
      this.current = winner as Gesture;
    }

    return this.current;
  }

  reset() {
    this.history = [];
    this.current = Gesture.IDLE;
  }
}

// ── Two-hand gesture helpers ──────────────────────────────────
export function isOpenPalm(s: FingerStates): boolean {
  return s.thumb && s.index && s.middle && s.ring && s.pinky;
}

export function isFourFingers(s: FingerStates): boolean {
  return !s.thumb && s.index && s.middle && s.ring && s.pinky;
}

export function isFist(s: FingerStates): boolean {
  return [s.thumb, s.index, s.middle, s.ring, s.pinky].filter(Boolean).length <= 1;
}

export function isIndexPose(s: FingerStates): boolean {
  return s.index && !s.middle && (s.ring ? 1 : 0) + (s.pinky ? 1 : 0) <= 1;
}
