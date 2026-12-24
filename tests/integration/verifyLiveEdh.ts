import * as cp from 'node:child_process';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as net from 'node:net';
import * as path from 'node:path';
import { downloadAndUnzipVSCode, runTests } from '@vscode/test-electron';
import { CdpClient, waitForCdpEndpoint, type AttachedTargetInfo, type CapturedConsoleEntry, type CapturedExceptionEntry } from './cdpClient';

const SCRATCH_ROOT =
  'C:\\Users\\Dishant\\.gemini\\antigravity\\scratch\\teamwork_tmp\\8a7419bc-058d-4c96-8e39-852627d9f309';

const PRELOAD_SPY_SCRIPT = `
(() => {
  if (window.__edhtestInstalled) return;
  window.__edhtestInstalled = true;

  const state = {
    errors: [],
    activeRafHandles: new Set(),
    maxActiveRafHandles: 0,
    totalRafScheduled: 0,
    totalRafExecuted: 0,
    frameTimestamps: [],
    inRafCallback: false,
    getContext2dCount: 0,
    distinctCanvasCount: 0,
    renderedFrameCount: 0,
    currentFrameWords: [],
    currentFrameLimeYs: new Set(),
    currentFrameBonusYs: new Set(),
    lastFrameWords: [],
    tierBadges: [],
    celebrationBanners: [],
    floatingTexts: [],
    projectileSamples: [],
    projectileHalos: [],
    haloColors: {},
    trailColors: {},
    particleDrawCount: 0,
    particleSamples: [],
    shockwaveSamples: [],
    shockwaveColors: {},
    frostTintCount: 0,
    resizeEvents: [],
    mistakeClassSeenCount: 0,
    lastArc: null,
    lastLine: null,
    lastTrailColor: null,
  };

  const seenCanvases = new WeakSet();

  window.addEventListener('error', (event) => {
    state.errors.push({
      kind: 'error',
      message: String(event.message || 'Unknown error'),
      stack: event.error && event.error.stack ? String(event.error.stack) : undefined,
      ts: performance.now(),
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    state.errors.push({
      kind: 'unhandledrejection',
      message: reason && reason.message ? String(reason.message) : String(reason),
      stack: reason && reason.stack ? String(reason.stack) : undefined,
      ts: performance.now(),
    });
  });

  const origRaf = window.requestAnimationFrame.bind(window);
  const origCaf = window.cancelAnimationFrame.bind(window);

  window.requestAnimationFrame = function(cb) {
    state.totalRafScheduled++;
    let id = 0;
    const wrapped = (ts) => {
      state.activeRafHandles.delete(id);
      state.totalRafExecuted++;
      state.frameTimestamps.push(ts);
      if (state.frameTimestamps.length > 15000) {
        state.frameTimestamps.shift();
      }
      state.inRafCallback = true;
      try {
        cb(ts);
      } finally {
        state.inRafCallback = false;
        if (state.activeRafHandles.size > state.maxActiveRafHandles) {
          state.maxActiveRafHandles = state.activeRafHandles.size;
        }
      }
    };
    id = origRaf(wrapped);
    state.activeRafHandles.add(id);
    if (!state.inRafCallback && state.activeRafHandles.size > state.maxActiveRafHandles) {
      state.maxActiveRafHandles = state.activeRafHandles.size;
    }
    return id;
  };

  window.cancelAnimationFrame = function(id) {
    state.activeRafHandles.delete(id);
    return origCaf(id);
  };

  const origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(type, ...args) {
    const ctx = origGetContext.call(this, type, ...args);
    if (type === '2d' && ctx) {
      state.getContext2dCount++;
      if (!seenCanvases.has(this)) {
        seenCanvases.add(this);
        state.distinctCanvasCount++;
      }
    }
    return ctx;
  };

  const proto = CanvasRenderingContext2D.prototype;
  const origSetTransform = proto.setTransform;
  const origFillText = proto.fillText;
  const origBeginPath = proto.beginPath;
  const origMoveTo = proto.moveTo;
  const origLineTo = proto.lineTo;
  const origArc = proto.arc;
  const origFill = proto.fill;
  const origStroke = proto.stroke;
  const origFillRect = proto.fillRect;

  proto.setTransform = function(...args) {
    if (this.canvas && this.canvas.classList && this.canvas.classList.contains('arena-canvas')) {
      if (state.currentFrameWords.length > 0 || state.renderedFrameCount > 0) {
        state.lastFrameWords = state.currentFrameWords;
      }
      state.currentFrameWords = [];
      state.currentFrameLimeYs = new Set();
      state.currentFrameBonusYs = new Set();
      state.lastArc = null;
      state.lastLine = null;
      state.lastTrailColor = null;
      state.renderedFrameCount++;
    }
    return origSetTransform.apply(this, args);
  };

  proto.fillText = function(text, x, y, ...rest) {
    if (this.canvas && this.canvas.classList && this.canvas.classList.contains('arena-canvas')) {
      const str = String(text);
      const font = String(this.font || '');
      const fill = String(this.fillStyle || '').toLowerCase();

      if (font.includes('10px') && str === '+SHIELD') {
        state.currentFrameBonusYs.add(Math.round(y + 25));
      } else if (font.includes('18px')) {
        if (fill === '#84cc16') {
          state.currentFrameLimeYs.add(Math.round(y * 10));
        } else if (fill === '#f8fafc' || fill === '#fb7185') {
          const excluded =
            str.length === 0 ||
            str === '+SHIELD' ||
            str === 'FAST' ||
            /^TIER \\d+$/.test(str) ||
            /^CANNON TIER/.test(str) ||
            /^COMBO/.test(str) ||
            /^\\+/.test(str) ||
            /!$/.test(str);
          if (!excluded) {
            const isLockedSplit = state.currentFrameLimeYs.has(Math.round(y * 10));
            state.currentFrameWords.push({
              word: str,
              x,
              y,
              fill,
              isLockedSplit,
              hasBonusTag: state.currentFrameBonusYs.has(Math.round(y)),
            });
          }
        }
      } else if (font.includes('11px') && /^TIER [234]$/.test(str)) {
        const last = state.tierBadges[state.tierBadges.length - 1];
        if (!last || last.text !== str) {
          state.tierBadges.push({ text: str, color: fill, ts: performance.now() });
        }
      } else if (font.includes('14px')) {
        const lastFt = state.floatingTexts[state.floatingTexts.length - 1];
        if (!lastFt || lastFt.text !== str || Math.abs(lastFt.x - x) > 1) {
          state.floatingTexts.push({ text: str, color: fill, x, y, ts: performance.now() });
          if (state.floatingTexts.length > 250) state.floatingTexts.shift();
        }
      } else if (font.includes('22px')) {
        const lastB = state.celebrationBanners[state.celebrationBanners.length - 1];
        if (!lastB || lastB.text !== str || performance.now() - lastB.ts > 200) {
          state.celebrationBanners.push({ text: str, color: fill, ts: performance.now() });
          if (state.celebrationBanners.length > 120) state.celebrationBanners.shift();
        }
      }
    }
    return origFillText.call(this, text, x, y, ...rest);
  };

  proto.beginPath = function() {
    if (this.canvas && this.canvas.classList && this.canvas.classList.contains('arena-canvas')) {
      state.lastArc = null;
      state.lastLine = null;
    }
    return origBeginPath.call(this);
  };

  proto.moveTo = function(x, y) {
    if (this.canvas && this.canvas.classList && this.canvas.classList.contains('arena-canvas')) {
      state.lastLine = { x1: x, y1: y, x2: x, y2: y };
    }
    return origMoveTo.call(this, x, y);
  };

  proto.lineTo = function(x, y) {
    if (this.canvas && this.canvas.classList && this.canvas.classList.contains('arena-canvas') && state.lastLine) {
      state.lastLine.x2 = x;
      state.lastLine.y2 = y;
    }
    return origLineTo.call(this, x, y);
  };

  proto.arc = function(x, y, r, s, e, ccw) {
    if (this.canvas && this.canvas.classList && this.canvas.classList.contains('arena-canvas')) {
      state.lastArc = { x, y, r, s, e };
    }
    return origArc.call(this, x, y, r, s, e, ccw);
  };

  proto.fill = function(...args) {
    if (this.canvas && this.canvas.classList && this.canvas.classList.contains('arena-canvas') && state.lastArc) {
      const fillStyle = String(this.fillStyle || '').toLowerCase();
      const alpha = this.globalAlpha;
      const arc = state.lastArc;
      if (fillStyle === '#f8fafc' && alpha === 1 && arc.r >= 3 && arc.y < 605) {
        state.projectileSamples.push({
          x: arc.x,
          y: arc.y,
          r: arc.r,
          trailColor: state.lastTrailColor,
          ts: performance.now(),
        });
        if (state.projectileSamples.length > 500) state.projectileSamples.shift();
      } else if (arc.r >= 0.9 && arc.y < 615 && ['#84cc16', '#a855f7', '#fb923c', '#fbbf24'].includes(fillStyle)) {
        state.particleDrawCount++;
        if (state.particleSamples.length < 200) {
          state.particleSamples.push({ x: arc.x, y: arc.y, r: arc.r, color: fillStyle, ts: performance.now() });
        }
      }
      state.lastArc = null;
    }
    return origFill.apply(this, args);
  };

  proto.stroke = function(...args) {
    if (this.canvas && this.canvas.classList && this.canvas.classList.contains('arena-canvas')) {
      const strokeStyle = String(this.strokeStyle || '').toLowerCase();
      const lw = this.lineWidth;
      const alpha = this.globalAlpha;
      if (state.lastLine && alpha >= 0.5 && alpha <= 0.6 && lw >= 2 && ['#22d3ee', '#a855f7', '#fb923c', '#fbbf24'].includes(strokeStyle)) {
        state.lastTrailColor = strokeStyle;
        state.trailColors[strokeStyle] = (state.trailColors[strokeStyle] || 0) + 1;
      } else if (state.lastArc && lw === 2 && ['#22d3ee', '#a855f7', '#fb923c', '#fbbf24'].includes(strokeStyle) && state.lastArc.y < 605) {
        state.haloColors[strokeStyle] = (state.haloColors[strokeStyle] || 0) + 1;
        state.projectileHalos.push({
          color: strokeStyle,
          x: state.lastArc.x,
          y: state.lastArc.y,
          r: state.lastArc.r,
          ts: performance.now(),
        });
        if (state.projectileHalos.length > 400) state.projectileHalos.shift();
      } else if (state.lastArc && lw === 3 && Math.abs(state.lastArc.e - Math.PI * 2) < 0.05 && state.lastArc.r >= 4 && ['#a855f7', '#fb923c', '#fbbf24'].includes(strokeStyle)) {
        state.shockwaveColors[strokeStyle] = (state.shockwaveColors[strokeStyle] || 0) + 1;
        state.shockwaveSamples.push({
          color: strokeStyle,
          x: state.lastArc.x,
          y: state.lastArc.y,
          r: state.lastArc.r,
          ts: performance.now(),
        });
        if (state.shockwaveSamples.length > 150) state.shockwaveSamples.shift();
      }
      state.lastArc = null;
      state.lastLine = null;
    }
    return origStroke.apply(this, args);
  };

  proto.fillRect = function(x, y, w, h) {
    if (this.canvas && this.canvas.classList && this.canvas.classList.contains('arena-canvas')) {
      const fillStyle = String(this.fillStyle || '').toLowerCase();
      if (fillStyle.includes('56, 189, 248') && w === 1000 && h === 700) {
        state.frostTintCount++;
      }
    }
    return origFillRect.call(this, x, y, w, h);
  };

  const OrigRO = window.ResizeObserver;
  if (typeof OrigRO === 'function') {
    window.ResizeObserver = class SpyResizeObserver extends OrigRO {
      constructor(callback) {
        super((entries, observer) => {
          const canvas = document.querySelector('.arena-canvas');
          state.resizeEvents.push({
            ts: performance.now(),
            canvasWidth: canvas ? canvas.width : 0,
            canvasHeight: canvas ? canvas.height : 0,
          });
          return callback(entries, observer);
        });
      }
    };
  }

  const attachMistakeObserver = () => {
    if (state._moAttached || !document.documentElement) return;
    state._moAttached = true;
    const mo = new MutationObserver(() => {
      if (document.querySelector('.feedback-mistake')) {
        state.mistakeClassSeenCount++;
      }
    });
    mo.observe(document.documentElement, {
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
      childList: true,
    });
  };
  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', attachMistakeObserver);
  } else {
    attachMistakeObserver();
  }
  window.addEventListener('load', attachMistakeObserver);

  window.__edhtest = {
    now: () => performance.now(),
    getUnlockedTargets: () => {
      return state.lastFrameWords
        .filter((w) => !w.isLockedSplit && w.y > -30 && w.y < 570)
        .sort((a, b) => b.y - a.y);
    },
    countFramesSince: (sinceTs) => {
      return state.frameTimestamps.filter((t) => t > sinceTs).length;
    },
    getFrameDeltasSince: (sinceTs) => {
      const ts = state.frameTimestamps.filter((t) => t >= sinceTs);
      const deltas = [];
      for (let i = 1; i < ts.length; i++) {
        deltas.push(ts[i] - ts[i - 1]);
      }
      return deltas;
    },
    resetCombatSamples: () => {
      state.projectileSamples = [];
      state.projectileHalos = [];
      state.haloColors = {};
      state.trailColors = {};
      state.particleDrawCount = 0;
      state.particleSamples = [];
      state.shockwaveSamples = [];
      state.shockwaveColors = {};
      state.tierBadges = [];
      state.celebrationBanners = [];
      state.floatingTexts = [];
      state.frostTintCount = 0;
    },
    getSummary: () => ({
      errors: state.errors,
      activeRafCount: state.activeRafHandles.size,
      maxActiveRafHandles: state.maxActiveRafHandles,
      totalRafScheduled: state.totalRafScheduled,
      totalRafExecuted: state.totalRafExecuted,
      getContext2dCount: state.getContext2dCount,
      distinctCanvasCount: state.distinctCanvasCount,
      renderedFrameCount: state.renderedFrameCount,
      tierBadges: state.tierBadges,
      celebrationBanners: state.celebrationBanners,
      floatingTexts: state.floatingTexts,
      projectileSamplesCount: state.projectileSamples.length,
      projectileSamplesTail: state.projectileSamples.slice(-40),
      projectileSamplesHead: state.projectileSamples.slice(0, 40),
      projectileHalosCount: state.projectileHalos.length,
      projectileHaloColors: Object.keys(state.haloColors),
      haloColors: state.haloColors,
      trailColors: state.trailColors,
      particleDrawCount: state.particleDrawCount,
      particleColors: Array.from(new Set(state.particleSamples.map((p) => p.color))),
      shockwaveSamplesCount: state.shockwaveSamples.length,
      shockwaveColors: Object.keys(state.shockwaveColors),
      shockwaveColorCounts: state.shockwaveColors,
      frostTintCount: state.frostTintCount,
      resizeEvents: state.resizeEvents,
      mistakeClassSeenCount: state.mistakeClassSeenCount,
    }),
  };
})();
`;

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close();
        reject(new Error('Failed to get free port'));
        return;
      }
      const { port } = addr;
      srv.close(() => resolve(port));
    });
  });
}

