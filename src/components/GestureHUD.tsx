"use client";

import React from "react";
import { Gesture } from "@/lib/gestureController";

const GESTURE_STYLES: Record<
  string,
  { label: string; icon: string; color: string; border: string }
> = {
  [Gesture.IDLE]: {
    label: "IDLE",
    icon: "✊",
    color: "#94a3b8",
    border: "rgba(148,163,184,0.4)",
  },
  [Gesture.DRAW]: {
    label: "DRAWING",
    icon: "☝️",
    color: "#10b981",
    border: "rgba(16,185,129,0.5)",
  },
  [Gesture.ERASE]: {
    label: "ERASING",
    icon: "✌️",
    color: "#a855f7",
    border: "rgba(168,85,247,0.5)",
  },
  [Gesture.CLEAR]: {
    label: "CLEAR!",
    icon: "🖐️",
    color: "#ef4444",
    border: "rgba(239,68,68,0.5)",
  },
  [Gesture.PAN]: {
    label: "PANNING",
    icon: "🤟",
    color: "#f59e0b",
    border: "rgba(245,158,11,0.5)",
  },
  "2H ZOOM": {
    label: "2H ZOOM",
    icon: "🤲",
    color: "#38bdf8",
    border: "rgba(56,189,248,0.5)",
  },
  "2H PAN": {
    label: "2H PAN",
    icon: "🤟🤟",
    color: "#fbbf24",
    border: "rgba(251,191,36,0.5)",
  },
  "2H CLEAR": {
    label: "2H CLEAR!",
    icon: "🖐️🖐️",
    color: "#ef4444",
    border: "rgba(239,68,68,0.5)",
  },
  "2H UNDO": {
    label: "2H UNDO",
    icon: "✊✊",
    color: "#a855f7",
    border: "rgba(168,85,247,0.5)",
  },
};

interface GestureHUDProps {
  gesture: string;
  fps: number;
  zoom: number;
  toast: string | null;
  cursor: { x: number; y: number } | null;
  tool: "pen" | "eraser";
  color: string;
  brushSize: number;
  eraserSize: number;
}

export default function GestureHUD({
  gesture,
  fps,
  zoom,
  toast,
  cursor,
  tool,
  color,
  brushSize,
  eraserSize,
}: GestureHUDProps) {
  const style = GESTURE_STYLES[gesture] ?? GESTURE_STYLES[Gesture.IDLE];

  // Cursor appearance
  const cursorSize =
    gesture === Gesture.ERASE
      ? eraserSize
      : gesture === Gesture.DRAW
      ? brushSize + 10
      : 24;
  const cursorColor =
    gesture === Gesture.DRAW
      ? color
      : gesture === Gesture.ERASE
      ? "rgba(168,85,247,0.8)"
      : gesture === Gesture.PAN
      ? "rgba(245,158,11,0.8)"
      : "rgba(255,255,255,0.4)";

  return (
    <div className="hud">
      {/* Cursor ring */}
      {cursor && (
        <div
          className="cursor-ring"
          style={{
            left: cursor.x,
            top: cursor.y,
            width: cursorSize,
            height: cursorSize,
            border: `2.5px solid ${cursorColor}`,
            background:
              gesture === Gesture.DRAW ? `${color}33` : "transparent",
            boxShadow:
              gesture === Gesture.DRAW
                ? `0 0 12px ${color}88`
                : gesture === Gesture.ERASE
                ? "0 0 12px rgba(168,85,247,0.6)"
                : "none",
          }}
        />
      )}

      {/* Gesture badge */}
      <div
        className="gesture-badge"
        style={{ color: style.color, borderColor: style.border }}
      >
        <span style={{ fontSize: 18 }}>{style.icon}</span>
        <span>{style.label}</span>
      </div>

      {/* FPS */}
      <div
        className="fps-counter"
        style={{
          color: fps >= 24 ? "#10b981" : fps >= 15 ? "#f59e0b" : "#ef4444",
        }}
      >
        FPS {Math.round(fps)}
      </div>

      {/* Zoom indicator */}
      {Math.abs(zoom - 1.0) > 0.01 && (
        <div className="zoom-badge">🔍 {zoom.toFixed(2)}×</div>
      )}

      {/* Toast notification */}
      {toast && <div className="toast">✦ {toast}</div>}
    </div>
  );
}
