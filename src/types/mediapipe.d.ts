// Type declarations for @mediapipe packages (they ship JS-only)
declare module "@mediapipe/hands" {
  export interface LandmarkList {
    x: number;
    y: number;
    z: number;
  }

  export interface HandednessData {
    label: string;
    score: number;
  }

  export interface Results {
    image: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;
    multiHandLandmarks: LandmarkList[][];
    multiHandedness: { label: string; score: number }[];
  }

  export interface HandsConfig {
    locateFile?: (file: string) => string;
  }

  export interface HandsOptions {
    maxNumHands?: number;
    modelComplexity?: 0 | 1;
    minDetectionConfidence?: number;
    minTrackingConfidence?: number;
  }

  export class Hands {
    constructor(config?: HandsConfig);
    setOptions(options: HandsOptions): void;
    onResults(callback: (results: Results) => void): void;
    send(inputs: { image: HTMLVideoElement | HTMLCanvasElement }): Promise<void>;
    close(): void;
  }
}

declare module "@mediapipe/camera_utils" {
  export interface CameraOptions {
    onFrame: () => Promise<void>;
    width?: number;
    height?: number;
    facingMode?: string;
  }

  export class Camera {
    constructor(videoElement: HTMLVideoElement, options: CameraOptions);
    start(): Promise<void>;
    stop(): void;
  }
}

declare module "@mediapipe/drawing_utils" {
  export interface DrawingSpec {
    color?: string;
    lineWidth?: number;
    radius?: number;
  }

  export function drawConnectors(
    ctx: CanvasRenderingContext2D,
    landmarks: { x: number; y: number }[],
    connections: [number, number][],
    style?: DrawingSpec
  ): void;

  export function drawLandmarks(
    ctx: CanvasRenderingContext2D,
    landmarks: { x: number; y: number }[],
    style?: DrawingSpec
  ): void;
}