interface PendingCmd {
  id: string;
  action: 'execCommand' | 'getStorage' | 'getCommands' | 'done';
  command?: string;
  args?: unknown[];
  resolve: (data: unknown) => void;
  reject: (err: Error) => void;
}

class ControlBridge {
  private server: http.Server | null = null;
  private readyResolve: ((info: { pid: number; phase: string }) => void) | null = null;
  private readyPromise: Promise<{ pid: number; phase: string }>;
  private queue: PendingCmd[] = [];
  private inflight = new Map<string, PendingCmd>();
  private seq = 1;
  public port = 0;

  constructor() {
    this.readyPromise = new Promise((resolve) => {
      this.readyResolve = resolve;
    });
  }

  public async start(): Promise<void> {
    this.port = await getFreePort();
    this.server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', `http://127.0.0.1:${this.port}`);
      if (req.method === 'GET' && url.pathname === '/next') {
        const next = this.queue.shift();
        if (!next) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ action: 'idle' }));
          return;
        }
        this.inflight.set(next.id, next);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            id: next.id,
            action: next.action,
            command: next.command,
            args: next.args,
          })
        );
        return;
      }

      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let body: Record<string, unknown> = {};
        try {
          body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        } catch {
          res.writeHead(400);
          res.end('bad json');
          return;
        }

        if (req.method === 'POST' && url.pathname === '/ready') {
          this.readyResolve?.({
            pid: Number(body.pid ?? 0),
            phase: String(body.phase ?? '1'),
          });
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
          return;
        }

        if (req.method === 'POST' && url.pathname === '/result') {
          const id = String(body.id ?? '');
          const cmd = this.inflight.get(id);
          this.inflight.delete(id);
          if (cmd) {
            if (body.ok) {
              cmd.resolve(body.data);
            } else {
              cmd.reject(new Error(String(body.error ?? 'Extension host command failed')));
            }
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
          return;
        }

        res.writeHead(404);
        res.end('not found');
      });
    });

    await new Promise<void>((resolve) => {
      this.server!.listen(this.port, '127.0.0.1', () => resolve());
    });
  }

  public waitForReady(timeoutMs = 60000): Promise<{ pid: number; phase: string }> {
    return Promise.race([
      this.readyPromise,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Timed out waiting for Extension Host ready')), timeoutMs)
      ),
    ]);
  }

  public sendCommand<T = unknown>(
    action: PendingCmd['action'],
    command?: string,
    args?: unknown[]
  ): Promise<T> {
    const id = `cmd-${this.seq++}`;
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        id,
        action,
        command,
        args,
        resolve: (val) => resolve(val as T),
        reject,
      });
    });
  }

  public execCommand<T = unknown>(command: string, ...args: unknown[]): Promise<T> {
    return this.sendCommand<T>('execCommand', command, args);
  }

  public getStorage<T = unknown>(): Promise<T> {
    return this.sendCommand<T>('getStorage');
  }

  public getCommands(): Promise<string[]> {
    return this.sendCommand<string[]>('getCommands');
  }

  public finish(): Promise<void> {
    return this.sendCommand<void>('done');
  }

  public async close(): Promise<void> {
    if (!this.server) return;
    await new Promise<void>((resolve) => this.server!.close(() => resolve()));
    this.server = null;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function assertCheck(
  results: Record<string, { passed: boolean; details?: unknown }>,
  key: string,
  condition: boolean,
  details?: unknown
): void {
  results[key] = { passed: Boolean(condition), details };
  const prefix = condition ? 'PASS' : 'FAIL';
  console.log(`[${prefix}] ${key}${details !== undefined ? ` -> ${JSON.stringify(details)}` : ''}`);
  if (!condition) {
    throw new Error(`Verification check failed: ${key} (${JSON.stringify(details)})`);
  }
}

function computePercentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return Number((sorted[idx] ?? 0).toFixed(2));
}

async function waitForSessionDetached(
  cdp: CdpClient,
  sessionId: string,
  timeoutMs = 5000
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!cdp.sessions.has(sessionId)) {
      return true;
    }
    await sleep(80);
  }
  return !cdp.sessions.has(sessionId);
}

async function waitForResultsPage(
  cdp: CdpClient,
  workbenchSid: string,
  target: AttachedTargetInfo,
  timeoutMs = 25000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await cdp.evaluate<{ results: boolean; paused: boolean }>(
      target.sessionId,
      `({
        results: Boolean(document.querySelector('.results-page')),
        paused: Boolean(document.querySelector('.arena-overlay')),
      })`,
      target.contextId
    );
    if (state.results) return;
    if (state.paused) {
      await focusWebviewAndEnsureRunning(cdp, workbenchSid, target);
    }
    await sleep(100);
  }
  throw new Error('Timed out waiting for .results-page');
}

async function waitForSelector(
  cdp: CdpClient,
  target: AttachedTargetInfo,
  selector: string,
  timeoutMs = 15000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const exists = await cdp.evaluate<boolean>(
      target.sessionId,
      `Boolean(document.querySelector(${JSON.stringify(selector)}))`,
      target.contextId
    );
    if (exists) return;
    await sleep(60);
  }
  throw new Error(`Timed out waiting for selector: ${selector}`);
}

