/**
 * useAirWriting.ts
 * ----------------
 * Main React hook that wires together:
 *   MediaPipe Hands → GestureController → DrawingCanvas
 * Handles:
 *   • Camera lifecycle
 *   • Per-frame inference loop (requestAnimationFrame)
 *   • EMA cursor smoothing
 *   • Single-hand gestures (draw, erase, clear, pan, ui_hover)
 *   • Two-hand gestures (zoom, pan, clear, undo)
 *   • Keyboard shortcuts
 *   • Toast notifications
 */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DrawingCanvas } from "@/lib/drawingCanvas";
import {
  Gesture,
  GestureController,
  isOpenPalm,
  isFourFingers,
  isFist,
  isIndexPose,
} from "@/lib/gestureController";
import { buildHandInfos, drawLandmarks, type HandInfo } from "@/lib/handTracker";

// ── Tuning ────────────────────────────────────────────────────
const CURSOR_ALPHA_SLOW = 0.2;
const CURSOR_ALPHA_FAST = 0.72;
const CURSOR_FAST_PX = 35;
const CLEAR_COOLDOWN_MS = 2500;
const DUAL_UNDO_COOLDOWN_MS = 1000;
const TOOLBAR_H = 72; // px

export interface AirWritingState {
  gesture: string;
  fps: number;
  zoom: number;
  cursor: { x: number; y: number } | null;
  toast: string | null;
  cameraReady: boolean;
}

export interface AirWritingControls {
  videoRef: React.RefObject<HTMLVideoElement>;
  drawCanvasRef: React.RefObject<HTMLCanvasElement>;
  camCanvasRef: React.RefObject<HTMLCanvasElement>;
  landmarkCanvasRef: React.RefObject<HTMLCanvasElement>;
  startCamera: () => Promise<void | (() => void)>;
  stopCamera: () => void;
  clear: () => void;
  undo: () => void;
  save: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetView: () => void;
  setTool: (t: "pen" | "eraser") => void;
  setColor: (c: string) => void;
  setBrushSize: (s: number) => void;
  setEraserSize: (s: number) => void;
  toolRef: React.MutableRefObject<"pen" | "eraser">;
  colorRef: React.MutableRefObject<string>;
  brushSizeRef: React.MutableRefObject<number>;
  eraserSizeRef: React.MutableRefObject<number>;
}

// EMA smoother
function smoothCursor(
  ema: { x: number; y: number } | null,
  raw: { x: number; y: number }
): { x: number; y: number } {
  if (!ema) return raw;
  const dx = raw.x - ema.x;
  const dy = raw.y - ema.y;
  const dist = Math.hypot(dx, dy);
  const gain = Math.min(1, dist / CURSOR_FAST_PX);
  const alpha = CURSOR_ALPHA_SLOW + gain * (CURSOR_ALPHA_FAST - CURSOR_ALPHA_SLOW);
  return {
    x: (1 - alpha) * ema.x + alpha * raw.x,
    y: (1 - alpha) * ema.y + alpha * raw.y,
  };
}

