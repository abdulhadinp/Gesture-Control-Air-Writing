"use client";

import { useState, useCallback } from "react";
import PermissionScreen from "@/components/PermissionScreen";
import Toolbar, { type AppState } from "@/components/Toolbar";
import GestureHUD from "@/components/GestureHUD";
import GestureGuideModal from "@/components/GestureGuideModal";
import { useAirWriting } from "@/hooks/useAirWriting";

export default function AirWritingApp() {
  const [started, setStarted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [showLandmarks, setShowLandmarks] = useState(true);
  const [showCamera, setShowCamera] = useState(true);
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  // ── Tool state ────────────────────────────────────────────
  const [toolState, setToolState] = useState<AppState>({
    tool: "pen",
    color: "#ffffff",
    brushSize: 8,
    eraserSize: 40,
    zoom: 1.0,
  });

  const patchState = useCallback((patch: Partial<AppState>) => {
    setToolState((prev) => ({ ...prev, ...patch }));
  }, []);

  const [hwState, controls] = useAirWriting(showLandmarks, showCamera);

  const handlePatch = useCallback(
    (patch: Partial<AppState>) => {
      patchState(patch);
      if (patch.tool !== undefined) controls.setTool(patch.tool);
      if (patch.color !== undefined) controls.setColor(patch.color);
      if (patch.brushSize !== undefined) controls.setBrushSize(patch.brushSize);
      if (patch.eraserSize !== undefined) controls.setEraserSize(patch.eraserSize);
    },
    [patchState, controls]
  );

  const handleStart = useCallback(async () => {
    setLoading(true);
    setCameraError(null);
    try {
      await controls.startCamera();
      setStarted(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not access camera.";
      setCameraError(msg);
    } finally {
      setLoading(false);
    }
  }, [controls]);

  const handleZoomIn = useCallback(() => {
    controls.zoomIn();
    setToolState((p) => ({ ...p, zoom: hwState.zoom }));
  }, [controls, hwState.zoom]);

  const handleZoomOut = useCallback(() => {
    controls.zoomOut();
    setToolState((p) => ({ ...p, zoom: hwState.zoom }));
  }, [controls, hwState.zoom]);

  const handleResetView = useCallback(() => {
    controls.resetView();
    setToolState((p) => ({ ...p, zoom: 1.0 }));
  }, [controls]);

  return (
    <>
      {/* ── Hidden video element for camera stream ── */}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <video
        ref={controls.videoRef}
        id="video-feed"
        autoPlay
        playsInline
        muted
        style={{
          position: "fixed",
          bottom: 0,
          right: 0,
          width: 1,
          height: 1,
          opacity: 0,
          pointerEvents: "none",
        }}
      />

      {/* ── Main App Container: ALWAYS in DOM so canvas has real dimensions ── */}
      <div className="app-container">
        {/* ── Top Toolbar ── */}
        <Toolbar
          state={toolState}
          onChange={handlePatch}
          onClear={controls.clear}
          onUndo={controls.undo}
          onSave={controls.save}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          onResetView={handleResetView}
          showLandmarks={showLandmarks}
          onToggleLandmarks={() => setShowLandmarks((v) => !v)}
          showCamera={showCamera}
          onToggleCamera={() => setShowCamera((v) => !v)}
          onOpenGuide={() => setIsGuideOpen(true)}
        />

        {/* ── Canvas Layer Area ── */}
        <div className="canvas-area">
          {/* Layer 1: Live mirrored camera feed */}
          <canvas ref={controls.camCanvasRef} id="camera-canvas" />

          {/* Layer 2: Real-time air writing strokes */}
          <canvas
            ref={controls.drawCanvasRef}
            id="drawing-canvas"
            onPointerDown={controls.onCanvasPointerDown}
            onPointerMove={controls.onCanvasPointerMove}
            onPointerUp={controls.onCanvasPointerUp}
          />

          {/* Layer 3: Hand skeleton tracking overlay */}
          <canvas ref={controls.landmarkCanvasRef} id="landmark-canvas" />

          {/* Layer 4: HUD indicators with Air Click Dwell Timer */}
          <GestureHUD
            gesture={hwState.gesture}
            fps={hwState.fps}
            zoom={hwState.zoom}
            toast={hwState.toast}
            cursor={hwState.cursor}
            tool={toolState.tool}
            color={toolState.color}
            brushSize={toolState.brushSize}
            eraserSize={toolState.eraserSize}
            dwellProgress={hwState.dwellProgress}
            isHoveringUI={hwState.isHoveringUI}
          />
        </div>
      </div>

      {/* ── Interactive Gesture Guide Modal (Air-clickable!) ── */}
      <GestureGuideModal
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
      />

      {/* ── Permission / Welcome Modal ── */}
      {!started && (
        <PermissionScreen
          onGrant={handleStart}
          error={cameraError}
          loading={loading}
        />
      )}
    </>
  );
}