async function clickButtonByText(
  cdp: CdpClient,
  target: AttachedTargetInfo,
  textMatch: string,
  exact = false
): Promise<void> {
  const clicked = await cdp.evaluate<boolean>(
    target.sessionId,
    `(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const btn = buttons.find((b) => {
        const txt = (b.textContent || '').trim();
        return ${exact ? 'txt === ' : 'txt.includes('}${JSON.stringify(textMatch)}${exact ? '' : ')'};
      });
      if (!btn) return false;
      btn.click();
      return true;
    })()`,
    target.contextId
  );
  if (!clicked) {
    throw new Error(`Could not find button ${exact ? 'with exact' : 'containing'} text: ${textMatch}`);
  }
}

async function focusWebviewAndEnsureRunning(
  cdp: CdpClient,
  workbenchSid: string,
  webview: AttachedTargetInfo
): Promise<boolean> {
  const rect = await cdp.evaluate<{ left: number; top: number; width: number; height: number } | null>(
    workbenchSid,
    `(() => {
      const el = document.querySelector('.part.editor .editor-container') || document.querySelector('.part.editor');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    })()`
  );
  if (rect && rect.width > 40 && rect.height > 40) {
    await cdp.dispatchMouseClick(workbenchSid, Math.round(rect.left + 48), Math.round(rect.top + 64));
  }
  await cdp.evaluate(webview.sessionId, `window.focus()`, webview.contextId);
  await sleep(60);

  const paused = await cdp.evaluate<boolean>(
    webview.sessionId,
    `Boolean(document.querySelector('.arena-overlay'))`,
    webview.contextId
  );
  if (paused) {
    await clickButtonByText(cdp, webview, 'Resume').catch(() => undefined);
    await sleep(60);
    if (rect && rect.width > 40 && rect.height > 40) {
      await cdp.dispatchMouseClick(workbenchSid, Math.round(rect.left + 48), Math.round(rect.top + 64));
    }
    await cdp.evaluate(webview.sessionId, `window.focus()`, webview.contextId);
    await sleep(40);
  }
  return await cdp.evaluate<boolean>(webview.sessionId, `document.hasFocus()`, webview.contextId);
}

interface HudReadout {
  score: number;
  wpm: number;
  accuracy: number;
  combo: number;
  multiplierText: string;
  timeText: string;
  shieldText: string;
  activeLives: number;
  waveText: string;
  paused: boolean;
  lockedWord: string | null;
  typedText: string;
  remainingText: string;
}

async function readArenaHud(cdp: CdpClient, webview: AttachedTargetInfo): Promise<HudReadout> {
  return await cdp.evaluate<HudReadout>(
    webview.sessionId,
    `(() => {
      const stats = Array.from(document.querySelectorAll('.arena-hud-top .hud-stat'));
      const byLabel = (label) => {
        const node = stats.find((s) => (s.querySelector('.hud-label')?.textContent || '').trim() === label);
        return (node?.querySelector('.hud-value')?.textContent || '').trim();
      };
      const comboRaw = byLabel('COMBO');
      const comboMatch = comboRaw.match(/^(\\d+)/);
      const multMatch = comboRaw.match(/\\(([^)]+)\\)/);
      const sideCards = Array.from(document.querySelectorAll('.arena-hud-side .side-card'));
      const waveCard = sideCards.find((c) => (c.querySelector('.hud-label')?.textContent || '').trim() === 'WAVE');
      const lockedEl = document.querySelector('.target-feedback .feedback-word');
      const typedText = lockedEl?.querySelector('.char-typed')?.textContent || '';
      const remainingText = lockedEl?.querySelector('.char-remaining')?.textContent || '';
      return {
        score: parseInt(byLabel('SCORE') || '0', 10) || 0,
        wpm: parseInt(byLabel('WPM') || '0', 10) || 0,
        accuracy: parseFloat((byLabel('ACCURACY') || '100').replace('%', '')) || 0,
        combo: comboMatch ? parseInt(comboMatch[1], 10) : 0,
        multiplierText: multMatch ? multMatch[1] : '1.0x',
        timeText: byLabel('TIME LEFT') || byLabel('SURVIVAL') || '',
        shieldText: (document.querySelector('.arena-hud-side .side-sub')?.textContent || '').trim(),
        activeLives: document.querySelectorAll('.lives-row .life-pip.life-active').length,
        waveText: (waveCard?.querySelector('.hud-value')?.textContent || '').trim(),
        paused: Boolean(document.querySelector('.arena-overlay')),
        lockedWord: lockedEl ? typedText + remainingText : null,
        typedText,
        remainingText,
      };
    })()`,
    webview.contextId
  );
}

interface SpyTarget {
  word: string;
  x: number;
  y: number;
  fill: string;
  isLockedSplit: boolean;
  hasBonusTag: boolean;
}

async function waitForUnlockedTargets(
  cdp: CdpClient,
  webview: AttachedTargetInfo,
  minCount = 1,
  minY = -30,
  timeoutMs = 8000
): Promise<SpyTarget[]> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const targets = await cdp.evaluate<SpyTarget[]>(
      webview.sessionId,
      `window.__edhtest.getUnlockedTargets().filter((t) => t.y >= ${minY})`,
      webview.contextId
    );
    if (targets.length >= minCount) {
      return targets;
    }
    await sleep(30);
  }
  return [];
}

async function typeWordCleanly(
  cdp: CdpClient,
  workbenchSid: string,
  webview: AttachedTargetInfo,
  options: { minY?: number; preferBonus?: boolean; charDelayMs?: number } = {}
): Promise<{ word: string; isBonus: boolean } | null> {
  const minY = options.minY ?? -30;
  const charDelayMs = options.charDelayMs ?? 16;

  // Ensure no stale pause from unexpected window blur
  const isPaused = await cdp.evaluate<boolean>(
    webview.sessionId,
    `Boolean(document.querySelector('.arena-overlay'))`,
    webview.contextId
  );
  if (isPaused) {
    await focusWebviewAndEnsureRunning(cdp, workbenchSid, webview);
  }

  // If already locked on a word, finish it cleanly
  let hud = await readArenaHud(cdp, webview);
  if (hud.lockedWord && hud.remainingText.length > 0) {
    for (const ch of hud.remainingText) {
      await cdp.dispatchKey(workbenchSid, ch);
      await sleep(charDelayMs);
    }
    await sleep(30);
    return { word: hud.lockedWord, isBonus: false };
  }

  const targets = await waitForUnlockedTargets(cdp, webview, 1, minY, 6000);
  if (targets.length === 0) {
    return null;
  }

  let chosen = targets[0]!;
  if (options.preferBonus) {
    const bonus = targets.find((t) => t.hasBonusTag);
    if (bonus) {
      chosen = bonus;
    }
  }

  // Send first character to acquire lock
  await cdp.dispatchKey(workbenchSid, chosen.word[0]!);

  // Read actual locked word from HUD so starting-letter collisions never cause mistakes
  let lockedWord: string | null = null;
  let remaining = '';
  for (let i = 0; i < 12; i++) {
    await sleep(12);
    hud = await readArenaHud(cdp, webview);
    if (hud.lockedWord) {
      lockedWord = hud.lockedWord;
      remaining = hud.remainingText;
      break;
    }
    const stillVisible = await cdp.evaluate<boolean>(
      webview.sessionId,
      `Boolean(document.querySelector('.arena-canvas'))`,
      webview.contextId
    );
    if (!stillVisible) {
      return null;
    }
  }

  if (!lockedWord) {
    return null;
  }

  for (const ch of remaining) {
    await cdp.dispatchKey(workbenchSid, ch);
    await sleep(charDelayMs);
  }

  // Wait briefly for target destruction & lock clear
  for (let i = 0; i < 10; i++) {
    await sleep(12);
    const done = await cdp.evaluate<boolean>(
      webview.sessionId,
      `Boolean(document.querySelector('.target-feedback .feedback-idle')) || !document.querySelector('.arena-canvas')`,
      webview.contextId
    );
    if (done) break;
  }

  return { word: lockedWord, isBonus: chosen.hasBonusTag };
}

interface EdhInstanceResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

async function runEdhInstance(
  phase: '1' | '2',
  userDataDir: string,
  extensionsDir: string,
  cdpPort: number,
  ctrlPort: number
): Promise<{
  bridge: ControlBridge;
  cdp: CdpClient;
  workbenchSid: string;
  completion: Promise<EdhInstanceResult>;
}> {
  const bridge = new ControlBridge();
  await bridge.start();
  // Re-bind to actual bridge port by passing bridge.port in env
  void ctrlPort;

  const extensionDevelopmentPath = path.resolve(__dirname, '../../../');
  const extensionTestsPath = path.resolve(__dirname, './liveSuite/index.js');

  let stdout = '';
  let stderr = '';
  const originalStdoutWrite = process.stdout.write.bind(process.stdout);
  const originalStderrWrite = process.stderr.write.bind(process.stderr);
  process.stdout.write = ((chunk: string | Uint8Array, ...args: unknown[]) => {
    stdout += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
    return originalStdoutWrite(chunk, ...(args as Parameters<typeof process.stdout.write> extends [unknown, ...infer Rest] ? Rest : never));
  }) as typeof process.stdout.write;
  process.stderr.write = ((chunk: string | Uint8Array, ...args: unknown[]) => {
    stderr += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
    return originalStderrWrite(chunk, ...(args as Parameters<typeof process.stderr.write> extends [unknown, ...infer Rest] ? Rest : never));
  }) as typeof process.stderr.write;

  const completion = runTests({
    extensionDevelopmentPath,
    extensionTestsPath,
    extensionTestsEnv: {
      TYPING_AIM_EDH_CTRL_URL: `http://127.0.0.1:${bridge.port}`,
      TYPING_AIM_EDH_PHASE: phase,
    },
    launchArgs: [
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      `--extensions-dir=${extensionsDir}`,
      '--disable-workspace-trust',
      '--skip-welcome',
      '--skip-release-notes',
      '--no-sandbox',
    ],
  }).then(
    (code) => ({ exitCode: code, stdout, stderr }),
    (err) => ({
      exitCode: 1,
      stdout,
      stderr: `${stderr}\n${err instanceof Error ? err.stack ?? err.message : String(err)}`,
    })
  ).finally(() => {
    process.stdout.write = originalStdoutWrite;
    process.stderr.write = originalStderrWrite;
  });

  // Wait for CDP endpoint AND attach autoAttach before Extension Host runs commands
  const version = await waitForCdpEndpoint(cdpPort, 30000);
  const cdp = await CdpClient.connect(version.webSocketDebuggerUrl);
  await cdp.enableAutoAttachWithWebviewSpy(PRELOAD_SPY_SCRIPT);

  await bridge.waitForReady(60000);

  // Locate workbench page session
  let workbenchSid = '';
  for (let i = 0; i < 40; i++) {
    const wb = cdp.findWorkbenchPageSession();
    if (wb) {
      workbenchSid = wb.sessionId;
      break;
    }
    await sleep(150);
  }
  if (!workbenchSid) {
    throw new Error('Could not locate VS Code workbench page CDP session');
  }

  return { bridge, cdp, workbenchSid, completion };
}