export function useAirWriting(
  showLandmarks: boolean,
  showCamera: boolean
): [AirWritingState, AirWritingControls] {
  // ── Refs (mutable, no rerender) ──────────────────────────
  const videoRef = useRef<HTMLVideoElement>(null);
  const drawCanvasRef = useRef<HTMLCanvasElement>(null);
  const camCanvasRef = useRef<HTMLCanvasElement>(null);
  const landmarkCanvasRef = useRef<HTMLCanvasElement>(null);

  const engineRef = useRef<DrawingCanvas | null>(null);
  const gestureCtrlRef = useRef<GestureController>(new GestureController());
  const handsRef = useRef<unknown>(null); // MediaPipe Hands instance
  const rafRef = useRef<number>(0);
  const streamRef = useRef<MediaStream | null>(null);

  // Per-frame mutable state (not reactive)
  const cursorEma = useRef<{ x: number; y: number } | null>(null);
  const strokeActive = useRef(false);
  const eraseActive = useRef(false);
  const panPrev = useRef<{ x: number; y: number } | null>(null);
  const lastClear = useRef(0);
  const lastDualUndo = useRef(0);
  const dualZoomPrevDist = useRef<number | null>(null);
  const dualPanPrevCenter = useRef<{ x: number; y: number } | null>(null);
  const fpsBuf = useRef<number[]>([]);
  const lastT = useRef(performance.now());

  // Tool settings (mutable refs so the raf loop reads latest without stale closure)
  const toolRef = useRef<"pen" | "eraser">("pen");
  const colorRef = useRef("#ffffff");
  const brushSizeRef = useRef(8);
  const eraserSizeRef = useRef(40);

  // ── Reactive state (triggers rerender) ──────────────────
  const [gesture, setGesture] = useState<string>(Gesture.IDLE);
  const [fps, setFps] = useState(0);
  const [zoom, setZoom] = useState(1.0);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((msg: string, duration = 2000) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), duration);
  }, []);

  // ── Engine init / resize ─────────────────────────────────
  const initEngine = useCallback(() => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    if (!engineRef.current) {
      engineRef.current = new DrawingCanvas(canvas);
    } else {
      engineRef.current.resize(canvas.width, canvas.height);
    }
  }, []);

  // ── Tool setters (update refs + trigger rerender via state) ──
  const setTool = useCallback((t: "pen" | "eraser") => { toolRef.current = t; }, []);
  const setColor = useCallback((c: string) => { colorRef.current = c; }, []);
  const setBrushSize = useCallback((s: number) => { brushSizeRef.current = s; }, []);
  const setEraserSize = useCallback((s: number) => { eraserSizeRef.current = s; }, []);

  // ── Actions ──────────────────────────────────────────────
  const clear = useCallback(() => {
    engineRef.current?.clear();
    notify("Canvas cleared!");
  }, [notify]);

  const undo = useCallback(() => {
    engineRef.current?.undo();
    notify("Undo!");
  }, [notify]);

  const save = useCallback(() => {
    const url = engineRef.current?.exportPNG();
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = `air-writing-${Date.now()}.png`;
    a.click();
    notify("Saved as PNG!");
  }, [notify]);

  const zoomIn = useCallback(() => {
    const changed = engineRef.current?.zoomBy(0.15);
    if (changed) {
      setZoom(engineRef.current!.zoom);
      notify(`Zoom: ${engineRef.current!.zoom.toFixed(2)}×`, 1200);
    }
  }, [notify]);

  const zoomOut = useCallback(() => {
    const changed = engineRef.current?.zoomBy(-0.15);
    if (changed) {
      setZoom(engineRef.current!.zoom);
      notify(`Zoom: ${engineRef.current!.zoom.toFixed(2)}×`, 1200);
    }
  }, [notify]);

  const resetView = useCallback(() => {
    engineRef.current?.resetView();
    setZoom(1.0);
    notify("View reset");
  }, [notify]);

  // ── Keyboard shortcuts ───────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      switch (e.key.toLowerCase()) {
        case "u": undo(); break;
        case "c": clear(); break;
        case "s": save(); break;
        case "+": case "=": zoomIn(); break;
        case "-": zoomOut(); break;
        case "0": resetView(); break;
        case "p": toolRef.current = "pen"; break;
        case "e": toolRef.current = "eraser"; break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, clear, save, zoomIn, zoomOut, resetView]);

  // ── Two-hand gesture logic ───────────────────────────────
  const handleDualHand = useCallback(
    (infos: HandInfo[]) => {
      if (infos.length < 2) {
        dualZoomPrevDist.current = null;
        dualPanPrevCenter.current = null;
        return null;
      }
      const [h1, h2] = [...infos].sort(
        (a, b) => a.center.x - b.center.x
      );
      const s1 = h1.states, s2 = h2.states;

      // Both open palms → clear
      if (isOpenPalm(s1) && isOpenPalm(s2)) {
        const now = Date.now();
        if (now - lastClear.current > CLEAR_COOLDOWN_MS) {
          engineRef.current?.clear();
          notify("Canvas cleared! (2H)");
          lastClear.current = now;
        }
        dualZoomPrevDist.current = null;
        dualPanPrevCenter.current = null;
        return "2H CLEAR";
      }

      // Both fists → undo
      const now = Date.now();
      if (isFist(s1) && isFist(s2)) {
        if (now - lastDualUndo.current > DUAL_UNDO_COOLDOWN_MS) {
          engineRef.current?.undo();
          notify("Undo! (2H)");
          lastDualUndo.current = now;
        }
        dualZoomPrevDist.current = null;
        dualPanPrevCenter.current = null;
        return "2H UNDO";
      }

      // Both index-pose → zoom
      if (isIndexPose(s1) && isIndexPose(s2) && h1.indexTip && h2.indexTip) {
        const dist = Math.hypot(
          h1.indexTip.x - h2.indexTip.x,
          h1.indexTip.y - h2.indexTip.y
        );
        if (dualZoomPrevDist.current !== null) {
          const dd = dist - dualZoomPrevDist.current;
          if (Math.abs(dd) >= 1) {
            const step = Math.max(-0.08, Math.min(0.08, dd * 0.004));
            const anchor = {
              x: (h1.indexTip.x + h2.indexTip.x) / 2,
              y: (h1.indexTip.y + h2.indexTip.y) / 2,
            };
            engineRef.current?.zoomBy(step, anchor);
            setZoom(engineRef.current!.zoom);
          }
        }
        dualZoomPrevDist.current = dist;
        dualPanPrevCenter.current = null;
        return "2H ZOOM";
      }
      dualZoomPrevDist.current = null;

      // Both four-fingers → pan
      if (isFourFingers(s1) && isFourFingers(s2)) {
        const center = {
          x: (h1.center.x + h2.center.x) / 2,
          y: (h1.center.y + h2.center.y) / 2,
        };
        if (dualPanPrevCenter.current) {
          engineRef.current?.pan(
            center.x - dualPanPrevCenter.current.x,
            center.y - dualPanPrevCenter.current.y
          );
        }
        dualPanPrevCenter.current = center;
        return "2H PAN";
      }
      dualPanPrevCenter.current = null;
      return null;
    },
    [notify]
  );

  // ── MediaPipe result handler ─────────────────────────────
  const onResults = useCallback(
    (results: {
      multiHandLandmarks?: unknown[][];
      multiHandedness?: { label: string }[];
      image?: HTMLVideoElement;
    }) => {
      const drawCanvas = drawCanvasRef.current;
      const camCanvas = camCanvasRef.current;
      const lmCanvas = landmarkCanvasRef.current;
      if (!drawCanvas) return;

      const fw = drawCanvas.width;
      const fh = drawCanvas.height;

      // Draw camera feed
      if (camCanvas && results.image) {
        const camCtx = camCanvas.getContext("2d");
        if (camCtx) {
          camCtx.save();
          camCtx.scale(-1, 1); // mirror
          camCtx.translate(-fw, 0);
          if (showCamera) {
            camCtx.globalAlpha = 0.18;
          } else {
            camCtx.globalAlpha = 0;
          }
          camCtx.drawImage(results.image as HTMLVideoElement, 0, 0, fw, fh);
          camCtx.restore();
        }
      }

      const rawLandmarks = (results.multiHandLandmarks ?? []) as {
        x: number; y: number; z: number;
      }[][];
      const rawHandedness = (results.multiHandedness ?? []) as { label: string }[];

      const infos = buildHandInfos(rawLandmarks, rawHandedness, fw, fh);

      // Draw landmarks
      if (lmCanvas) {
        const lmCtx = lmCanvas.getContext("2d");
        if (lmCtx) {
          if (showLandmarks && infos.length > 0) {
            drawLandmarks(lmCtx, infos, fw, fh, gesture);
          } else {
            lmCtx.clearRect(0, 0, fw, fh);
          }
        }
      }

      // FPS
      const now = performance.now();
      const dt = now - lastT.current;
      lastT.current = now;
      if (dt > 0) fpsBuf.current.push(1000 / dt);
      if (fpsBuf.current.length > 30) fpsBuf.current.shift();
      const avgFps =
        fpsBuf.current.reduce((a, b) => a + b, 0) / (fpsBuf.current.length || 1);
      setFps(avgFps);

      // Two-hand mode
      const dualStatus = handleDualHand(infos);
      if (dualStatus) {
        setGesture(dualStatus);
        strokeActive.current = false;
        eraseActive.current = false;
        panPrev.current = null;
        return;
      }

      // Pick primary hand (prefer right, else rightmost)
      let primary: HandInfo | null = null;
      for (const h of infos) {
        if (h.label.toLowerCase() === "right") { primary = h; break; }
      }
      if (!primary && infos.length > 0) {
        primary = infos.reduce((a, b) => (a.center.x > b.center.x ? a : b));
      }

      if (!primary) {
        strokeActive.current = false;
        eraseActive.current = false;
        panPrev.current = null;
        gestureCtrlRef.current.update(null, null);
        setGesture(Gesture.IDLE);
        setCursor(null);
        return;
      }

      // Smooth cursor (index tip, mirrored)
      const rawTip = primary.indexTip
        ? { x: fw - primary.indexTip.x, y: primary.indexTip.y }
        : null;

      let smoothed = rawTip
        ? smoothCursor(cursorEma.current, rawTip)
        : null;
      if (rawTip) cursorEma.current = smoothed;

      const cursorY = smoothed ? smoothed.y - TOOLBAR_H : null;
      const g = gestureCtrlRef.current.update(primary.states, cursorY);
      setGesture(g);
      setCursor(smoothed ? { x: smoothed.x, y: smoothed.y } : null);

      const engine = engineRef.current;
      if (!engine || !smoothed) {
        strokeActive.current = false;
        eraseActive.current = false;
        return;
      }

      // Map cursor to canvas coords (subtract toolbar height)
      const cx = smoothed.x;
      const cy = smoothed.y - TOOLBAR_H;

      switch (g) {
        case Gesture.DRAW: {
          if (toolRef.current === "eraser") {
            engine.erase(cx, cy, eraserSizeRef.current);
            break;
          }
          if (!strokeActive.current) {
            engine.beginStroke(cx, cy, {
              color: colorRef.current,
              brushSize: brushSizeRef.current,
              opacity: 1.0,
            });
            strokeActive.current = true;
          } else {
            engine.continueStroke(cx, cy);
          }
          eraseActive.current = false;
          panPrev.current = null;
          break;
        }

        case Gesture.ERASE: {
          if (!eraseActive.current) {
            if (strokeActive.current) engine.endStroke();
            strokeActive.current = false;
            eraseActive.current = true;
          }
          engine.erase(cx, cy, eraserSizeRef.current);
          panPrev.current = null;
          break;
        }

        case Gesture.CLEAR: {
          const nowMs = Date.now();
          if (nowMs - lastClear.current > CLEAR_COOLDOWN_MS) {
            engine.clear();
            notify("Canvas cleared!");
            lastClear.current = nowMs;
          }
          if (strokeActive.current) engine.endStroke();
          strokeActive.current = false;
          eraseActive.current = false;
          panPrev.current = null;
          break;
        }

        case Gesture.PAN: {
          if (strokeActive.current) engine.endStroke();
          strokeActive.current = false;
          eraseActive.current = false;
          if (panPrev.current && smoothed) {
            engine.pan(cx - panPrev.current.x, cy - panPrev.current.y);
          }
          panPrev.current = { x: cx, y: cy };
          break;
        }

        case Gesture.UI_HOVER:
        case Gesture.IDLE:
        default: {
          if (strokeActive.current) engine.endStroke();
          strokeActive.current = false;
          eraseActive.current = false;
          panPrev.current = null;
        }
      }
    },
    [gesture, handleDualHand, notify, showCamera, showLandmarks]
  );

  // ── Camera + MediaPipe init ──────────────────────────────
  const startCamera = useCallback(async () => {
    // Dynamic import so it's client-only
    const mp = await import("@mediapipe/hands");
    const { Camera } = await import("@mediapipe/camera_utils");

    const video = videoRef.current;
    if (!video) return;

    // Size canvases to match screen
    const setCanvasSize = () => {
      const area = document.querySelector(".canvas-area") as HTMLElement;
      if (!area) return;
      const w = area.clientWidth;
      const h = area.clientHeight;
      for (const ref of [drawCanvasRef, camCanvasRef, landmarkCanvasRef]) {
        if (ref.current) {
          ref.current.width = w;
          ref.current.height = h;
        }
      }
      initEngine();
    };
    setCanvasSize();
    window.addEventListener("resize", setCanvasSize);

    // MediaPipe Hands
    const hands = new mp.Hands({
      locateFile: (file: string) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });
    hands.setOptions({
      maxNumHands: 2,
      modelComplexity: 1,
      minDetectionConfidence: 0.72,
      minTrackingConfidence: 0.62,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    hands.onResults((results: any) => onResults(results));
    handsRef.current = hands;

    // Camera
    const camera = new Camera(video, {
      onFrame: async () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (handsRef.current as any).send({ image: video });
      },
      width: 1280,
      height: 720,
    });
    await camera.start();
    streamRef.current = video.srcObject as MediaStream;
    setCameraReady(true);

    return () => {
      window.removeEventListener("resize", setCanvasSize);
    };
  }, [initEngine, onResults]);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    setCameraReady(false);
  }, []);

  return [
    { gesture, fps, zoom, cursor, toast, cameraReady },
    {
      videoRef,
      drawCanvasRef,
      camCanvasRef,
      landmarkCanvasRef,
      startCamera,
      stopCamera,
      clear,
      undo,
      save,
      zoomIn,
      zoomOut,
      resetView,
      setTool,
      setColor,
      setBrushSize,
      setEraserSize,
      toolRef,
      colorRef,
      brushSizeRef,
      eraserSizeRef,
    },
  ];
}
