/**
 * handTracker.ts
 * --------------
 * MediaPipe landmark extraction, finger state detection, and skeleton drawing.
 * All coordinates are mirrored horizontally upfront to match natural mirror view.
 */

import type { FingerStates } from "./gestureController";

// MediaPipe landmark indices
const WRIST = 0;
const THUMB_CMC = 1; const THUMB_MCP = 2; const THUMB_IP = 3; const THUMB_TIP = 4;
const INDEX_MCP = 5; const INDEX_PIP = 6; const INDEX_DIP = 7; const INDEX_TIP = 8;
const MIDDLE_MCP = 9; const MIDDLE_PIP = 10; const MIDDLE_DIP = 11; const MIDDLE_TIP = 12;
const RING_MCP = 13; const RING_PIP = 14; const RING_DIP = 15; const RING_TIP = 16;
const PINKY_MCP = 17; const PINKY_PIP = 18; const PINKY_DIP = 19; const PINKY_TIP = 20;

export interface Landmark {
  x: number; // normalized [0, 1]
  y: number;
  z: number;
}

export interface HandInfo {
  label: string;
  states: FingerStates;
  indexTip: { x: number; y: number } | null;
  center: { x: number; y: number };
  landmarks: Landmark[];
}

// Convert mirrored normalized landmark to screen pixel coords
function toPixel(lm: Landmark, fw: number, fh: number): { x: number; y: number } {
  return {
    x: lm.x * fw,
    y: lm.y * fh,
  };
}

// ── Finger states from mirrored landmarks (matches Python's mirrored geometry) ──
function fingerStatesFor(lm: Landmark[]): FingerStates {
  const idxMcpX = lm[INDEX_MCP].x;
  const wristX = lm[WRIST].x;

  // Thumb geometry in mirror: tip must be further from palm center than IP joint
  const thumbExt =
    idxMcpX > wristX
      ? lm[THUMB_TIP].x < lm[THUMB_IP].x
      : lm[THUMB_TIP].x > lm[THUMB_IP].x;

  const handScale = Math.max(
    1e-4,
    Math.hypot(
      lm[INDEX_MCP].x - lm[PINKY_PIP].x,
      lm[INDEX_MCP].y - lm[PINKY_PIP].y
    )
  );

  const extScore = (tipId: number, pipId: number) =>
    (lm[pipId].y - lm[tipId].y) / handScale;

  return {
    thumb: thumbExt,
    index: extScore(INDEX_TIP, INDEX_PIP) > -0.08,
    middle: extScore(MIDDLE_TIP, MIDDLE_PIP) > -0.03,
    ring: extScore(RING_TIP, RING_PIP) > 0.02,
    pinky: extScore(PINKY_TIP, PINKY_PIP) > 0.02,
  };
}

// ── Build HandInfo array ──────────────────────────────────────
export function buildHandInfos(
  multiHandLandmarks: Landmark[][],
  multiHandedness: { label: string }[],
  fw: number,
  fh: number
): HandInfo[] {
  return multiHandLandmarks.map((lm, i) => {
    // Mirror horizontally upfront so all downstream calculations are in screen/mirror space
    const mirroredLm: Landmark[] = lm.map((pt) => ({
      x: 1 - pt.x,
      y: pt.y,
      z: pt.z,
    }));

    const label = multiHandedness[i]?.label ?? "Unknown";
    const states = fingerStatesFor(mirroredLm);

    const indexTip = mirroredLm[INDEX_TIP] ? toPixel(mirroredLm[INDEX_TIP], fw, fh) : null;
    const wristPx = toPixel(mirroredLm[WRIST], fw, fh);
    const mmcpPx = toPixel(mirroredLm[MIDDLE_MCP], fw, fh);
    const center = {
      x: (wristPx.x + mmcpPx.x) / 2,
      y: (wristPx.y + mmcpPx.y) / 2,
    };

    return { label, states, indexTip, center, landmarks: mirroredLm };
  });
}

// ── Skeleton connections ──────────────────────────────────────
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
  fh: number
) {
  ctx.clearRect(0, 0, fw, fh);

  for (const info of infos) {
    const lm = info.landmarks;

    // Skeleton connections
    ctx.strokeStyle = "rgba(0, 230, 120, 0.85)";
    ctx.lineWidth = 3;
    for (const [a, b] of CONNECTIONS) {
      const pa = toPixel(lm[a], fw, fh);
      const pb = toPixel(lm[b], fw, fh);
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }

    // Joint and fingertip dots
    for (let j = 0; j < lm.length; j++) {
      const pt = toPixel(lm[j], fw, fh);
      const isFingerTip = [4, 8, 12, 16, 20].includes(j);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, isFingerTip ? 6 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = isFingerTip ? "#44b4ff" : "rgba(0, 230, 120, 0.9)";
      ctx.fill();
    }
  }
}
