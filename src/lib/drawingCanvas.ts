/**
 * drawingCanvas.ts
 * ----------------
 * Drawing engine with transparent background so the camera shows through.
 * Uses a large offscreen canvas (5000×5000) for infinite panning headroom.
 * Zoom / pan via source-rect math in render().
 */

export interface DrawOptions {
  color: string;
  brushSize: number;
  opacity: number;
}

const OFFSCREEN = 5000;   // large fixed offscreen canvas size
const MAX_UNDO = 50;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 5.0;

export class DrawingCanvas {
  private display: HTMLCanvasElement;
  private dctx: CanvasRenderingContext2D;

  // Large offscreen canvas — transparent background
  private off: HTMLCanvasElement;
  private octx: CanvasRenderingContext2D;

  width: number;
  height: number;
  zoom = 1.0;
  panX = 0;   // pan in screen-pixels (how much the view has shifted)
  panY = 0;

  private undoStack: ImageData[] = [];
  private strokeActive = false;
  private lastPoint: { x: number; y: number } | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.display = canvas;
    this.width = canvas.width;
    this.height = canvas.height;
    this.dctx = canvas.getContext("2d")!;

    this.off = document.createElement("canvas");
    this.off.width = OFFSCREEN;
    this.off.height = OFFSCREEN;
    this.octx = this.off.getContext("2d")!;
    // Leave transparent — camera canvas shows through underneath
  }

  resize(w: number, h: number) {
    this.width = w;
    this.height = h;
    this.render();
  }

  // ── Coordinate transform: screen → offscreen ─────────────
  // At zoom=1 pan=0, screen center maps to offscreen center (OFFSCREEN/2, OFFSCREEN/2)
  private s2o(sx: number, sy: number): { x: number; y: number } {
    const ocx = OFFSCREEN / 2;
    const ocy = OFFSCREEN / 2;
    return {
      x: ocx + (sx - this.width / 2 - this.panX) / this.zoom,
      y: ocy + (sy - this.height / 2 - this.panY) / this.zoom,
    };
  }

  // ── Render viewport from offscreen to display ─────────────
  render() {
    const { width: sw, height: sh, zoom, panX, panY } = this;
    const ocx = OFFSCREEN / 2;
    const ocy = OFFSCREEN / 2;

    const srcW = sw / zoom;
    const srcH = sh / zoom;
    const srcX = ocx - (sw / 2 + panX) / zoom;
    const srcY = ocy - (sh / 2 + panY) / zoom;

    this.dctx.clearRect(0, 0, sw, sh);
    this.dctx.drawImage(this.off, srcX, srcY, srcW, srcH, 0, 0, sw, sh);
  }

  // ── Undo ─────────────────────────────────────────────────
  private saveSnapshot() {
    const snap = this.octx.getImageData(0, 0, OFFSCREEN, OFFSCREEN);
    this.undoStack.push(snap);
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
  }

  undo() {
    const snap = this.undoStack.pop();
    if (snap) {
      this.octx.putImageData(snap, 0, 0);
      this.render();
    }
  }

  // ── Clear (transparent, not filled) ──────────────────────
  clear() {
    this.saveSnapshot();
    this.octx.clearRect(0, 0, OFFSCREEN, OFFSCREEN);
    this.render();
  }

  // ── Pan / Zoom ────────────────────────────────────────────
  pan(dx: number, dy: number) {
    this.panX += dx;
    this.panY += dy;
    this.render();
  }

  zoomBy(delta: number, anchor?: { x: number; y: number }): boolean {
    const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.zoom + delta));
    if (newZoom === this.zoom) return false;

    if (anchor) {
      // Keep anchor point fixed on screen
      this.panX = anchor.x - (anchor.x - this.panX) * (newZoom / this.zoom);
      this.panY = anchor.y - (anchor.y - this.panY) * (newZoom / this.zoom);
    }
    this.zoom = newZoom;
    this.render();
    return true;
  }

  resetView() {
    this.zoom = 1.0;
    this.panX = 0;
    this.panY = 0;
    this.render();
  }

  // ── Pen strokes ───────────────────────────────────────────
  beginStroke(sx: number, sy: number, opts: DrawOptions) {
    this.saveSnapshot();
    this.strokeActive = true;
    const p = this.s2o(sx, sy);
    this.lastPoint = p;

    this.octx.globalCompositeOperation = "source-over";
    this.octx.strokeStyle = opts.color;
    this.octx.lineWidth = opts.brushSize / this.zoom;
    this.octx.lineCap = "round";
    this.octx.lineJoin = "round";
    this.octx.globalAlpha = opts.opacity;

    this.octx.beginPath();
    this.octx.moveTo(p.x, p.y);
  }

  continueStroke(sx: number, sy: number) {
    if (!this.strokeActive || !this.lastPoint) return;
    const p = this.s2o(sx, sy);

    // Quadratic bezier for smooth curves
    const mx = (this.lastPoint.x + p.x) / 2;
    const my = (this.lastPoint.y + p.y) / 2;
    this.octx.quadraticCurveTo(this.lastPoint.x, this.lastPoint.y, mx, my);
    this.octx.stroke();
    this.octx.beginPath();
    this.octx.moveTo(mx, my);

    this.lastPoint = p;
    this.render();
  }

  endStroke() {
    this.strokeActive = false;
    this.lastPoint = null;
    this.octx.globalAlpha = 1.0;
  }

  // ── Eraser ────────────────────────────────────────────────
  erase(sx: number, sy: number, size: number) {
    const p = this.s2o(sx, sy);
    const r = size / 2 / this.zoom;
    this.octx.globalCompositeOperation = "destination-out";
    this.octx.beginPath();
    this.octx.arc(p.x, p.y, r, 0, Math.PI * 2);
    this.octx.fillStyle = "rgba(0,0,0,1)";
    this.octx.fill();
    this.octx.globalCompositeOperation = "source-over";
    this.render();
  }

  // ── Export ────────────────────────────────────────────────
  exportPNG(): string {
    // Flatten offscreen onto a white background for export
    const tmp = document.createElement("canvas");
    tmp.width = this.width;
    tmp.height = this.height;
    const tctx = tmp.getContext("2d")!;
    tctx.fillStyle = "#0d0d14";
    tctx.fillRect(0, 0, this.width, this.height);

    const { zoom, panX, panY } = this;
    const ocx = OFFSCREEN / 2;
    const ocy = OFFSCREEN / 2;
    const srcW = this.width / zoom;
    const srcH = this.height / zoom;
    const srcX = ocx - (this.width / 2 + panX) / zoom;
    const srcY = ocy - (this.height / 2 + panY) / zoom;
    tctx.drawImage(this.off, srcX, srcY, srcW, srcH, 0, 0, this.width, this.height);

    return tmp.toDataURL("image/png");
  }
}