function summarizeConsoleAndErrors(
  cdp: CdpClient,
  webviewErrors: Array<{ kind: string; message: string; stack?: string }>,
  stdout: string,
  stderr: string
) {
  const allCdpErrors = cdp.consoleEntries.filter((e: CapturedConsoleEntry) => e.type === 'error');
  const webviewCdpErrors = allCdpErrors.filter((e) => !e.targetUrl.startsWith('vscode-file://'));
  const workbenchBuiltinNoiseRe =
    /AgentHostCustomizationMarketplace|policy-context-unavailable|Extension host did not start in 10 seconds|DEP0169|no-model-at-toolbar|api\.github\.com|argv\.json|timeline|agentsWindowActivation/i;
  const cdpErrors = allCdpErrors.filter(
    (e) => !e.targetUrl.startsWith('vscode-file://') || !workbenchBuiltinNoiseRe.test(e.text)
  );
  const cdpWarnings = cdp.consoleEntries.filter((e: CapturedConsoleEntry) => e.type === 'warning');
  const exceptions = cdp.exceptionEntries.map((e: CapturedExceptionEntry) => ({
    targetType: e.targetType,
    targetUrl: e.targetUrl,
    text: e.text,
    description: e.description,
  }));

  const audioRelatedWarnings = [...allCdpErrors, ...cdpWarnings].filter((e) =>
    /audiocontext|autoplay|user gesture|sound/i.test(e.text)
  );

  const extHostErrors = [stdout, stderr]
    .join('\n')
    .split(/\r?\n/)
    .filter((line) =>
      /typing-aim|TypingAim|ExtensionHost.*(Error|Unhandled|TypeError|ReferenceError)/i.test(line) &&
      !workbenchBuiltinNoiseRe.test(line)
    );

  return {
    webviewRuntimeErrors: webviewErrors,
    webviewCdpErrors,
    cdpConsoleErrors: cdpErrors,
    workbenchFilteredBuiltinErrorsCount: allCdpErrors.length - cdpErrors.length,
    cdpConsoleWarningsCount: cdpWarnings.length,
    cdpExceptions: exceptions,
    audioRelatedWarnings,
    extHostRelevantErrors: extHostErrors,
  };
}

