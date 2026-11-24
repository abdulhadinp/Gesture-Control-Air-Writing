/**
 * gestureController.ts
 * --------------------
 * High-speed, responsive gesture classification with jitter protection.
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

const GESTURE_WIN = 4; // Fast 4-frame window (~65ms) for lightning-fast responsiveness

export class GestureController {
  private history: Gesture[] = [];
  current: Gesture = Gesture.IDLE;

  private classify(states: FingerStates | null): Gesture {
    if (!states) return Gesture.IDLE;
    const { thumb: t, index: i, middle: m, ring: r, pinky: p } = states;

    // 1. Open palm (all 5 extended) → CLEAR
    if (t && i && m && r && p) return Gesture.CLEAR;

    // 2. Four fingers up (thumb curled) → PAN
    if (!t && i && m && r && p) return Gesture.PAN;

    // 3. Index + Middle both up → ERASE
    if (i && m) return Gesture.ERASE;

    // 4. Index up and Middle curled → DRAW (never misses even if pinky/ring relax)
    if (i && !m) return Gesture.DRAW;

    return Gesture.IDLE;
  }

  update(states: FingerStates | null): Gesture {
    const raw = this.classify(states);
    this.history.push(raw);
    if (this.history.length > GESTURE_WIN) this.history.shift();

    // Fast majority vote
    const counts: Record<string, number> = {};
    for (const g of this.history) counts[g] = (counts[g] ?? 0) + 1;
    const winner = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
    this.current = winner as Gesture;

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
  return s.index && !s.middle;
}
