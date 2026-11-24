/**
 * useAirWriting.ts
 * ----------------
 * Main hook — wires MediaPipe → GestureController → DrawingCanvas.
 *
 * Key coordinate rules (all fixed vs v1):
 *  • Landmark x coords are MIRRORED inside handTracker.ts — no extra flip here
 *  • cursorY passed to gesture controller is in canvas-area space (0 = top of canvas area)
 *  • Drawing happens at (cx, cy) = (smoothed.x, smoothed.y) — NO toolbar offset
 *  • Camera feed is drawn mirrored and shown as background at ~70% opacity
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
const CURSOR_ALPHA_SLOW   = 0.2;
const CURSOR_ALPHA_FAST   = 0.72;
const CURSOR_FAST_PX      = 35;
const CLEAR_COOLDOWN_MS   = 2500;
const DUAL_UNDO_COOLDOWN_MS = 1000;

function smoothCursor(
  ema: { x: number; y: number } | null,
  raw: { x: number; y: number }
): { x: number; y: number } {
  if (!ema) return raw;
  const dist = Math.hypot(raw.x - ema.x, raw.y - ema.y);
  const gain = Math.min(1, dist / CURSOR_FAST_PX);
  const alpha = CURSOR_ALPHA_SLOW + gain * (CURSOR_ALPHA_FAST - CURSOR_ALPHA_SLOW);
  return {
    x: (1 - alpha) * ema.x + alpha * raw.x,
    y: (1 - alpha) * ema.y + alpha * raw.y,
  };
}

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

export function useAirWriting(
  showLandmarks: boolean,
  showCamera: boolean
): [AirWritingState, AirWritingControls] {

  // ── Canvas / video refs ───────────────────────────────────
  const videoRef        = useRef<HTMLVideoElement>(null);
  const drawCanvasRef   = useRef<HTMLCanvasElement>(null);
  const camCanvasRef    = useRef<HTMLCanvasElement>(null);
  const landmarkCanvasRef = useRef<HTMLCanvasElement>(null);

  // ── Engine refs ───────────────────────────────────────────
  const engineRef      = useRef<DrawingCanvas | null>(null);
  const gestureCtrlRef = useRef<GestureController>(new GestureController());
  const handsRef       = useRef<unknown>(null);
  const streamRef      = useRef<MediaStream | null>(null);

  // ── Settings refs (avoid stale closures in onResults) ─────
  const toolRef      = useRef<"pen" | "eraser">("pen");
  const colorRef     = useRef("#ffffff");
  const brushSizeRef = useRef(8);
  const eraserSizeRef = useRef(40);

  // ── Visible props as refs (so onResults always reads latest) ─
  const showLandmarksRef = useRef(showLandmarks);
  const showCameraRef    = useRef(showCamera);
  showLandmarksRef.current = showLandmarks;
  showCameraRef.current    = showCamera;

  // ── Per-frame mutable state (not reactive) ────────────────
  const cursorEma      = useRef<{ x: number; y: number } | null>(null);
  const strokeActive   = useRef(false);
  const eraseActive    = useRef(false);
  const panPrev        = useRef<{ x: number; y: number } | null>(null);
  const lastClear      = useRef(0);
  const lastDualUndo   = useRef(0);
  const dualZoomPrevDist   = useRef<number | null>(null);
  const dualPanPrevCenter  = useRef<{ x: number; y: number } | null>(null);
  const fpsBuf         = useRef<number[]>([]);
  const lastT          = useRef(performance.now());

  // ── Reactive state ────────────────────────────────────────
  const [gesture, setGesture]       = useState<string>(Gesture.IDLE);
  const [fps, setFps]               = useState(0);
  const [zoom, setZoom]             = useState(1.0);
  const [cursor, setCursor]         = useState<{ x: number; y: number } | null>(null);
  const [toast, setToast]           = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((msg: string, duration = 2000) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), duration);
  }, []);

  // ── Tool setters ──────────────────────────────────────────
  const setTool      = useCallback((t: "pen" | "eraser") => { toolRef.current = t; }, []);
  const setColor     = useCallback((c: string)  => { colorRef.current = c; }, []);
  const setBrushSize = useCallback((s: number)  => { brushSizeRef.current = s; }, []);
  const setEraserSize= useCallback((s: number)  => { eraserSizeRef.current = s; }, []);

  // ── Actions ───────────────────────────────────────────────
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
    if (changed) { setZoom(engineRef.current!.zoom); notify(`Zoom: ${engineRef.current!.zoom.toFixed(2)}×`, 1200); }
  }, [notify]);

  const zoomOut = useCallback(() => {
    const changed = engineRef.current?.zoomBy(-0.15);
    if (changed) { setZoom(engineRef.current!.zoom); notify(`Zoom: ${engineRef.current!.zoom.toFixed(2)}×`, 1200); }
  }, [notify]);

  const resetView = useCallback(() => {
    engineRef.current?.resetView();
    setZoom(1.0);
    notify("View reset");
  }, [notify]);

  // ── Keyboard shortcuts ────────────────────────────────────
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

  // ── Two-hand gesture handler ──────────────────────────────
  const handleDualHand = useCallback(
    (infos: HandInfo[]): string | null => {
      if (infos.length < 2) {
        dualZoomPrevDist.current  = null;
        dualPanPrevCenter.current = null;
        return null;
      }
      const [h1, h2] = [...infos].sort((a, b) => a.center.x - b.center.x);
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
        const dist = Math.hypot(h1.indexTip.x - h2.indexTip.x, h1.indexTip.y - h2.indexTip.y);
        if (dualZoomPrevDist.current !== null) {
          const dd = dist - dualZoomPrevDist.current;
          if (Math.abs(dd) >= 1) {
            const step = Math.max(-0.08, Math.min(0.08, dd * 0.004));
            engineRef.current?.zoomBy(step, {
              x: (h1.indexTip.x + h2.indexTip.x) / 2,
              y: (h1.indexTip.y + h2.indexTip.y) / 2,
            });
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

  // ── onResults (stable ref pattern so MediaPipe always calls latest) ─
  const onResultsImpl = useCallback(
    (results: {
      multiHandLandmarks?: unknown[][];
      multiHandedness?: { label: string }[];
      image?: HTMLVideoElement;
    }) => {
      const drawCanvas = drawCanvasRef.current;
      const camCanvas  = camCanvasRef.current;
      const lmCanvas   = landmarkCanvasRef.current;
      if (!drawCanvas) return;

      const fw = drawCanvas.width;
      const fh = drawCanvas.height;

      // ── Draw camera feed as background ──────────────────
      if (camCanvas) {
        const camCtx = camCanvas.getContext("2d");
        if (camCtx) {
          camCtx.clearRect(0, 0, fw, fh);
          if (showCameraRef.current && results.image) {
            camCtx.save();
            // Mirror: translate to right edge, scale x by -1
            camCtx.translate(fw, 0);
            camCtx.scale(-1, 1);
            camCtx.globalAlpha = 0.72;
            camCtx.drawImage(results.image as HTMLVideoElement, 0, 0, fw, fh);
            camCtx.restore();
          }
        }
      }

      const rawLandmarks  = (results.multiHandLandmarks ?? []) as { x: number; y: number; z: number }[][];
      const rawHandedness = (results.multiHandedness ?? []) as { label: string }[];

      // buildHandInfos already applies mirroring internally
      const infos = buildHandInfos(rawLandmarks, rawHandedness, fw, fh);

      // ── Draw hand skeleton ───────────────────────────────
      if (lmCanvas) {
        const lmCtx = lmCanvas.getContext("2d");
        if (lmCtx) {
          if (showLandmarksRef.current && infos.length > 0) {
            drawLandmarks(lmCtx, infos, fw, fh);
          } else {
            lmCtx.clearRect(0, 0, fw, fh);
          }
        }
      }

      // ── FPS ─────────────────────────────────────────────
      const now = performance.now();
      const dt  = now - lastT.current;
      lastT.current = now;
      if (dt > 0) fpsBuf.current.push(1000 / dt);
      if (fpsBuf.current.length > 30) fpsBuf.current.shift();
      setFps(fpsBuf.current.reduce((a, b) => a + b, 0) / (fpsBuf.current.length || 1));

      // ── Two-hand gestures ────────────────────────────────
      const dualStatus = handleDualHand(infos);
      if (dualStatus) {
        setGesture(dualStatus);
        strokeActive.current  = false;
        eraseActive.current   = false;
        panPrev.current       = null;
        return;
      }

      // ── Pick primary hand (prefer right, else rightmost) ─
      let primary: HandInfo | null = null;
      for (const h of infos) {
        if (h.label.toLowerCase() === "right") { primary = h; break; }
      }
      if (!primary && infos.length > 0) {
        primary = infos.reduce((a, b) => (a.center.x > b.center.x ? a : b));
      }

      if (!primary || !primary.indexTip) {
        strokeActive.current = false;
        eraseActive.current  = false;
        panPrev.current      = null;
        gestureCtrlRef.current.update(null, null);
        setGesture(Gesture.IDLE);
        setCursor(null);
        cursorEma.current = null;
        return;
      }

      // ── Smooth cursor ────────────────────────────────────
      // primary.indexTip is ALREADY MIRRORED (from handTracker.ts)
      // No extra flip needed here
      const rawTip = primary.indexTip; // { x: mirrored_px, y: canvas_px }
      const smoothed = smoothCursor(cursorEma.current, rawTip);
      cursorEma.current = smoothed;

      // cursorY in canvas-area space (0 = top of canvas area)
      const g = gestureCtrlRef.current.update(primary.states, smoothed.y);
      setGesture(g);
      setCursor({ x: smoothed.x, y: smoothed.y });

      const engine = engineRef.current;
      if (!engine) return;

      // cx, cy are CANVAS-AREA coordinates (no toolbar offset needed)
      const cx = smoothed.x;
      const cy = smoothed.y;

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
          panPrev.current     = null;
          break;
        }

        case Gesture.ERASE: {
          if (!eraseActive.current) {
            if (strokeActive.current) engine.endStroke();
            strokeActive.current = false;
            eraseActive.current  = true;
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
          eraseActive.current  = false;
          panPrev.current      = null;
          break;
        }

        case Gesture.PAN: {
          if (strokeActive.current) engine.endStroke();
          strokeActive.current = false;
          eraseActive.current  = false;
          if (panPrev.current) {
            engine.pan(cx - panPrev.current.x, cy - panPrev.current.y);
          }
          panPrev.current = { x: cx, y: cy };
          break;
        }

        default: {
          if (strokeActive.current) engine.endStroke();
          strokeActive.current = false;
          eraseActive.current  = false;
          panPrev.current      = null;
        }
      }
    },
    [handleDualHand, notify]
  );

  // Stable ref so MediaPipe always calls the latest version
  const onResultsRef = useRef(onResultsImpl);
  onResultsRef.current = onResultsImpl;

  // ── Camera + MediaPipe init ───────────────────────────────
  const initEngine = useCallback(() => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    if (!engineRef.current) {
      engineRef.current = new DrawingCanvas(canvas);
    } else {
      engineRef.current.resize(canvas.width, canvas.height);
    }
  }, []);

  const startCamera = useCallback(async () => {
    // Dynamic imports — client-only
    const mp     = await import("@mediapipe/hands");
    const { Camera } = await import("@mediapipe/camera_utils");

    const video = videoRef.current;
    if (!video) return;

    // Size all canvases to fill the canvas-area div
    const setCanvasSize = () => {
      const area = document.querySelector(".canvas-area") as HTMLElement;
      if (!area) return;
      const w = area.clientWidth;
      const h = area.clientHeight;
      for (const ref of [drawCanvasRef, camCanvasRef, landmarkCanvasRef]) {
        if (ref.current) {
          ref.current.width  = w;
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
    // Use stable ref so we always call latest onResultsImpl
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    hands.onResults((res: any) => onResultsRef.current(res));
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
  }, [initEngine]);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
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
