/**
 * handTracker.ts
 * --------------
 * Thin wrapper around MediaPipe Hands (loaded from CDN).
 * Returns per-finger extension states and landmark pixel coords.
 * Mirrors the Python HandTracker logic exactly.
 */

import type { FingerStates } from "./gestureController";

// MediaPipe Hands landmark indices
const WRIST = 0;
const THUMB_CMC = 1; const THUMB_MCP = 2; const THUMB_IP = 3; const THUMB_TIP = 4;
const INDEX_MCP = 5; const INDEX_PIP = 6; const INDEX_DIP = 7; const INDEX_TIP = 8;
const MIDDLE_MCP = 9; const MIDDLE_PIP = 10; const MIDDLE_DIP = 11; const MIDDLE_TIP = 12;
const RING_MCP = 13; const RING_PIP = 14; const RING_DIP = 15; const RING_TIP = 16;
const PINKY_MCP = 17; const PINKY_PIP = 18; const PINKY_DIP = 19; const PINKY_TIP = 20;

export interface Landmark {
  x: number; // normalized [0,1]
  y: number;
  z: number;
}

export interface HandInfo {
  label: string; // "Left" | "Right"
  states: FingerStates;
  indexTip: { x: number; y: number } | null;
  center: { x: number; y: number };
  landmarks: Landmark[];
}

// ── Finger state from raw landmarks ─────────────────────────
function fingerStatesFor(lm: Landmark[]): FingerStates {
  const idxMcpX = lm[INDEX_MCP].x;
  const wristX = lm[WRIST].x;

  // Thumb: horizontal comparison (works for mirrored feed)
  const thumbExt =
    idxMcpX > wristX
      ? lm[THUMB_TIP].x < lm[THUMB_IP].x // right hand
      : lm[THUMB_TIP].x > lm[THUMB_IP].x; // left hand

  const handScale = Math.max(
    1e-4,
    Math.hypot(
      lm[INDEX_MCP].x - lm[PINKY_PIP].x,
      lm[INDEX_MCP].y - lm[PINKY_PIP].y
    )
  );

  const extScore = (tipId: number, pipId: number) =>
    (lm[pipId].y - lm[tipId].y) / handScale;

  const idxS = extScore(INDEX_TIP, INDEX_PIP);
  const midS = extScore(MIDDLE_TIP, MIDDLE_PIP);
  const rngS = extScore(RING_TIP, RING_PIP);
  const pkyS = extScore(PINKY_TIP, PINKY_PIP);

  return {
    thumb: thumbExt,
    index: idxS > -0.08,
    middle: midS > -0.03,
    ring: rngS > 0.02,
    pinky: pkyS > 0.02,
  };
}

// ── Normalize a landmark to pixel coords (mirrored) ─────────
function toPixel(
  lm: Landmark,
  fw: number,
  fh: number
): { x: number; y: number } {
  return { x: lm.x * fw, y: lm.y * fh };
}

// ── Build HandInfo array from MediaPipe results ──────────────
export function buildHandInfos(
  multiHandLandmarks: Landmark[][],
  multiHandedness: { label: string }[],
  fw: number,
  fh: number
): HandInfo[] {
  return multiHandLandmarks.map((lm, i) => {
    const label = multiHandedness[i]?.label ?? "Unknown";
    const states = fingerStatesFor(lm);
    const indexTipLm = lm[INDEX_TIP];
    const indexTip = indexTipLm ? toPixel(indexTipLm, fw, fh) : null;
    const wristPx = toPixel(lm[WRIST], fw, fh);
    const mmcpPx = toPixel(lm[MIDDLE_MCP], fw, fh);
    const center = {
      x: (wristPx.x + mmcpPx.x) / 2,
      y: (wristPx.y + mmcpPx.y) / 2,
    };
    return { label, states, indexTip, center, landmarks: lm };
  });
}

// ── Draw skeleton on a canvas ────────────────────────────────
const CONNECTIONS: [number, number][] = [
  [WRIST, THUMB_CMC], [THUMB_CMC, THUMB_MCP], [THUMB_MCP, THUMB_IP], [THUMB_IP, THUMB_TIP],
  [WRIST, INDEX_MCP], [INDEX_MCP, INDEX_PIP], [INDEX_PIP, INDEX_DIP], [INDEX_DIP, INDEX_TIP],
  [WRIST, MIDDLE_MCP], [MIDDLE_MCP, MIDDLE_PIP], [MIDDLE_PIP, MIDDLE_DIP], [MIDDLE_DIP, MIDDLE_TIP],
  [WRIST, RING_MCP], [RING_MCP, RING_PIP], [RING_PIP, RING_DIP], [RING_DIP, RING_TIP],
  [WRIST, PINKY_MCP], [PINKY_MCP, PINKY_PIP], [PINKY_PIP, PINKY_DIP], [PINKY_DIP, PINKY_TIP],
  [INDEX_MCP, MIDDLE_MCP], [MIDDLE_MCP, RING_MCP], [RING_MCP, PINKY_MCP],
];

export function drawLandmarks(
  ctx: CanvasRenderingContext2D,
  infos: HandInfo[],
  fw: number,
  fh: number,
  gesture: string
) {
  ctx.clearRect(0, 0, fw, fh);

  for (const info of infos) {
    const lm = info.landmarks;

    // Skeleton lines
    ctx.strokeStyle = "rgba(0, 230, 120, 0.7)";
    ctx.lineWidth = 2;
    for (const [a, b] of CONNECTIONS) {
      const pa = toPixel(lm[a], fw, fh);
      const pb = toPixel(lm[b], fw, fh);
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }

    // Landmark dots
    for (let j = 0; j < lm.length; j++) {
      const pt = toPixel(lm[j], fw, fh);
      const isFingerTip = [4, 8, 12, 16, 20].includes(j);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, isFingerTip ? 5 : 3, 0, Math.PI * 2);
      ctx.fillStyle = isFingerTip ? "#44b4ff" : "rgba(0,230,120,0.8)";
      ctx.fill();
    }
  }
}
