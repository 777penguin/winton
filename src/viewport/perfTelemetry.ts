export interface PerfSnapshot {
  fps: number;
  fps1PctLow: number;
  frameMs: number;
  frameMsAvg: number;
  frameMsMax: number;
  renderMs: number;
  renderMsAvg: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  gpuMemoryMb: number;
  jsHeapMb: number | null;
  fpsHistory: number[];
  frameMsHistory: number[];
  renderMsHistory: number[];
}

const HISTORY_LEN = 90;

class PerfTelemetryBus {
  private fpsRing = new Float64Array(HISTORY_LEN);
  private frameMsRing = new Float64Array(HISTORY_LEN);
  private renderMsRing = new Float64Array(HISTORY_LEN);
  private sortScratch = new Float64Array(HISTORY_LEN);
  private ringHead = 0;
  private ringCount = 0;
  private lastNotify = 0;
  private listeners = new Set<(snap: PerfSnapshot) => void>();

  private lastMeta = {
    frameMs: 0,
    renderMs: 0,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    gpuMemoryBytes: 0,
  };

  private snapshot: PerfSnapshot = {
    fps: 0,
    fps1PctLow: 0,
    frameMs: 0,
    frameMsAvg: 0,
    frameMsMax: 0,
    renderMs: 0,
    renderMsAvg: 0,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    gpuMemoryMb: 0,
    jsHeapMb: null,
    fpsHistory: [],
    frameMsHistory: [],
    renderMsHistory: [],
  };

  private rebuildSnapshot() {
    const count = this.ringCount;
    if (count === 0) return;

    const start = this.ringCount < HISTORY_LEN ? 0 : this.ringHead;
    const fpsHistory = new Array<number>(count);
    const frameMsHistory = new Array<number>(count);
    const renderMsHistory = new Array<number>(count);

    let frameSum = 0;
    let frameMax = 0;
    let renderSum = 0;

    for (let i = 0; i < count; i++) {
      const idx = (start + i) % HISTORY_LEN;
      const fpsVal = this.fpsRing[idx];
      const frameVal = this.frameMsRing[idx];
      const renderVal = this.renderMsRing[idx];

      fpsHistory[i] = fpsVal;
      frameMsHistory[i] = frameVal;
      renderMsHistory[i] = renderVal;
      this.sortScratch[i] = fpsVal;

      frameSum += frameVal;
      if (frameVal > frameMax) frameMax = frameVal;
      renderSum += renderVal;
    }

    const sortedSlice = this.sortScratch.subarray(0, count);
    sortedSlice.sort();
    const lowIdx = Math.max(0, Math.floor(count * 0.02));
    const fps1PctLow = sortedSlice[lowIdx] ?? fpsHistory[count - 1] ?? 0;

    const frameMsAvg = frameSum / count;
    const renderMsAvg = renderSum / count;

    const perfWithMem = performance as Performance & {
      memory?: { usedJSHeapSize: number };
    };
    const jsHeapMb = perfWithMem.memory
      ? perfWithMem.memory.usedJSHeapSize / (1024 * 1024)
      : null;

    this.snapshot = {
      fps: 1000 / Math.max(0.1, frameMsAvg),
      fps1PctLow,
      frameMs: this.lastMeta.frameMs,
      frameMsAvg,
      frameMsMax: frameMax,
      renderMs: this.lastMeta.renderMs,
      renderMsAvg,
      drawCalls: this.lastMeta.drawCalls,
      triangles: this.lastMeta.triangles,
      geometries: this.lastMeta.geometries,
      textures: this.lastMeta.textures,
      gpuMemoryMb: this.lastMeta.gpuMemoryBytes / (1024 * 1024),
      jsHeapMb,
      fpsHistory,
      frameMsHistory,
      renderMsHistory,
    };
  }

  pushSample(sample: {
    frameMs: number;
    renderMs: number;
    drawCalls: number;
    triangles: number;
    geometries: number;
    textures: number;
    gpuMemoryBytes: number;
  }) {
    const safeFrameMs = Math.max(0.1, Math.min(250, sample.frameMs));
    const fps = Math.min(1000, 1000 / safeFrameMs);

    this.fpsRing[this.ringHead] = fps;
    this.frameMsRing[this.ringHead] = safeFrameMs;
    this.renderMsRing[this.ringHead] = Math.max(0, sample.renderMs);
    this.ringHead = (this.ringHead + 1) % HISTORY_LEN;
    if (this.ringCount < HISTORY_LEN) this.ringCount++;

    this.lastMeta.frameMs = safeFrameMs;
    this.lastMeta.renderMs = sample.renderMs;
    this.lastMeta.drawCalls = sample.drawCalls;
    this.lastMeta.triangles = sample.triangles;
    this.lastMeta.geometries = sample.geometries;
    this.lastMeta.textures = sample.textures;
    this.lastMeta.gpuMemoryBytes = sample.gpuMemoryBytes;

    if (this.listeners.size === 0) return;

    const now = performance.now();
    if (now - this.lastNotify < 200) return;
    this.lastNotify = now;

    this.rebuildSnapshot();
    for (const cb of this.listeners) {
      cb(this.snapshot);
    }
  }

  getSnapshot(): PerfSnapshot {
    return this.snapshot;
  }

  subscribe(cb: (snap: PerfSnapshot) => void): () => void {
    this.listeners.add(cb);
    if (this.ringCount > 0) {
      this.rebuildSnapshot();
    }
    cb(this.snapshot);
    return () => {
      this.listeners.delete(cb);
    };
  }
}

export const perfTelemetry = new PerfTelemetryBus();
