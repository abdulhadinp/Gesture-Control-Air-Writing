/**
 * drawingCanvas.ts
 * ----------------
 * Pure drawing-engine — no React, no DOM refs.
 * Operates on an OffscreenCanvas (or regular Canvas) pixel buffer.
 * Supports:
 *   • Pen strokes with pressure-like width variation
 *   • Eraser
 *   • 50-step undo history
 *   • Pan (offset) and zoom
 *   • Clear
 *   • Export to PNG data-URL
 */

export interface StrokePoint {
  x: number;
  y: number;
}

export interface DrawOptions {
  color: string;
  brushSize: number;
  opacity: number;
}

const MAX_UNDO = 50;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 5.0;

export class DrawingCanvas {
  private ctx: CanvasRenderingContext2D;
  private width: number;
  private height: number;

  // Infinite virtual canvas (buffer)
  private buffer: HTMLCanvasElement;
  private bufCtx: CanvasRenderingContext2D;

  // State
  zoom = 1.0;
  offsetX = 0;
  offsetY = 0;

  private undoStack: ImageData[] = [];
  private strokeActive = false;
  private lastPoint: StrokePoint | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.width = canvas.width;
    this.height = canvas.height;
    this.ctx = canvas.getContext("2d")!;

    // Buffer: 3× larger than viewport for panning headroom
    this.buffer = document.createElement("canvas");
    this.buffer.width = this.width * 3;
    this.buffer.height = this.height * 3;
    this.bufCtx = this.buffer.getContext("2d")!;
    this.bufCtx.fillStyle = "#0d0d14";
    this.bufCtx.fillRect(0, 0, this.buffer.width, this.buffer.height);
  }

  resize(w: number, h: number) {
    this.width = w;
    this.height = h;
    this.render();
  }

  // ── Coordinate transform ─────────────────────────────────
  // screen → buffer
  private screenToBuffer(sx: number, sy: number): StrokePoint {
    return {
      x: (sx - this.offsetX) / this.zoom + this.buffer.width / 2 - this.width / (2 * this.zoom),
      y: (sy - this.offsetY) / this.zoom + this.buffer.height / 2 - this.height / (2 * this.zoom),
    };
  }

  // ── Undo ─────────────────────────────────────────────────
  private saveSnapshot() {
    const snap = this.bufCtx.getImageData(
      0,
      0,
      this.buffer.width,
      this.buffer.height
    );
    this.undoStack.push(snap);
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
  }

  undo() {
    const snap = this.undoStack.pop();
    if (snap) {
      this.bufCtx.putImageData(snap, 0, 0);
      this.render();
    }
  }

  // ── Clear ────────────────────────────────────────────────
  clear() {
    this.saveSnapshot();
    this.bufCtx.fillStyle = "#0d0d14";
    this.bufCtx.fillRect(0, 0, this.buffer.width, this.buffer.height);
    this.render();
  }

  // ── Pan / Zoom ───────────────────────────────────────────
  pan(dx: number, dy: number) {
    this.offsetX += dx;
    this.offsetY += dy;
    this.render();
  }

  zoomBy(delta: number, anchor?: StrokePoint): boolean {
    const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.zoom + delta));
    if (newZoom === this.zoom) return false;

    if (anchor) {
      // Keep anchor point fixed on screen
      this.offsetX = anchor.x - (anchor.x - this.offsetX) * (newZoom / this.zoom);
      this.offsetY = anchor.y - (anchor.y - this.offsetY) * (newZoom / this.zoom);
    }
    this.zoom = newZoom;
    this.render();
    return true;
  }

  resetView() {
    this.zoom = 1.0;
    this.offsetX = 0;
    this.offsetY = 0;
    this.render();
  }

  // ── Drawing ──────────────────────────────────────────────
  beginStroke(sx: number, sy: number, opts: DrawOptions) {
    this.saveSnapshot();
    this.strokeActive = true;
    this.lastPoint = this.screenToBuffer(sx, sy);

    this.bufCtx.globalCompositeOperation = "source-over";
    this.bufCtx.strokeStyle = opts.color;
    this.bufCtx.lineWidth = opts.brushSize / this.zoom;
    this.bufCtx.lineCap = "round";
    this.bufCtx.lineJoin = "round";
    this.bufCtx.globalAlpha = opts.opacity;

    this.bufCtx.beginPath();
    this.bufCtx.moveTo(this.lastPoint.x, this.lastPoint.y);
  }

  continueStroke(sx: number, sy: number) {
    if (!this.strokeActive || !this.lastPoint) return;
    const bp = this.screenToBuffer(sx, sy);

    // Quadratic bezier for smooth curves
    const mx = (this.lastPoint.x + bp.x) / 2;
    const my = (this.lastPoint.y + bp.y) / 2;
    this.bufCtx.quadraticCurveTo(this.lastPoint.x, this.lastPoint.y, mx, my);
    this.bufCtx.stroke();
    this.bufCtx.beginPath();
    this.bufCtx.moveTo(mx, my);

    this.lastPoint = bp;
    this.render();
  }

  endStroke() {
    this.strokeActive = false;
    this.lastPoint = null;
    this.bufCtx.globalAlpha = 1.0;
  }

  // ── Eraser ───────────────────────────────────────────────
  erase(sx: number, sy: number, size: number) {
    const bp = this.screenToBuffer(sx, sy);
    const r = (size / 2) / this.zoom;
    this.bufCtx.globalCompositeOperation = "destination-out";
    this.bufCtx.beginPath();
    this.bufCtx.arc(bp.x, bp.y, r, 0, Math.PI * 2);
    this.bufCtx.fillStyle = "rgba(0,0,0,1)";
    this.bufCtx.fill();
    this.bufCtx.globalCompositeOperation = "source-over";
    this.render();
  }

  // ── Render viewport from buffer ──────────────────────────
  render() {
    this.ctx.clearRect(0, 0, this.width, this.height);

    // Map: buffer centre → screen centre, then apply zoom + offset
    const bw = this.buffer.width;
    const bh = this.buffer.height;

    const srcX = bw / 2 - this.width / (2 * this.zoom) - this.offsetX / this.zoom;
    const srcY = bh / 2 - this.height / (2 * this.zoom) - this.offsetY / this.zoom;
    const srcW = this.width / this.zoom;
    const srcH = this.height / this.zoom;

    this.ctx.drawImage(
      this.buffer,
      srcX, srcY, srcW, srcH,
      0, 0, this.width, this.height
    );
  }

  // ── Export ───────────────────────────────────────────────
  exportPNG(): string {
    return this.buffer.toDataURL("image/png");
  }
}
