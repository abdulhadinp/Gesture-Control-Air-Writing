"use client";

import React from "react";

export interface AppState {
  tool: "pen" | "eraser";
  color: string;
  brushSize: number;
  eraserSize: number;
  zoom: number;
}

interface ToolbarProps {
  state: AppState;
  onChange: (patch: Partial<AppState>) => void;
  onClear: () => void;
  onUndo: () => void;
  onSave: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
  showLandmarks: boolean;
  onToggleLandmarks: () => void;
  showCamera: boolean;
  onToggleCamera: () => void;
  onOpenGuide: () => void;
}

const COLORS = [
  { name: "White", hex: "#ffffff" },
  { name: "Sky Blue", hex: "#44b4ff" },
  { name: "Violet", hex: "#a78bfa" },
  { name: "Green", hex: "#10b981" },
  { name: "Yellow", hex: "#fbbf24" },
  { name: "Orange", hex: "#f97316" },
  { name: "Pink", hex: "#f472b6" },
  { name: "Red", hex: "#ef4444" },
];

const BRUSH_SIZES = [4, 8, 14, 22, 32];

export default function Toolbar({
  state,
  onChange,
  onClear,
  onUndo,
  onSave,
  onZoomIn,
  onZoomOut,
  onResetView,
  showLandmarks,
  onToggleLandmarks,
  showCamera,
  onToggleCamera,
  onOpenGuide,
}: ToolbarProps) {
  return (
    <div className="toolbar">
      {/* ── Tools ── */}
      <span className="toolbar-label">Tools</span>
      <div className="toolbar-section">
        <button
          className={`tb-btn ${state.tool === "pen" ? "active" : ""}`}
          onClick={() => onChange({ tool: "pen" })}
          title="Pen (☝️ point index finger)"
        >
          <span className="tb-icon">✏️</span>
          <span className="tb-label">PEN</span>
        </button>
        <button
          className={`tb-btn ${state.tool === "eraser" ? "active-purple" : ""}`}
          onClick={() => onChange({ tool: "eraser" })}
          title="Eraser (✌️ two fingers)"
        >
          <span className="tb-icon">🧹</span>
          <span className="tb-label">ERASE</span>
        </button>
      </div>

      <div className="toolbar-divider" />

      {/* ── Colours ── */}
      <span className="toolbar-label">Colour</span>
      <div className="toolbar-section">
        {COLORS.map((c) => (
          <button
            key={c.hex}
            className={`color-swatch ${state.color === c.hex ? "active" : ""}`}
            style={{ background: c.hex }}
            onClick={() => onChange({ color: c.hex })}
            title={c.name}
          />
        ))}
      </div>

      <div className="toolbar-divider" />

      {/* ── Brush size ── */}
      <span className="toolbar-label">Brush</span>
      <div className="toolbar-section">
        {BRUSH_SIZES.map((s) => (
          <button
            key={s}
            className={`size-btn ${
              state.tool === "pen" && state.brushSize === s ? "active" : ""
            }`}
            onClick={() => onChange({ brushSize: s })}
            title={`Brush size ${s}`}
          >
            <span
              className="size-dot"
              style={{
                width: Math.min(s, 20),
                height: Math.min(s, 20),
                background:
                  state.tool === "pen" && state.brushSize === s
                    ? "#44b4ff"
                    : "#94a3b8",
                borderRadius: "50%",
              }}
            />
          </button>
        ))}
      </div>

      <div className="toolbar-divider" />

      {/* ── Eraser size ── */}
      <span className="toolbar-label">Eraser</span>
      <div className="toolbar-section">
        {[20, 40, 60].map((s) => (
          <button
            key={s}
            className={`size-btn ${
              state.tool === "eraser" && state.eraserSize === s ? "active" : ""
            }`}
            onClick={() => onChange({ eraserSize: s })}
            title={`Eraser size ${s}`}
          >
            <span
              className="size-dot"
              style={{
                width: Math.min(s / 2, 20),
                height: Math.min(s / 2, 20),
                background:
                  state.tool === "eraser" && state.eraserSize === s
                    ? "#a78bfa"
                    : "#94a3b8",
                borderRadius: "50%",
              }}
            />
          </button>
        ))}
      </div>

      <div className="toolbar-divider" />

      {/* ── Zoom ── */}
      <span className="toolbar-label">Zoom</span>
      <div className="toolbar-section">
        <button className="tb-btn" onClick={onZoomIn} title="Zoom in (+)">
          <span className="tb-icon">🔍</span>
          <span className="tb-label">IN</span>
        </button>
        <button className="tb-btn" onClick={onZoomOut} title="Zoom out (-)">
          <span className="tb-icon">🔎</span>
          <span className="tb-label">OUT</span>
        </button>
        <button className="tb-btn" onClick={onResetView} title="Reset view (0)">
          <span className="tb-icon">⌂</span>
          <span className="tb-label">RESET</span>
        </button>
      </div>

      <div className="toolbar-divider" />

      {/* ── Actions ── */}
      <span className="toolbar-label">Actions</span>
      <div className="toolbar-section">
        <button className="tb-btn" onClick={onUndo} title="Undo (U)">
          <span className="tb-icon">↩️</span>
          <span className="tb-label">UNDO</span>
        </button>
        <button className="tb-btn danger" onClick={onClear} title="Clear (C)">
          <span className="tb-icon">🗑️</span>
          <span className="tb-label">CLEAR</span>
        </button>
        <button className="tb-btn" onClick={onSave} title="Save PNG (S)">
          <span className="tb-icon">💾</span>
          <span className="tb-label">SAVE</span>
        </button>
      </div>

      <div className="toolbar-divider" />

      {/* ── View toggles ── */}
      <span className="toolbar-label">View</span>
      <div className="toolbar-section">
        <button
          className={`tb-btn ${showLandmarks ? "active" : ""}`}
          onClick={onToggleLandmarks}
          title="Toggle hand skeleton"
        >
          <span className="tb-icon">🖐️</span>
          <span className="tb-label">BONES</span>
        </button>
        <button
          className={`tb-btn ${showCamera ? "active" : ""}`}
          onClick={onToggleCamera}
          title="Toggle camera preview"
        >
          <span className="tb-icon">📷</span>
          <span className="tb-label">CAM</span>
        </button>
      </div>

      <div className="toolbar-divider" />

      {/* ── Guide / Help Button ── */}
      <span className="toolbar-label">Help</span>
      <div className="toolbar-section">
        <button
          className="tb-btn active-purple"
          onClick={onOpenGuide}
          title="Open Gesture Guide (Air-clickable!)"
        >
          <span className="tb-icon">❓</span>
          <span className="tb-label">GUIDE</span>
        </button>
      </div>
    </div>
  );
}