async function main(): Promise<void> {
  delete process.env.ELECTRON_RUN_AS_NODE;

  const runId = `edh_${Date.now()}`;
  const runDir = path.join(SCRATCH_ROOT, runId);
  const userDataDir = path.join(runDir, 'user-data');
  const extensionsDir = path.join(runDir, 'extensions');
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.mkdirSync(extensionsDir, { recursive: true });

  const checks: Record<string, { passed: boolean; details?: unknown }> = {};
  const watchpoints: Record<string, unknown> = {};
  const metrics: Record<string, unknown> = {};

  console.log(`=== Milestone 2 Live EDH Verification (${runId}) ===`);
  console.log(`User Data Dir: ${userDataDir}`);

  // =========================================================================
  // INSTANCE 1: R1, R2, R3 (Save), R4
  // =========================================================================
  const port1 = await getFreePort();
  const inst1 = await runEdhInstance('1', userDataDir, extensionsDir, port1, 0);
  let inst1SummaryErrors: Array<{ kind: string; message: string; stack?: string }> = [];
  let savedSnapshotBeforeClose: unknown = null;
  let homeStatsBeforeClose: unknown = null;
  let inst1Finished = false;

  try {
    const { bridge, cdp, workbenchSid } = inst1;

    const commands = await bridge.getCommands();
    assertCheck(
      checks,
      'R1.commands_registered',
      commands.includes('typingAim.openArena') && commands.includes('typingAim.quickPlay'),
      commands
    );

    // 1. Execute typingAim.openArena
    await bridge.execCommand('typingAim.openArena');
    const webview1 = await cdp.findActiveWebviewFrameSession(20000);
    await waitForSelector(cdp, webview1, '.dashboard-root');

    const r1Load = await cdp.evaluate<{
      hasRoot: boolean;
      hasAppShell: boolean;
      hasDashboard: boolean;
      titleText: string;
      hasPlayNow: boolean;
      scriptLoaded: boolean;
      cssLoaded: boolean;
      styleSheetCount: number;
      errors: Array<{ kind: string; message: string }>;
    }>(
      webview1.sessionId,
      `(() => ({
        hasRoot: Boolean(document.getElementById('root')),
        hasAppShell: Boolean(document.querySelector('.app-shell')),
        hasDashboard: Boolean(document.querySelector('.dashboard-root')),
        titleText: (document.querySelector('.brand-title')?.textContent || '').trim(),
        hasPlayNow: Array.from(document.querySelectorAll('button')).some((b) => (b.textContent || '').includes('Play Now')),
        scriptLoaded: Boolean(document.querySelector('script[src*="dist/webview/index.js"]')),
        cssLoaded: Boolean(document.querySelector('link[href*="dist/webview/index.css"]')),
        styleSheetCount: document.styleSheets.length,
        errors: window.__edhtest ? window.__edhtest.getSummary().errors : [{ kind: 'spy_missing', message: '__edhtest not installed' }],
      }))()`,
      webview1.contextId
    );

    assertCheck(
      checks,
      'R1.webview_load_and_react_mount',
      r1Load.hasRoot &&
        r1Load.hasAppShell &&
        r1Load.hasDashboard &&
        r1Load.titleText === 'TYPING AIM' &&
        r1Load.hasPlayNow &&
        r1Load.scriptLoaded &&
        r1Load.cssLoaded &&
        r1Load.styleSheetCount > 0 &&
        r1Load.errors.length === 0,
      r1Load
    );

    // 2. Click Play Now -> verify ArenaCanvas, 2D context, non-empty frames, ResizeObserver
    await clickButtonByText(cdp, webview1, 'Play Now');
    await waitForSelector(cdp, webview1, '.arena-canvas');
    await sleep(300);

    const canvasInit = await cdp.evaluate<{
      width: number;
      height: number;
      getContext2dCount: number;
      distinctCanvasCount: number;
      renderedFrameCount: number;
      activeRafCount: number;
      resizeEventsCount: number;
    }>(
      webview1.sessionId,
      `(() => {
        const c = document.querySelector('.arena-canvas');
        const s = window.__edhtest.getSummary();
        return {
          width: c ? c.width : 0,
          height: c ? c.height : 0,
          getContext2dCount: s.getContext2dCount,
          distinctCanvasCount: s.distinctCanvasCount,
          renderedFrameCount: s.renderedFrameCount,
          activeRafCount: s.activeRafCount,
          resizeEventsCount: s.resizeEvents.length,
        };
      })()`,
      webview1.contextId
    );

    assertCheck(
      checks,
      'R1.arena_canvas_and_2d_context',
      canvasInit.width > 0 &&
        canvasInit.height > 0 &&
        canvasInit.getContext2dCount > 0 &&
        canvasInit.renderedFrameCount > 0,
      canvasInit
    );

    // ResizeObserver check via toggling VS Code sidebar
    const resizeBefore = await cdp.evaluate<{ w: number; h: number; count: number }>(
      webview1.sessionId,
      `(() => {
        const c = document.querySelector('.arena-canvas');
        return { w: c.width, h: c.height, count: window.__edhtest.getSummary().resizeEvents.length };
      })()`,
      webview1.contextId
    );

    await bridge.execCommand('workbench.action.toggleSidebarVisibility');
    await sleep(450);
    const resizeAfterToggle = await cdp.evaluate<{ w: number; h: number; count: number }>(
      webview1.sessionId,
      `(() => {
        const c = document.querySelector('.arena-canvas');
        return { w: c.width, h: c.height, count: window.__edhtest.getSummary().resizeEvents.length };
      })()`,
      webview1.contextId
    );

    await bridge.execCommand('workbench.action.toggleSidebarVisibility');
    await sleep(450);
    const resizeAfterRestore = await cdp.evaluate<{ w: number; h: number; count: number }>(
      webview1.sessionId,
      `(() => {
        const c = document.querySelector('.arena-canvas');
        return { w: c.width, h: c.height, count: window.__edhtest.getSummary().resizeEvents.length };
      })()`,
      webview1.contextId
    );

    assertCheck(
      checks,
      'R1.resize_observer_canvas_resize',
      resizeAfterToggle.count > resizeBefore.count &&
        (resizeAfterToggle.w !== resizeBefore.w || resizeAfterToggle.h !== resizeBefore.h) &&
        resizeAfterRestore.count > resizeAfterToggle.count &&
        resizeAfterRestore.w === resizeBefore.w,
      { resizeBefore, resizeAfterToggle, resizeAfterRestore }
    );

    // Close panel -> verify R4 disposal #1 before testing clean typingAim.quickPlay
    const tBeforeDispose1 = await cdp.evaluate<number>(
      webview1.sessionId,
      `window.__edhtest.now()`,
      webview1.contextId
    );
    const summaryBeforeClose1 = await cdp.evaluate<{ errors: Array<{ kind: string; message: string }> }>(
      webview1.sessionId,
      `window.__edhtest.getSummary()`,
      webview1.contextId
    );
    inst1SummaryErrors.push(...summaryBeforeClose1.errors);

    await bridge.execCommand('workbench.action.closeActiveEditor');
    const detached1 = await waitForSessionDetached(cdp, webview1.sessionId, 5000);
    const webview1StillAttached = cdp.sessions.has(webview1.sessionId);
    assertCheck(
      checks,
      'R4.panel_disposal_clean',
      detached1 && !webview1StillAttached && cdp.detachedTargetIds.includes(webview1.targetId),
      { webview1StillAttached, detachedTargetId: webview1.targetId, tBeforeDispose1 }
    );

    // 3. Test typingAim.quickPlay in a clean open (checks Watchpoint #2 & #3)
    await bridge.execCommand('typingAim.quickPlay');
    const webview2 = await cdp.findActiveWebviewFrameSession(20000);
    await waitForSelector(cdp, webview2, '.arena-canvas');
    await sleep(350);

    const quickPlayMount = await cdp.evaluate<{
      distinctCanvasCount: number;
      renderedFrameCount: number;
      activeRafCount: number;
      errors: Array<{ kind: string; message: string }>;
      hud: HudReadout;
    }>(
      webview2.sessionId,
      `({
        distinctCanvasCount: window.__edhtest.getSummary().distinctCanvasCount,
        renderedFrameCount: window.__edhtest.getSummary().renderedFrameCount,
        activeRafCount: window.__edhtest.getSummary().activeRafCount,
        errors: window.__edhtest.getSummary().errors,
        hud: (() => {
          const stats = Array.from(document.querySelectorAll('.arena-hud-top .hud-stat'));
          const byLabel = (l) => (stats.find((s) => (s.querySelector('.hud-label')?.textContent || '').trim() === l)?.querySelector('.hud-value')?.textContent || '').trim();
          return { score: parseInt(byLabel('SCORE') || '0', 10) };
        })(),
      })`,
      webview2.contextId
    );

    watchpoints.quickPlayCleanOpen = {
      distinctCanvasCount: quickPlayMount.distinctCanvasCount,
      errors: quickPlayMount.errors,
    };

    assertCheck(
      checks,
      'R1.quickPlay_clean_open',
      quickPlayMount.distinctCanvasCount === 1 &&
        quickPlayMount.renderedFrameCount > 0 &&
        quickPlayMount.errors.length === 0,
      quickPlayMount
    );

    // Exit quickPlay to HomePage, configure BEGINNER difficulty & standard wordPack in Settings for deterministic 55+ combo run
    await clickButtonByText(cdp, webview2, 'Pause');
    await waitForSelector(cdp, webview2, '.arena-overlay');
    await clickButtonByText(cdp, webview2, 'Exit');
    await waitForSelector(cdp, webview2, '.dashboard-root');

    await clickButtonByText(cdp, webview2, 'Settings');
    await waitForSelector(cdp, webview2, '.settings-panel');
    await cdp.evaluate(
      webview2.sessionId,
      `(() => {
        const selects = Array.from(document.querySelectorAll('.settings-panel select'));
        const diffSel = selects[0];
        const packSel = selects[1];
        if (diffSel) {
          const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
          setter.call(diffSel, 'BEGINNER');
          diffSel.dispatchEvent(new Event('change', { bubbles: true }));
        }
        if (packSel) {
          const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
          setter.call(packSel, 'standard');
          packSel.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()`,
      webview2.contextId
    );
    await sleep(200);
    await clickButtonByText(cdp, webview2, 'Back to Home');
    await waitForSelector(cdp, webview2, '.dashboard-root');

    // =========================================================================
    // R2: Gameplay Verification via All Modes -> Quick Play (180s) -> Launch Mission
    // =========================================================================
    await clickButtonByText(cdp, webview2, 'All Modes');
    await waitForSelector(cdp, webview2, '.mode-selector-grid');
    await clickButtonByText(cdp, webview2, '3 min (180s)');
    await clickButtonByText(cdp, webview2, 'Launch Mission');
    await waitForSelector(cdp, webview2, '.arena-canvas');
    await sleep(300);

    const hasFocus = await focusWebviewAndEnsureRunning(cdp, workbenchSid, webview2);
    const startHud = await readArenaHud(cdp, webview2);
    assertCheck(
      checks,
      'R2.start_new_game_via_all_modes',
      hasFocus &&
        startHud.score === 0 &&
        startHud.shieldText === '100%' &&
        startHud.activeLives === 3 &&
        startHud.waveText === '1' &&
        !startHud.paused,
      { hasFocus, startHud }
    );

    // Wait for >= 2 unlocked targets with distinct starting characters to test target lock switch
    let pair: [SpyTarget, SpyTarget] | null = null;
    for (let attempt = 0; attempt < 100; attempt++) {
      const pausedNow = await cdp.evaluate<boolean>(
        webview2.sessionId,
        `Boolean(document.querySelector('.arena-overlay'))`,
        webview2.contextId
      );
      if (pausedNow) {
        await focusWebviewAndEnsureRunning(cdp, workbenchSid, webview2);
      }
      const targets = await cdp.evaluate<SpyTarget[]>(
        webview2.sessionId,
        `window.__edhtest.getUnlockedTargets().filter((t) => t.y > -25)`,
        webview2.contextId
      );
      if (targets.length >= 2) {
        const t0 = targets[0]!;
        const t1 = targets.find((t) => t.word[0] !== t0.word[0]);
        if (t1) {
          pair = [t0, t1];
          break;
        }
      }
      await sleep(150);
    }
    if (!pair) {
      throw new Error('Timed out waiting for 2 distinct-starter targets for lock switch test');
    }

    const [targetA, targetB] = pair;
    await cdp.dispatchKey(workbenchSid, targetA.word[0]!);
    await sleep(60);
    const lockedAHud = await readArenaHud(cdp, webview2);

    await cdp.dispatchKey(workbenchSid, 'Escape');
    await sleep(60);
    const unlockedHud = await readArenaHud(cdp, webview2);

    await cdp.dispatchKey(workbenchSid, targetB.word[0]!);
    await sleep(60);
    const lockedBHud = await readArenaHud(cdp, webview2);

    assertCheck(
      checks,
      'R2.switch_target_lock',
      lockedAHud.lockedWord !== null &&
        lockedAHud.typedText === targetA.word[0] &&
        unlockedHud.lockedWord === null &&
        lockedBHud.lockedWord !== null &&
        lockedBHud.typedText === targetB.word[0] &&
        lockedBHud.lockedWord !== lockedAHud.lockedWord,
      {
        targetA: targetA.word,
        targetB: targetB.word,
        lockedA: lockedAHud.lockedWord,
        unlocked: unlockedHud.lockedWord,
        lockedB: lockedBHud.lockedWord,
      }
    );

    // Finish typing Target B and 3 more targets (waiting for y > 60 so projectiles travel far)
    await cdp.evaluate(webview2.sessionId, `window.__edhtest.resetCombatSamples()`, webview2.contextId);
    for (const ch of lockedBHud.remainingText) {
      await cdp.dispatchKey(workbenchSid, ch);
      await sleep(20);
    }
    await sleep(120);

    for (let i = 0; i < 3; i++) {
      await typeWordCleanly(cdp, workbenchSid, webview2, { minY: 60, charDelayMs: 25 });
      await sleep(300);
    }

    const afterCleanWordsHud = await readArenaHud(cdp, webview2);
    const combatSamples = await cdp.evaluate<{
      projectileSamplesCount: number;
      projectileSamplesHead: Array<{ x: number; y: number; r: number; trailColor: string | null }>;
      projectileHalosCount: number;
      trailColors: Record<string, number>;
      particleDrawCount: number;
      particleColors: string[];
      floatingTexts: Array<{ text: string; color: string }>;
    }>(webview2.sessionId, `window.__edhtest.getSummary()`, webview2.contextId);

    const projYs = combatSamples.projectileSamplesHead.map((p) => p.y);
    const minProjY = projYs.length > 0 ? Math.min(...projYs) : 999;
    const maxProjY = projYs.length > 0 ? Math.max(...projYs) : -1;
    const hasScoreFloatText = combatSamples.floatingTexts.some((ft) => /^\+\d+/.test(ft.text));

    assertCheck(
      checks,
      'R2.type_words_correctly',
      afterCleanWordsHud.score > 0 && afterCleanWordsHud.wpm > 0 && afterCleanWordsHud.combo >= 4,
      afterCleanWordsHud
    );

    assertCheck(
      checks,
      'R2.physical_projectile_travel',
      combatSamples.projectileSamplesCount >= 3 &&
        minProjY < 580 &&
        maxProjY > minProjY &&
        combatSamples.projectileHalosCount >= 3 &&
        Object.keys(combatSamples.trailColors).length > 0,
      {
        samplesCount: combatSamples.projectileSamplesCount,
        minProjY,
        maxProjY,
        trailColors: combatSamples.trailColors,
        halosCount: combatSamples.projectileHalosCount,
      }
    );

    assertCheck(
      checks,
      'R2.projectile_impacts_and_explosions',
      combatSamples.particleDrawCount > 0 && hasScoreFloatText,
      {
        particleDrawCount: combatSamples.particleDrawCount,
        particleColors: combatSamples.particleColors,
        floatingTextsSample: combatSamples.floatingTexts.slice(0, 6),
      }
    );

    // Type incorrect character -> verify .feedback-mistake, accuracy < 100%, combo resets to 0
    const beforeMistakeCounts = await cdp.evaluate<{ mistakes: number }>(
      webview2.sessionId,
      `({ mistakes: window.__edhtest.getSummary().mistakeClassSeenCount })`,
      webview2.contextId
    );
    await cdp.dispatchKey(workbenchSid, '!');
    await sleep(45);
    const mistakeDomActive = await cdp.evaluate<boolean>(
      webview2.sessionId,
      `Boolean(document.querySelector('.feedback-mistake'))`,
      webview2.contextId
    );
    await sleep(50);
    const afterMistakeHud = await readArenaHud(cdp, webview2);
    const afterMistakeCounts = await cdp.evaluate<{ mistakes: number }>(
      webview2.sessionId,
      `({ mistakes: window.__edhtest.getSummary().mistakeClassSeenCount })`,
      webview2.contextId
    );

    assertCheck(
      checks,
      'R2.type_incorrect_characters',
      (mistakeDomActive || afterMistakeCounts.mistakes > beforeMistakeCounts.mistakes) &&
        afterMistakeHud.accuracy < 100 &&
        afterMistakeHud.combo === 0,
      {
        mistakeDomActive,
        beforeMistakeCounts,
        afterMistakeCounts,
        accuracy: afterMistakeHud.accuracy,
        combo: afterMistakeHud.combo,
      }
    );

    // Pause and Resume check
    await clickButtonByText(cdp, webview2, 'Pause');
    await waitForSelector(cdp, webview2, '.arena-overlay');
    const pausedTimeBefore = (await readArenaHud(cdp, webview2)).timeText;
    const tPause = await cdp.evaluate<number>(webview2.sessionId, `window.__edhtest.now()`, webview2.contextId);
    await sleep(360);
    const rafDuringPause = await cdp.evaluate<number>(
      webview2.sessionId,
      `window.__edhtest.countFramesSince(${tPause})`,
      webview2.contextId
    );
    const pausedTimeAfter = (await readArenaHud(cdp, webview2)).timeText;

    await clickButtonByText(cdp, webview2, 'Resume');
    await sleep(220);
    const resumedHud = await readArenaHud(cdp, webview2);
    const rafAfterResume = await cdp.evaluate<number>(
      webview2.sessionId,
      `window.__edhtest.countFramesSince(${tPause + 360})`,
      webview2.contextId
    );

    assertCheck(
      checks,
      'R2.pause_and_resume',
      pausedTimeBefore === pausedTimeAfter &&
        rafDuringPause === 0 &&
        !resumedHud.paused &&
        rafAfterResume > 0,
      { pausedTimeBefore, pausedTimeAfter, rafDuringPause, resumedPaused: resumedHud.paused, rafAfterResume }
    );

    // Pause-menu Restart check
    await clickButtonByText(cdp, webview2, 'Pause');
    await waitForSelector(cdp, webview2, '.arena-overlay');
    await clickButtonByText(cdp, webview2, 'Restart');
    await sleep(200);
    await focusWebviewAndEnsureRunning(cdp, workbenchSid, webview2);
    const restartedHud = await readArenaHud(cdp, webview2);

    assertCheck(
      checks,
      'R2.pause_menu_restart',
      restartedHud.score === 0 &&
        restartedHud.shieldText === '100%' &&
        restartedHud.waveText === '1' &&
        restartedHud.combo === 0 &&
        restartedHud.accuracy === 100,
      restartedHud
    );

    // =========================================================================
    // Sustained 55+ combo run: All 4 Ammo Tiers + Power-Ups
    // =========================================================================
    await cdp.evaluate(webview2.sessionId, `window.__edhtest.resetCombatSamples()`, webview2.contextId);
    let maxComboReached = 0;
    let multiplierAt30 = '';
    let bonusTargetsHit = 0;
    let wordsClearedInStreak = 0;
    const scoreDeltasAround30: Array<{ combo: number; delta: number; mult: string }> = [];
    let prevScore = 0;

    for (let step = 0; step < 68; step++) {
      const preHud = await readArenaHud(cdp, webview2);
      if (preHud.combo >= 55) {
        maxComboReached = preHud.combo;
        break;
      }

      const cleared = await typeWordCleanly(cdp, workbenchSid, webview2, {
        minY: -25,
        preferBonus: preHud.combo !== 14 && preHud.combo !== 29,
        charDelayMs: 14,
      });
      if (!cleared) {
        await sleep(120);
        continue;
      }
      wordsClearedInStreak++;
      if (cleared.isBonus) {
        bonusTargetsHit++;
      }

      // Give a couple frames for projectiles/effects on tier boundaries (10, 15, 25, 30, 50)
      const postHud = await readArenaHud(cdp, webview2);
      const delta = postHud.score - prevScore;
      prevScore = postHud.score;

      if (postHud.combo > maxComboReached) {
        maxComboReached = postHud.combo;
      }
      if (postHud.combo >= 28 && postHud.combo <= 33) {
        scoreDeltasAround30.push({ combo: postHud.combo, delta, mult: postHud.multiplierText });
        if (postHud.combo >= 30 && !multiplierAt30) {
          multiplierAt30 = postHud.multiplierText;
        }
      }
      if ([10, 11, 15, 25, 26, 30, 50, 51, 52].includes(postHud.combo)) {
        await sleep(180);
      }
    }

    const tierSummary = await cdp.evaluate<{
      tierBadges: Array<{ text: string; color: string; ts: number }>;
      celebrationBanners: Array<{ text: string; color: string; ts: number }>;
      floatingTexts: Array<{ text: string; color: string }>;
      trailColors: Record<string, number>;
      haloColors: Record<string, number>;
      projectileHaloColors: string[];
      shockwaveColors: string[];
      shockwaveColorCounts: Record<string, number>;
      frostTintCount: number;
    }>(webview2.sessionId, `window.__edhtest.getSummary()`, webview2.contextId);

    const hasTier1 = (tierSummary.trailColors['#22d3ee'] ?? 0) > 0 && (tierSummary.haloColors['#22d3ee'] ?? 0) > 0;
    const hasTier2 =
      (tierSummary.trailColors['#a855f7'] ?? 0) > 0 &&
      (tierSummary.haloColors['#a855f7'] ?? 0) > 0 &&
      tierSummary.tierBadges.some((b) => b.text === 'TIER 2');
    const hasTier3 =
      (tierSummary.trailColors['#fb923c'] ?? 0) > 0 &&
      (tierSummary.haloColors['#fb923c'] ?? 0) > 0 &&
      tierSummary.tierBadges.some((b) => b.text === 'TIER 3');
    const hasTier4 =
      (tierSummary.trailColors['#fbbf24'] ?? 0) > 0 &&
      (tierSummary.haloColors['#fbbf24'] ?? 0) > 0 &&
      tierSummary.tierBadges.some((b) => b.text === 'TIER 4');

    const bannerTexts = tierSummary.celebrationBanners.map((b) => b.text);
    const hasRapidCannonBanner = bannerTexts.includes('RAPID CANNON!');
    const hasOverdriveMultiplier = parseFloat(multiplierAt30.replace('x', '')) >= 2.0;
    const overdriveBannerObserved = bannerTexts.includes('2X OVERDRIVE!');

    watchpoints.celebrationBannerOverwrite = {
      combo30MultiplierHud: multiplierAt30,
      overdriveBannerObservedOnCanvas: overdriveBannerObserved,
      allCelebrationBannersObserved: bannerTexts,
      scoreDeltasAround30,
    };

    assertCheck(
      checks,
      'R2.all_four_ammo_tiers',
      maxComboReached >= 50 && hasTier1 && hasTier2 && hasTier3 && hasTier4,
      {
        maxComboReached,
        wordsClearedInStreak,
        hasTier1,
        hasTier2,
        hasTier3,
        hasTier4,
        tierBadges: tierSummary.tierBadges,
        trailColors: tierSummary.trailColors,
        haloColors: tierSummary.haloColors,
        shockwaveColorCounts: tierSummary.shockwaveColorCounts,
      }
    );

    assertCheck(
      checks,
      'R2.power_ups_activated',
      hasRapidCannonBanner && hasOverdriveMultiplier && overdriveBannerObserved,
      {
        hasRapidCannonBanner,
        hasOverdriveMultiplier,
        multiplierAt30,
        overdriveBannerObserved,
        bonusTargetsHit,
        frostTintCount: tierSummary.frostTintCount,
        bannerTexts,
      }
    );

    // Exit to HomePage, launch TIME_ATTACK (15s) to test natural completion -> ResultsPage -> Play Again -> Persistence -> R4
    await clickButtonByText(cdp, webview2, 'Pause');
    await waitForSelector(cdp, webview2, '.arena-overlay');
    await clickButtonByText(cdp, webview2, 'Exit');
    await waitForSelector(cdp, webview2, '.dashboard-root');

    await clickButtonByText(cdp, webview2, 'All Modes');
    await waitForSelector(cdp, webview2, '.mode-selector-grid');
    await clickButtonByText(cdp, webview2, 'Time Attack');
    await waitForSelector(cdp, webview2, '.pill-row');
    await clickButtonByText(cdp, webview2, '15s', true);
    await clickButtonByText(cdp, webview2, 'Launch Mission');
    await waitForSelector(cdp, webview2, '.arena-canvas');
    await sleep(250);
    await focusWebviewAndEnsureRunning(cdp, workbenchSid, webview2);

    const tPerfStart = await cdp.evaluate<number>(webview2.sessionId, `window.__edhtest.now()`, webview2.contextId);
    let maxActiveRafObserved = 0;

    // Play actively for ~11s during the 15s Time Attack
    const attackStart = Date.now();
    while (Date.now() - attackStart < 11500) {
      const stillRunning = await cdp.evaluate<boolean>(
        webview2.sessionId,
        `Boolean(document.querySelector('.arena-canvas'))`,
        webview2.contextId
      );
      if (!stillRunning) break;
      const rafNow = await cdp.evaluate<number>(
        webview2.sessionId,
        `window.__edhtest.getSummary().maxActiveRafHandles`,
        webview2.contextId
      );
      if (rafNow > maxActiveRafObserved) maxActiveRafObserved = rafNow;
      await typeWordCleanly(cdp, workbenchSid, webview2, { minY: -25, charDelayMs: 18 });
      await sleep(150);
    }

    const deltas = await cdp.evaluate<number[]>(
      webview2.sessionId,
      `window.__edhtest.getFrameDeltasSince(${tPerfStart})`,
      webview2.contextId
    );
    const sortedDeltas = deltas.slice().sort((a, b) => a - b);
    metrics.frameTimingMs = {
      sampleCount: sortedDeltas.length,
      median: computePercentile(sortedDeltas, 0.5),
      p95: computePercentile(sortedDeltas, 0.95),
      max: sortedDeltas.length > 0 ? Number((sortedDeltas[sortedDeltas.length - 1] ?? 0).toFixed(2)) : 0,
    };

    // Wait for natural completion -> ResultsPage
    await waitForResultsPage(cdp, workbenchSid, webview2, 25000);
    const tCompleted = await cdp.evaluate<number>(webview2.sessionId, `window.__edhtest.now()`, webview2.contextId);

    // R4: Wait 600ms after completion and assert 0 RAF callbacks fired
    await sleep(600);
    const rafAfterGameOver = await cdp.evaluate<number>(
      webview2.sessionId,
      `window.__edhtest.countFramesSince(${tCompleted + 50})`,
      webview2.contextId
    );

    // R3: Wait explicitly for STATE_SYNC confirmation (.xp-reward-banner)
    await waitForSelector(cdp, webview2, '.xp-reward-banner', 10000);
    const resultsReadout = await cdp.evaluate<{
      outcome: string;
      score: number;
      xpBanner: string;
    }>(
      webview2.sessionId,
      `({
        outcome: (document.querySelector('.outcome-badge')?.textContent || '').trim(),
        score: parseInt((document.querySelector('.hero-score-val')?.textContent || '0').trim(), 10) || 0,
        xpBanner: (document.querySelector('.xp-reward-banner')?.textContent || '').trim(),
      })`,
      webview2.contextId
    );

    assertCheck(
      checks,
      'R4.single_active_loop_and_stop_on_gameover',
      maxActiveRafObserved <= 1 && rafAfterGameOver === 0,
      { maxActiveRafObserved, rafAfterGameOver, frameTimingMs: metrics.frameTimingMs }
    );

    // Click Play Again on ResultsPage to verify clean restart after game over
    await clickButtonByText(cdp, webview2, 'Play Again');
    await waitForSelector(cdp, webview2, '.arena-canvas');
    await sleep(250);
    const playAgainHud = await readArenaHud(cdp, webview2);
    assertCheck(
      checks,
      'R2.finish_and_play_again',
      resultsReadout.outcome === 'MISSION COMPLETE' &&
        resultsReadout.score > 0 &&
        playAgainHud.score === 0 &&
        playAgainHud.shieldText === '100%',
      { resultsReadout, playAgainHud }
    );

    // Exit Play Again session to HomePage and verify PlayerStats + Extension Host StorageService
    await clickButtonByText(cdp, webview2, 'Pause');
    await waitForSelector(cdp, webview2, '.arena-overlay');
    await clickButtonByText(cdp, webview2, 'Exit');
    await waitForSelector(cdp, webview2, '.dashboard-root');

    homeStatsBeforeClose = await cdp.evaluate(
      webview2.sessionId,
      `(() => ({
        level: (document.querySelector('.level-pill')?.textContent || '').trim(),
        profileSub: (document.querySelector('.profile-sub')?.textContent || '').trim(),
        miniStats: Array.from(document.querySelectorAll('.mini-stat-box')).map((b) => ({
          label: (b.querySelector('.hud-label')?.textContent || '').trim(),
          value: (b.querySelector('.hud-value')?.textContent || '').trim(),
        })),
        recentCount: document.querySelectorAll('.recent-list .recent-item').length,
        recentFirst: (document.querySelector('.recent-list .recent-item')?.textContent || '').trim(),
      }))()`,
      webview2.contextId
    );

    savedSnapshotBeforeClose = await bridge.getStorage();
    const sSnap = savedSnapshotBeforeClose as {
      profile: { xp: number; level: number; totalGamesPlayed: number };
      records: { quickPlay: { bestScore: number } };
      recentSessions: Array<{ score: number }>;
    };
    assertCheck(
      checks,
      'R3.in_session_storage_sync',
      sSnap.profile.xp > 0 &&
        sSnap.profile.totalGamesPlayed >= 1 &&
        sSnap.records.quickPlay.bestScore > 0 &&
        sSnap.recentSessions.length >= 1,
      {
        homeStatsBeforeClose,
        storageSummary: {
          xp: sSnap.profile.xp,
          level: sSnap.profile.level,
          totalGamesPlayed: sSnap.profile.totalGamesPlayed,
          bestScore: sSnap.records.quickPlay.bestScore,
          recentCount: sSnap.recentSessions.length,
        },
      }
    );
    const summary2 = await cdp.evaluate<{ errors: Array<{ kind: string; message: string }> }>(
      webview2.sessionId,
      `window.__edhtest.getSummary()`,
      webview2.contextId
    );
    inst1SummaryErrors.push(...summary2.errors);

    // Close panel cleanly before exiting Instance 1
    await bridge.execCommand('workbench.action.closeActiveEditor');
    const detached2 = await waitForSessionDetached(cdp, webview2.sessionId, 5000);
    assertCheck(
      checks,
      'R4.panel_disposal_end_of_session',
      detached2 && !cdp.sessions.has(webview2.sessionId),
      { detached: !cdp.sessions.has(webview2.sessionId) }
    );

    inst1Finished = true;
    await bridge.finish();
  } finally {
    if (!inst1Finished) {
      void inst1.bridge.finish().catch(() => undefined);
    }
    const res1 = await inst1.completion;
    const errReport1 = summarizeConsoleAndErrors(
      inst1.cdp,
      inst1SummaryErrors,
      res1.stdout,
      res1.stderr
    );
    watchpoints.instance1Errors = errReport1;
    inst1.cdp.close();
    await inst1.bridge.close();

    assertCheck(
      checks,
      'R1_R4.instance1_zero_errors',
      res1.exitCode === 0 &&
        errReport1.webviewRuntimeErrors.length === 0 &&
        errReport1.cdpConsoleErrors.length === 0 &&
        errReport1.cdpExceptions.length === 0 &&
        errReport1.extHostRelevantErrors.length === 0,
      errReport1
    );
  }

async function runCommandPalette(
  cdp: CdpClient,
  workbenchSid: string,
  commandTitle: string
): Promise<void> {
  await cdp.evaluate(workbenchSid, `window.focus()`);
  await cdp.dispatchMouseClick(workbenchSid, 400, 18);
  await sleep(100);
  await cdp.dispatchKey(workbenchSid, 'F1');

  let boxReady = false;
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const ready = await cdp.evaluate<boolean>(
      workbenchSid,
      `(() => {
        const w = document.querySelector('.quick-input-widget');
        return Boolean(w && getComputedStyle(w).display !== 'none' && document.querySelector('.quick-input-box input'));
      })()`
    );
    if (ready) {
      boxReady = true;
      break;
    }
    await sleep(60);
  }
  if (!boxReady) {
    throw new Error(`Command Palette did not open for "${commandTitle}"`);
  }

  await cdp.send('Input.insertText', { text: commandTitle }, workbenchSid);

  let matched = false;
  let lastRow = '';
  const matchDeadline = Date.now() + 8000;
  while (Date.now() < matchDeadline) {
    lastRow = await cdp.evaluate<string>(
      workbenchSid,
      `(document.querySelector('.quick-input-list .monaco-list-row')?.textContent || '').trim()`
    );
    if (lastRow.toLowerCase().includes(commandTitle.toLowerCase())) {
      matched = true;
      break;
    }
    await sleep(80);
  }
  if (!matched) {
    throw new Error(`Command Palette did not match "${commandTitle}" (top row: "${lastRow}")`);
  }
  await cdp.dispatchKey(workbenchSid, 'Enter');
}

