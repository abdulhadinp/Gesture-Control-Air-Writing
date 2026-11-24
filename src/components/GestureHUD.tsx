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
    color: "#6b7280",
    border: "rgba(107,114,128,0.4)",
  },
  [Gesture.DRAW]: {
    label: "DRAWING",
    icon: "☝️",
    color: "#10b981",
    border: "rgba(16,185,129,0.4)",
  },
  [Gesture.ERASE]: {
    label: "ERASING",
    icon: "✌️",
    color: "#6366f1",
    border: "rgba(99,102,241,0.4)",
  },
  [Gesture.CLEAR]: {
    label: "CLEAR!",
    icon: "🖐️",
    color: "#ef4444",
    border: "rgba(239,68,68,0.4)",
  },
  [Gesture.PAN]: {
    label: "PANNING",
    icon: "🤟",
    color: "#f59e0b",
    border: "rgba(245,158,11,0.4)",
  },
  [Gesture.UI_HOVER]: {
    label: "SELECTING",
    icon: "👆",
    color: "#44b4ff",
    border: "rgba(68,180,255,0.4)",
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
      ? brushSize + 8
      : 24;
  const cursorColor =
    gesture === Gesture.DRAW
      ? color
      : gesture === Gesture.ERASE
      ? "rgba(99,102,241,0.6)"
      : gesture === Gesture.PAN
      ? "rgba(245,158,11,0.6)"
      : "rgba(255,255,255,0.3)";

  return (
    <div className="hud">
      {/* Cursor ring */}
      {cursor && gesture !== Gesture.IDLE && (
        <div
          className="cursor-ring"
          style={{
            left: cursor.x,
            top: cursor.y,
            width: cursorSize,
            height: cursorSize,
            border: `2px solid ${cursorColor}`,
            background:
              gesture === Gesture.DRAW ? `${color}22` : "transparent",
            boxShadow:
              gesture === Gesture.DRAW
                ? `0 0 8px ${color}66`
                : gesture === Gesture.ERASE
                ? "0 0 8px rgba(99,102,241,0.4)"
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

      {/* Zoom */}
      {zoom !== 1.0 && (
        <div className="zoom-badge">🔍 {zoom.toFixed(2)}×</div>
      )}

      {/* Toast notification */}
      {toast && <div className="toast">✦ {toast}</div>}
    </div>
  );
}
