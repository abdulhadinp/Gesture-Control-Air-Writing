/**
 * useAirWriting.ts
 * ----------------
 * Real-time gesture whiteboard orchestration hook with Air Dwell-Click:
 * MediaPipe Hands → GestureController → DrawingCanvas.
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

const CURSOR_ALPHA_SLOW = 0.28;
const CURSOR_ALPHA_FAST = 0.82;
const CURSOR_FAST_PX = 28;
const CLEAR_COOLDOWN_MS = 2500;
const DUAL_UNDO_COOLDOWN_MS = 1000;
const DWELL_TIME_MS = 900; // 0.9 second dwell to click
const TOOLBAR_HEIGHT = 72;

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
  dwellProgress: number;
  isHoveringUI: boolean;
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
  onCanvasPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onCanvasPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onCanvasPointerUp: () => void;
}

export function useAirWriting(
  showLandmarks: boolean,
  showCamera: boolean
): [AirWritingState, AirWritingControls] {
  // ── Canvas / video refs ───────────────────────────────────
  const videoRef = useRef<HTMLVideoElement>(null);
  const drawCanvasRef = useRef<HTMLCanvasElement>(null);
  const camCanvasRef = useRef<HTMLCanvasElement>(null);
  const landmarkCanvasRef = useRef<HTMLCanvasElement>(null);

  // ── Engine refs ───────────────────────────────────────────
  const engineRef = useRef<DrawingCanvas | null>(null);
  const gestureCtrlRef = useRef<GestureController>(new GestureController());
  const handsRef = useRef<unknown>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // ── Tool settings refs ────────────────────────────────────
  const toolRef = useRef<"pen" | "eraser">("pen");
  const colorRef = useRef("#ffffff");
  const brushSizeRef = useRef(8);
  const eraserSizeRef = useRef(40);

  // ── View toggles ──────────────────────────────────────────
  const showLandmarksRef = useRef(showLandmarks);
  const showCameraRef = useRef(showCamera);
  showLandmarksRef.current = showLandmarks;
  showCameraRef.current = showCamera;

  // ── Per-frame state ───────────────────────────────────────
  const cursorEma = useRef<{ x: number; y: number } | null>(null);
  const strokeActive = useRef(false);
  const eraseActive = useRef(false);
  const panPrev = useRef<{ x: number; y: number } | null>(null);
  const mouseDrawing = useRef(false);
  const lastClear = useRef(0);
  const lastDualUndo = useRef(0);
  const dualZoomPrevDist = useRef<number | null>(null);
  const dualPanPrevCenter = useRef<{ x: number; y: number } | null>(null);
  const fpsBuf = useRef<number[]>([]);
  const lastT = useRef(performance.now());

  // ── Air Dwell Click state ─────────────────────────────────
  const dwellTarget = useRef<HTMLButtonElement | null>(null);
  const dwellStart = useRef<number | null>(null);
  const dwellCooldownUntil = useRef<number>(0);

  // ── Reactive state ────────────────────────────────────────
  const [gesture, setGesture] = useState<string>(Gesture.IDLE);
  const [fps, setFps] = useState(0);
  const [zoom, setZoom] = useState(1.0);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [dwellProgress, setDwellProgress] = useState<number>(0);
  const [isHoveringUI, setIsHoveringUI] = useState<boolean>(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((msg: string, duration = 2000) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), duration);
  }, []);

  // ── Synchronize canvas resolution ─────────────────────────
  const syncCanvasSize = useCallback(() => {
    const area = document.querySelector(".canvas-area") as HTMLElement;
    const w = area?.clientWidth || window.innerWidth;
    const h = area?.clientHeight || window.innerHeight - TOOLBAR_HEIGHT;
    if (w <= 0 || h <= 0) return;

    if (drawCanvasRef.current && (drawCanvasRef.current.width !== w || drawCanvasRef.current.height !== h)) {
      drawCanvasRef.current.width = w;
      drawCanvasRef.current.height = h;
    }
    if (camCanvasRef.current && (camCanvasRef.current.width !== w || camCanvasRef.current.height !== h)) {
      camCanvasRef.current.width = w;
      camCanvasRef.current.height = h;
    }
    if (landmarkCanvasRef.current && (landmarkCanvasRef.current.width !== w || landmarkCanvasRef.current.height !== h)) {
      landmarkCanvasRef.current.width = w;
      landmarkCanvasRef.current.height = h;
    }

    if (!engineRef.current && drawCanvasRef.current) {
      engineRef.current = new DrawingCanvas(drawCanvasRef.current);
    } else if (engineRef.current) {
      engineRef.current.resize(w, h);
    }
  }, []);

  useEffect(() => {
    syncCanvasSize();
    window.addEventListener("resize", syncCanvasSize);
    return () => window.removeEventListener("resize", syncCanvasSize);
  }, [syncCanvasSize]);

  // ── Tool setters ──────────────────────────────────────────
  const setTool = useCallback((t: "pen" | "eraser") => { toolRef.current = t; }, []);
  const setColor = useCallback((c: string) => { colorRef.current = c; }, []);
  const setBrushSize = useCallback((s: number) => { brushSizeRef.current = s; }, []);
  const setEraserSize = useCallback((s: number) => { eraserSizeRef.current = s; }, []);

  // ── User actions ──────────────────────────────────────────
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

  // ── Two-hand gestures ─────────────────────────────────────
  const handleDualHand = useCallback(
    (infos: HandInfo[]): string | null => {
      if (infos.length < 2) {
        dualZoomPrevDist.current = null;
        dualPanPrevCenter.current = null;
        return null;
      }
      const [h1, h2] = [...infos].sort((a, b) => a.center.x - b.center.x);
      const s1 = h1.states, s2 = h2.states;

      // Both open palms → Clear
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

      // Both fists → Undo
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

      // Both pointing index → Zoom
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

      // Both four-fingers → Pan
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

  // ── MediaPipe onResults callback ──────────────────────────
  const onResultsImpl = useCallback(
    (results: {
      multiHandLandmarks?: unknown[][];
      multiHandedness?: { label: string }[];
      image?: HTMLVideoElement;
    }) => {
      const drawCanvas = drawCanvasRef.current;
      const camCanvas = camCanvasRef.current;
      const lmCanvas = landmarkCanvasRef.current;
      if (!drawCanvas) return;

      const area = drawCanvas.parentElement;
      const fw = area?.clientWidth || drawCanvas.width || window.innerWidth;
      const fh = area?.clientHeight || drawCanvas.height || window.innerHeight - TOOLBAR_HEIGHT;

      // Auto-heal canvas resolution
      if (drawCanvas.width !== fw || drawCanvas.height !== fh) {
        drawCanvas.width = fw;
        drawCanvas.height = fh;
        if (camCanvas) { camCanvas.width = fw; camCanvas.height = fh; }
        if (lmCanvas) { lmCanvas.width = fw; lmCanvas.height = fh; }
        if (engineRef.current) {
          engineRef.current.resize(fw, fh);
        } else {
          engineRef.current = new DrawingCanvas(drawCanvas);
        }
      }

      if (!engineRef.current) {
        engineRef.current = new DrawingCanvas(drawCanvas);
      }

      // ── Draw live camera feed (100% full opacity, perfectly mirrored) ──
      if (camCanvas && results.image) {
        const camCtx = camCanvas.getContext("2d");
        if (camCtx) {
          camCtx.clearRect(0, 0, fw, fh);
          if (showCameraRef.current) {
            camCtx.save();
            camCtx.translate(fw, 0);
            camCtx.scale(-1, 1);
            camCtx.globalAlpha = 1.0;
            camCtx.drawImage(results.image as HTMLVideoElement, 0, 0, fw, fh);
            camCtx.restore();
          }
        }
      }

      const rawLandmarks = (results.multiHandLandmarks ?? []) as { x: number; y: number; z: number }[][];
      const rawHandedness = (results.multiHandedness ?? []) as { label: string }[];

      const infos = buildHandInfos(rawLandmarks, rawHandedness, fw, fh);

      // ── Draw hand skeleton ────────────────────────────────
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

      // ── Live FPS counter ──────────────────────────────────
      const now = performance.now();
      const dt = now - lastT.current;
      lastT.current = now;
      if (dt > 0) fpsBuf.current.push(1000 / dt);
      if (fpsBuf.current.length > 30) fpsBuf.current.shift();
      setFps(fpsBuf.current.reduce((a, b) => a + b, 0) / (fpsBuf.current.length || 1));

      // ── Check two-hand gestures first ─────────────────────
      const dualStatus = handleDualHand(infos);
      if (dualStatus) {
        setGesture(dualStatus);
        if (strokeActive.current) engineRef.current?.endStroke();
        strokeActive.current = false;
        eraseActive.current = false;
        panPrev.current = null;
        setDwellProgress(0);
        setIsHoveringUI(false);
        return;
      }

      // ── Pick primary hand (prefer right hand, or rightmost on screen) ──
      let primary: HandInfo | null = null;
      for (const h of infos) {
        if (h.label.toLowerCase() === "right") { primary = h; break; }
      }
      if (!primary && infos.length > 0) {
        primary = infos.reduce((a, b) => (a.center.x > b.center.x ? a : b));
      }

      if (mouseDrawing.current) return;

      if (!primary || !primary.indexTip) {
        if (strokeActive.current) engineRef.current?.endStroke();
        strokeActive.current = false;
        eraseActive.current = false;
        panPrev.current = null;
        gestureCtrlRef.current.update(null);
        setGesture(Gesture.IDLE);
        setCursor(null);
        cursorEma.current = null;
        setDwellProgress(0);
        setIsHoveringUI(false);
        dwellTarget.current = null;
        dwellStart.current = null;
        return;
      }

      // ── Smooth cursor position ────────────────────────────
      const rawTip = primary.indexTip;
      const smoothed = smoothCursor(cursorEma.current, rawTip);
      cursorEma.current = smoothed;

      // Screen/window coordinates (smoothed.y is inside canvas-area, add toolbar height for absolute screen Y)
      const screenX = smoothed.x;
      const screenY = smoothed.y + TOOLBAR_HEIGHT;

      // Check if cursor is hovering over any interactive button or toolbar
      const elUnderPoint = document.elementFromPoint(screenX, screenY);
      const targetBtn = elUnderPoint?.closest("button") as HTMLButtonElement | null;
      const hoveringToolbar = screenY <= TOOLBAR_HEIGHT + 10;
      const hoveringUI = Boolean(targetBtn || hoveringToolbar);
      setIsHoveringUI(hoveringUI);

      // ── Air Dwell Click Logic ──────────────────────────────
      if (targetBtn && now > dwellCooldownUntil.current) {
        if (dwellTarget.current !== targetBtn) {
          dwellTarget.current = targetBtn;
          dwellStart.current = now;
          setDwellProgress(0);
        } else if (dwellStart.current !== null) {
          const elapsed = now - dwellStart.current;
          const prog = Math.min(1, elapsed / DWELL_TIME_MS);
          setDwellProgress(prog);

          if (prog >= 1) {
            // Trigger Air Click!
            targetBtn.click();
            dwellCooldownUntil.current = now + 1200; // prevent immediate double-click
            dwellStart.current = null;
            dwellTarget.current = null;
            setDwellProgress(0);
            if (navigator.vibrate) navigator.vibrate(50);
            notify("Air Clicked!");
          }
        }
      } else {
        dwellTarget.current = null;
        dwellStart.current = null;
        setDwellProgress(0);
      }

      // ── Gesture classification ────────────────────────────
      const g = gestureCtrlRef.current.update(primary.states);
      setGesture(g);
      setCursor({ x: smoothed.x, y: smoothed.y });

      const engine = engineRef.current;
      if (!engine) return;

      const cx = smoothed.x;
      const cy = smoothed.y;

      // If hovering over buttons or toolbar, do NOT draw
      if (hoveringUI) {
        if (strokeActive.current) engine.endStroke();
        strokeActive.current = false;
        eraseActive.current = false;
        panPrev.current = null;
        return;
      }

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
          if (strokeActive.current) engine.endStroke();
          strokeActive.current = false;
          engine.erase(cx, cy, eraserSizeRef.current);
          eraseActive.current = true;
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
          if (panPrev.current) {
            engine.pan(cx - panPrev.current.x, cy - panPrev.current.y);
          }
          panPrev.current = { x: cx, y: cy };
          break;
        }

        default: {
          if (strokeActive.current) engine.endStroke();
          strokeActive.current = false;
          eraseActive.current = false;
          panPrev.current = null;
        }
      }
    },
    [handleDualHand, notify]
  );

  const onResultsRef = useRef(onResultsImpl);
  onResultsRef.current = onResultsImpl;

  // ── Pointer / mouse fallback ──────────────────────────────
  const onCanvasPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    mouseDrawing.current = true;
    if (toolRef.current === "eraser") {
      engineRef.current?.erase(x, y, eraserSizeRef.current);
    } else {
      engineRef.current?.beginStroke(x, y, {
        color: colorRef.current,
        brushSize: brushSizeRef.current,
        opacity: 1.0,
      });
    }
  }, []);

  const onCanvasPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!mouseDrawing.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (toolRef.current === "eraser") {
      engineRef.current?.erase(x, y, eraserSizeRef.current);
    } else {
      engineRef.current?.continueStroke(x, y);
    }
  }, []);

  const onCanvasPointerUp = useCallback(() => {
    if (mouseDrawing.current) {
      engineRef.current?.endStroke();
      mouseDrawing.current = false;
    }
  }, []);

  // ── Camera start / stop ───────────────────────────────────
  const startCamera = useCallback(async () => {
    syncCanvasSize();

    const mp = await import("@mediapipe/hands");
    const { Camera } = await import("@mediapipe/camera_utils");

    const video = videoRef.current;
    if (!video) return;

    const hands = new mp.Hands({
      locateFile: (file: string) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });

    // modelComplexity: 0 -> ultra-fast, zero dropped frames, ideal for mobile & laptop web
    hands.setOptions({
      maxNumHands: 2,
      modelComplexity: 0,
      minDetectionConfidence: 0.68,
      minTrackingConfidence: 0.58,
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    hands.onResults((res: any) => onResultsRef.current(res));
    handsRef.current = hands;

    const camera = new Camera(video, {
      onFrame: async () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (handsRef.current as any)?.send({ image: video });
      },
      width: 1280,
      height: 720,
    });

    await camera.start();
    streamRef.current = video.srcObject as MediaStream;
    setCameraReady(true);
  }, [syncCanvasSize]);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    setCameraReady(false);
  }, []);

  return [
    {
      gesture,
      fps,
      zoom,
      cursor,
      toast,
      cameraReady,
      dwellProgress,
      isHoveringUI,
    },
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
      onCanvasPointerDown,
      onCanvasPointerMove,
      onCanvasPointerUp,
    },
  ];
}