async function launchPlainEdhInstance(
  vscodeExe: string,
  userDataDir: string,
  extensionsDir: string,
  cdpPort: number
): Promise<{
  cdp: CdpClient;
  workbenchSid: string;
  child: cp.ChildProcess;
  completion: Promise<EdhInstanceResult>;
}> {
  const extensionDevelopmentPath = path.resolve(__dirname, '../../../');
  const args = [
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${userDataDir}`,
    `--extensions-dir=${extensionsDir}`,
    `--extensionDevelopmentPath=${extensionDevelopmentPath}`,
    '--no-sandbox',
    '--disable-gpu-sandbox',
    '--disable-updates',
    '--skip-welcome',
    '--skip-release-notes',
    '--disable-workspace-trust',
    '--disable-extensions',
  ];

  let stdout = '';
  let stderr = '';
  const child = cp.spawn(vscodeExe, args, { env: { ...process.env } });
  child.stdout?.on('data', (d: Buffer) => {
    stdout += d.toString('utf8');
  });
  child.stderr?.on('data', (d: Buffer) => {
    stderr += d.toString('utf8');
  });

  const completion = new Promise<EdhInstanceResult>((resolve) => {
    child.on('close', (code) => {
      resolve({ exitCode: code ?? 1, stdout, stderr });
    });
  });

  const version = await waitForCdpEndpoint(cdpPort, 30000);
  const cdp = await CdpClient.connect(version.webSocketDebuggerUrl);
  await cdp.enableAutoAttachWithWebviewSpy(PRELOAD_SPY_SCRIPT);

  let workbenchSid = '';
  for (let i = 0; i < 60; i++) {
    const targetsRes = await cdp
      .send<{ targetInfos?: Array<{ targetId: string; type: string; url: string }> }>('Target.getTargets')
      .catch(() => ({ targetInfos: [] }));
    for (const ti of targetsRes.targetInfos ?? []) {
      const attached = Array.from(cdp.sessions.values()).some((s) => s.targetId === ti.targetId);
      if (!attached && ti.type === 'page') {
        await cdp.send('Target.attachToTarget', { targetId: ti.targetId, flatten: true }).catch(() => undefined);
      }
    }
    const wb = cdp.findWorkbenchPageSession();
    if (wb) {
      const ready = await cdp
        .evaluate<boolean>(wb.sessionId, `Boolean(document.querySelector('.monaco-workbench'))`)
        .catch(() => false);
      if (ready) {
        workbenchSid = wb.sessionId;
        break;
      }
    }
    await sleep(200);
  }
  if (!workbenchSid) {
    child.kill();
    throw new Error('Could not locate plain EDH workbench page CDP session');
  }
  // Allow extension activation & status bar registration
  await sleep(1500);
  return { cdp, workbenchSid, child, completion };
}

async function waitForPlainEdhExit(inst: {
  cdp: CdpClient;
  child: cp.ChildProcess;
  completion: Promise<EdhInstanceResult>;
}): Promise<EdhInstanceResult> {
  let done = false;
  const raced = await Promise.race([
    inst.completion.then((r) => {
      done = true;
      return r;
    }),
    sleep(8000).then(() => null),
  ]);
  if (raced) return raced;
  await inst.cdp.send('Browser.close').catch(() => undefined);
  const raced2 = await Promise.race([
    inst.completion.then((r) => {
      done = true;
      return r;
    }),
    sleep(4000).then(() => null),
  ]);
  if (raced2) return raced2;
  if (!done) {
    inst.child.kill();
  }
  return await inst.completion;
}

  // =========================================================================
  // INSTANCE 2 & 3 (Plain EDH without --extensionTestsPath):
  // Real Disk SQLite (state.vscdb) Persistence Across Close & Reopen (R3)
  // =========================================================================
  watchpoints.vsCodeExtensionTestsStorageNote =
    'VS Code 1.151.0 mainImpl.js getStorageOptions() forces useInMemoryStorage: !!environmentService.extensionTestsLocationURI when --extensionTestsPath is passed; therefore cross-restart disk persistence (state.vscdb) is verified using real EDH launches without --extensionTestsPath.';

  const cachedCodeExe = path.resolve(
    __dirname,
    '../../../.vscode-test/vscode-win32-x64-archive-1.151.0/Code.exe'
  );
  const vscodeExe = fs.existsSync(cachedCodeExe)
    ? cachedCodeExe
    : await downloadAndUnzipVSCode('1.151.0');
  const persistUserDataDir = path.join(runDir, 'persist-user-data');
  const persistExtDir = path.join(runDir, 'persist-extensions');
  fs.mkdirSync(persistUserDataDir, { recursive: true });
  fs.mkdirSync(persistExtDir, { recursive: true });

  await sleep(600);
  const portA = await getFreePort();
  const instA = await launchPlainEdhInstance(vscodeExe, persistUserDataDir, persistExtDir, portA);
  const instAErrors: Array<{ kind: string; message: string; stack?: string }> = [];
  let persistHomeBeforeClose: unknown = null;
  let persistScoreBeforeClose = 0;

  let instAErr: unknown = null;
  try {
    const { cdp, workbenchSid } = instA;
    console.log('[instA] Running Typing Aim: Open Arena...');
    await runCommandPalette(cdp, workbenchSid, 'Typing Aim: Open Arena');
    const webviewA = await cdp.findActiveWebviewFrameSession(25000);
    await waitForSelector(cdp, webviewA, '.dashboard-root');
    await sleep(300);

    console.log('[instA] Starting Time Attack 15s...');
    await clickButtonByText(cdp, webviewA, 'All Modes');
    await waitForSelector(cdp, webviewA, '.mode-selector-grid');
    await clickButtonByText(cdp, webviewA, 'Time Attack');
    await waitForSelector(cdp, webviewA, '.pill-row');
    await clickButtonByText(cdp, webviewA, '15s', true);
    await clickButtonByText(cdp, webviewA, 'Launch Mission');
    await waitForSelector(cdp, webviewA, '.arena-canvas');
    await sleep(250);
    await focusWebviewAndEnsureRunning(cdp, workbenchSid, webviewA);

    const tAStart = Date.now();
    while (Date.now() - tAStart < 11500) {
      const stillRunning = await cdp.evaluate<boolean>(
        webviewA.sessionId,
        `Boolean(document.querySelector('.arena-canvas'))`,
        webviewA.contextId
      );
      if (!stillRunning) break;
      await typeWordCleanly(cdp, workbenchSid, webviewA, { minY: -25, charDelayMs: 18 });
      await sleep(150);
    }

    console.log('[instA] Waiting for ResultsPage...');
    await waitForResultsPage(cdp, workbenchSid, webviewA, 25000);
    await waitForSelector(cdp, webviewA, '.xp-reward-banner', 10000);
    persistScoreBeforeClose = await cdp.evaluate<number>(
      webviewA.sessionId,
      `parseInt((document.querySelector('.hero-score-val')?.textContent || '0').trim(), 10) || 0`,
      webviewA.contextId
    );
    console.log(`[instA] Score before close: ${persistScoreBeforeClose}`);

    await clickButtonByText(cdp, webviewA, 'Return Home');
    await waitForSelector(cdp, webviewA, '.dashboard-root');
    await sleep(300);

    persistHomeBeforeClose = await cdp.evaluate(
      webviewA.sessionId,
      `(() => ({
        level: (document.querySelector('.level-pill')?.textContent || '').trim(),
        profileSub: (document.querySelector('.profile-sub')?.textContent || '').trim(),
        miniStats: Array.from(document.querySelectorAll('.mini-stat-box')).map((b) => ({
          label: (b.querySelector('.hud-label')?.textContent || '').trim(),
          value: (b.querySelector('.hud-value')?.textContent || '').trim(),
        })),
        recentCount: document.querySelectorAll('.recent-list .recent-item').length,
        recentFirst: (document.querySelector('.recent-list .recent-item')?.textContent || '').trim(),
      }))()`,
      webviewA.contextId
    );

    const summaryA = await cdp.evaluate<{ errors: Array<{ kind: string; message: string }> }>(
      webviewA.sessionId,
      `window.__edhtest.getSummary()`,
      webviewA.contextId
    );
    instAErrors.push(...summaryA.errors);

    // Close panel and quit VS Code cleanly to flush state.vscdb to disk
    console.log('[instA] Closing editor & exiting cleanly...');
    await runCommandPalette(cdp, workbenchSid, 'View: Close Editor').catch(() => undefined);
    await sleep(400);
    await runCommandPalette(cdp, workbenchSid, 'File: Exit').catch(() => cdp.send('Browser.close'));
  } catch (err) {
    instAErr = err;
    console.error('[instA] Error in try block:', err);
    await instA.cdp.send('Browser.close').catch(() => undefined);
  } finally {
    const resA = await waitForPlainEdhExit(instA);
    const errReportA = summarizeConsoleAndErrors(instA.cdp, instAErrors, resA.stdout, resA.stderr);
    watchpoints.persistInstanceAErrors = errReportA;
    instA.cdp.close();
    if (instAErr) throw instAErr;

    assertCheck(
      checks,
      'R3.instanceA_clean_exit_and_zero_errors',
      resA.exitCode === 0 &&
        persistScoreBeforeClose > 0 &&
        errReportA.webviewRuntimeErrors.length === 0 &&
        errReportA.cdpConsoleErrors.length === 0 &&
        errReportA.cdpExceptions.length === 0 &&
        errReportA.extHostRelevantErrors.length === 0,
      { exitCode: resA.exitCode, persistScoreBeforeClose, errReportA }
    );
  }

  const stateDbPath = path.join(persistUserDataDir, 'User', 'globalStorage', 'state.vscdb');
  const stateDbExists = fs.existsSync(stateDbPath);
  const stateDbSize = stateDbExists ? fs.statSync(stateDbPath).size : 0;
  assertCheck(
    checks,
    'R3.state_vscdb_flushed_to_disk',
    stateDbExists && stateDbSize > 0,
    { stateDbPath, stateDbExists, stateDbSize }
  );

  // Reopen fresh EDH Instance B with the EXACT same persistUserDataDir
  await sleep(600);
  const portB = await getFreePort();
  const instB = await launchPlainEdhInstance(vscodeExe, persistUserDataDir, persistExtDir, portB);
  const instBErrors: Array<{ kind: string; message: string; stack?: string }> = [];

  let instBErr: unknown = null;
  try {
    const { cdp, workbenchSid } = instB;
    console.log('[instB] Running Typing Aim: Open Arena...');
    await runCommandPalette(cdp, workbenchSid, 'Typing Aim: Open Arena');
    const webviewB = await cdp.findActiveWebviewFrameSession(25000);
    await waitForSelector(cdp, webviewB, '.dashboard-root');
    await sleep(350);

    const persistHomeAfterReopen = await cdp.evaluate(
      webviewB.sessionId,
      `(() => ({
        level: (document.querySelector('.level-pill')?.textContent || '').trim(),
        profileSub: (document.querySelector('.profile-sub')?.textContent || '').trim(),
        miniStats: Array.from(document.querySelectorAll('.mini-stat-box')).map((b) => ({
          label: (b.querySelector('.hud-label')?.textContent || '').trim(),
          value: (b.querySelector('.hud-value')?.textContent || '').trim(),
        })),
        recentCount: document.querySelectorAll('.recent-list .recent-item').length,
        recentFirst: (document.querySelector('.recent-list .recent-item')?.textContent || '').trim(),
      }))()`,
      webviewB.contextId
    );

    assertCheck(
      checks,
      'R3.persistence_across_close_and_reopen',
      persistScoreBeforeClose > 0 &&
        JSON.stringify(persistHomeAfterReopen) === JSON.stringify(persistHomeBeforeClose),
      { persistHomeBeforeClose, persistHomeAfterReopen }
    );

    const summaryB1 = await cdp.evaluate<{ errors: Array<{ kind: string; message: string }> }>(
      webviewB.sessionId,
      `window.__edhtest.getSummary()`,
      webviewB.contextId
    );
    instBErrors.push(...summaryB1.errors);

    // Also test Typing Aim: Quick Play when bestScore > 0 (Watchpoint #3)
    await runCommandPalette(cdp, workbenchSid, 'View: Close Editor').catch(() => undefined);
    await sleep(400);
    await runCommandPalette(cdp, workbenchSid, 'Typing Aim: Quick Play');
    const webviewB2 = await cdp.findActiveWebviewFrameSession(25000);
    await waitForSelector(cdp, webviewB2, '.arena-canvas');
    await sleep(300);

    const qpWithRecords = await cdp.evaluate<{
      distinctCanvasCount: number;
      errors: Array<{ kind: string; message: string }>;
    }>(
      webviewB2.sessionId,
      `({
        distinctCanvasCount: window.__edhtest.getSummary().distinctCanvasCount,
        errors: window.__edhtest.getSummary().errors,
      })`,
      webviewB2.contextId
    );
    instBErrors.push(...qpWithRecords.errors);
    watchpoints.quickPlayWithExistingRecords = qpWithRecords;

    console.log('[instB] Closing editor & exiting cleanly...');
    await runCommandPalette(cdp, workbenchSid, 'View: Close Editor').catch(() => undefined);
    await sleep(400);
    await runCommandPalette(cdp, workbenchSid, 'File: Exit').catch(() => cdp.send('Browser.close'));
  } catch (err) {
    instBErr = err;
    console.error('[instB] Error in try block:', err);
    await instB.cdp.send('Browser.close').catch(() => undefined);
  } finally {
    const resB = await waitForPlainEdhExit(instB);
    const errReportB = summarizeConsoleAndErrors(instB.cdp, instBErrors, resB.stdout, resB.stderr);
    watchpoints.persistInstanceBErrors = errReportB;
    instB.cdp.close();
    if (instBErr) throw instBErr;

    assertCheck(
      checks,
      'R1_R4.instanceB_zero_errors',
      resB.exitCode === 0 &&
        errReportB.webviewRuntimeErrors.length === 0 &&
        errReportB.cdpConsoleErrors.length === 0 &&
        errReportB.cdpExceptions.length === 0 &&
        errReportB.extHostRelevantErrors.length === 0,
      errReportB
    );
  }

  const report = {
    runId,
    timestamp: new Date().toISOString(),
    userDataDir,
    checks,
    metrics,
    watchpoints,
  };
  const reportPath = path.join(runDir, 'edh_verification_report.json');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');
  console.log(`\n=== ALL LIVE EDH CHECKS PASSED ===\nReport saved to: ${reportPath}`);
}

void main().catch((err) => {
  console.error('Live EDH verification failed:', err);
  process.exit(1);
});
