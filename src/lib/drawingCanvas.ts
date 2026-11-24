/**
 * drawingCanvas.ts
 * ----------------
 * Canvas drawing engine with pan, zoom, undo, erase, clear, and export.
 * Rendered on transparent canvas so live camera feed shows through underneath.
 */

export interface DrawOptions {
  color: string;
  brushSize: number;
  opacity: number;
}

const MAX_UNDO = 40;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4.0;

export class DrawingCanvas {
  display: HTMLCanvasElement;
  private dctx: CanvasRenderingContext2D;

  private off: HTMLCanvasElement;
  private octx: CanvasRenderingContext2D;

  width: number;
  height: number;
  zoom = 1.0;
  panX = 0;
  panY = 0;

  private undoStack: ImageData[] = [];
  private strokeActive = false;
  private lastPoint: { x: number; y: number } | null = null;
  private currentOpts: DrawOptions = { color: "#ffffff", brushSize: 8, opacity: 1.0 };

  constructor(canvas: HTMLCanvasElement) {
    this.display = canvas;
    this.width = canvas.width || 1280;
    this.height = canvas.height || 720;
    this.dctx = canvas.getContext("2d")!;

    this.off = document.createElement("canvas");
    this.off.width = this.width;
    this.off.height = this.height;
    this.octx = this.off.getContext("2d")!;
  }

  resize(w: number, h: number) {
    if (w <= 0 || h <= 0) return;
    if (this.width === w && this.height === h) return;

    // Preserve existing drawing content when resizing
    const temp = document.createElement("canvas");
    temp.width = this.off.width;
    temp.height = this.off.height;
    const tctx = temp.getContext("2d");
    if (tctx) tctx.drawImage(this.off, 0, 0);

    this.width = w;
    this.height = h;
    this.display.width = w;
    this.display.height = h;
    this.off.width = w;
    this.off.height = h;

    if (tctx) {
      this.octx.drawImage(temp, 0, 0);
    }
    this.render();
  }

  private toCanvas(sx: number, sy: number): { x: number; y: number } {
    return {
      x: (sx - this.panX) / this.zoom,
      y: (sy - this.panY) / this.zoom,
    };
  }

  // ── Pen strokes ───────────────────────────────────────────
  beginStroke(sx: number, sy: number, opts: DrawOptions) {
    this.saveSnapshot();
    this.strokeActive = true;
    this.currentOpts = opts;
    const pt = this.toCanvas(sx, sy);
    this.lastPoint = pt;

    // Draw immediate initial circle dot so even a tap or pause shows
    const radius = Math.max(1, (opts.brushSize / 2) / this.zoom);
    this.octx.save();
    this.octx.globalCompositeOperation = "source-over";
    this.octx.fillStyle = opts.color;
    this.octx.globalAlpha = opts.opacity;
    this.octx.beginPath();
    this.octx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
    this.octx.fill();
    this.octx.restore();

    this.render();
  }

  continueStroke(sx: number, sy: number) {
    if (!this.strokeActive || !this.lastPoint) return;
    const pt = this.toCanvas(sx, sy);

    const dist = Math.hypot(pt.x - this.lastPoint.x, pt.y - this.lastPoint.y);
    if (dist < 0.5) return;

    this.octx.save();
    this.octx.globalCompositeOperation = "source-over";
    this.octx.strokeStyle = this.currentOpts.color;
    this.octx.lineWidth = this.currentOpts.brushSize / this.zoom;
    this.octx.lineCap = "round";
    this.octx.lineJoin = "round";
    this.octx.globalAlpha = this.currentOpts.opacity;

    this.octx.beginPath();
    this.octx.moveTo(this.lastPoint.x, this.lastPoint.y);
    this.octx.lineTo(pt.x, pt.y);
    this.octx.stroke();
    this.octx.restore();

    this.lastPoint = pt;
    this.render();
  }

  endStroke() {
    this.strokeActive = false;
    this.lastPoint = null;
  }

  // ── Eraser ────────────────────────────────────────────────
  erase(sx: number, sy: number, size: number) {
    const pt = this.toCanvas(sx, sy);
    const radius = Math.max(2, (size / 2) / this.zoom);

    this.octx.save();
    this.octx.globalCompositeOperation = "destination-out";

    if (this.lastPoint) {
      this.octx.lineWidth = radius * 2;
      this.octx.lineCap = "round";
      this.octx.lineJoin = "round";
      this.octx.beginPath();
      this.octx.moveTo(this.lastPoint.x, this.lastPoint.y);
      this.octx.lineTo(pt.x, pt.y);
      this.octx.stroke();
    } else {
      this.octx.beginPath();
      this.octx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
      this.octx.fill();
    }
    this.octx.restore();

    this.lastPoint = pt;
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
    if (Math.abs(newZoom - this.zoom) < 1e-4) return false;

    if (anchor) {
      this.panX = anchor.x - ((anchor.x - this.panX) / this.zoom) * newZoom;
      this.panY = anchor.y - ((anchor.y - this.panY) / this.zoom) * newZoom;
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

  // ── Undo / Clear ──────────────────────────────────────────
  private saveSnapshot() {
    try {
      const snap = this.octx.getImageData(0, 0, this.off.width, this.off.height);
      this.undoStack.push(snap);
      if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    } catch {
      // ignore
    }
  }

  undo() {
    const snap = this.undoStack.pop();
    if (snap) {
      this.octx.putImageData(snap, 0, 0);
      this.render();
    }
  }

  clear() {
    this.saveSnapshot();
    this.octx.clearRect(0, 0, this.off.width, this.off.height);
    this.render();
  }

  // ── Render ────────────────────────────────────────────────
  render() {
    this.dctx.clearRect(0, 0, this.width, this.height);
    this.dctx.save();
    this.dctx.translate(this.panX, this.panY);
    this.dctx.scale(this.zoom, this.zoom);
    this.dctx.drawImage(this.off, 0, 0);
    this.dctx.restore();
  }

  // ── Export ────────────────────────────────────────────────
  exportPNG(): string {
    const tmp = document.createElement("canvas");
    tmp.width = this.width;
    tmp.height = this.height;
    const tctx = tmp.getContext("2d")!;
    tctx.fillStyle = "#0d0d14";
    tctx.fillRect(0, 0, this.width, this.height);
    tctx.save();
    tctx.translate(this.panX, this.panY);
    tctx.scale(this.zoom, this.zoom);
    tctx.drawImage(this.off, 0, 0);
    tctx.restore();
    return tmp.toDataURL("image/png");
  }
}
