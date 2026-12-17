import * as http from 'node:http';

export interface LocalWebSocketMessageEvent {
  data: string | ArrayBuffer | Buffer;
}

export interface LocalWebSocketCloseEvent {
  code: number;
  reason: string;
}

export interface LocalWebSocket {
  readyState: number;
  onopen: (() => void) | null;
  onmessage: ((event: LocalWebSocketMessageEvent) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclose: ((event: LocalWebSocketCloseEvent) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export interface LocalWebSocketConstructor {
  new (url: string): LocalWebSocket;
  readonly OPEN: number;
}

function getWebSocketConstructor(): LocalWebSocketConstructor {
  const ctor = (globalThis as unknown as { WebSocket?: LocalWebSocketConstructor }).WebSocket;
  if (!ctor) {
    throw new Error('Global WebSocket is unavailable in this Node runtime.');
  }
  return ctor;
}

export function httpGetJson<T>(url: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const req = http.get(url, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        if ((res.statusCode ?? 500) >= 400) {
          reject(new Error(`HTTP ${res.statusCode} from ${url}: ${body}`));
          return;
        }
        try {
          resolve(JSON.parse(body) as T);
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('error', reject);
  });
}

export async function waitForCdpEndpoint(
  port: number,
  timeoutMs = 30000
): Promise<{ webSocketDebuggerUrl: string; Browser?: string }> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      const info = await httpGetJson<{ webSocketDebuggerUrl?: string; Browser?: string }>(
        `http://127.0.0.1:${port}/json/version`
      );
      if (info.webSocketDebuggerUrl) {
        return { webSocketDebuggerUrl: info.webSocketDebuggerUrl, Browser: info.Browser };
      }
    } catch (err) {
      lastError = err;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(
    `Timed out waiting for CDP endpoint on port ${port}: ${String(lastError ?? 'no response')}`
  );
}

export interface AttachedTargetInfo {
  sessionId: string;
  targetId: string;
  type: string;
  title: string;
  url: string;
  contextId?: number;
}

export interface ExecutionContextInfo {
  id: number;
  sessionId: string;
  origin: string;
  name: string;
  frameId?: string;
  isDefault: boolean;
}

export interface CapturedConsoleEntry {
  ts: number;
  sessionId: string;
  targetType: string;
  targetUrl: string;
  type: string;
  text: string;
}

export interface CapturedExceptionEntry {
  ts: number;
  sessionId: string;
  targetType: string;
  targetUrl: string;
  text: string;
  description?: string;
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

type EventListener = (params: Record<string, unknown>, sessionId?: string) => void;

export class CdpClient {
  private readonly ws: LocalWebSocket;
  private nextId = 1;
  private readonly pending = new Map<number, PendingRequest>();
  private readonly listeners = new Map<string, Set<EventListener>>();
  public readonly sessions = new Map<string, AttachedTargetInfo>();
  public readonly executionContexts = new Map<string, ExecutionContextInfo[]>();
  private readonly knownTargetIds = new Set<string>();
  public readonly consoleEntries: CapturedConsoleEntry[] = [];
  public readonly exceptionEntries: CapturedExceptionEntry[] = [];
  public readonly detachedTargetIds: string[] = [];
  private closed = false;

  private constructor(ws: LocalWebSocket) {
    this.ws = ws;
    this.ws.onmessage = (event) => {
      const text =
        typeof event.data === 'string'
          ? event.data
          : Buffer.isBuffer(event.data)
            ? event.data.toString('utf8')
            : Buffer.from(event.data).toString('utf8');
      this.handleRawMessage(text);
    };
    this.ws.onclose = () => {
      this.closed = true;
      for (const [id, req] of this.pending.entries()) {
        clearTimeout(req.timer);
        req.reject(new Error(`CDP WebSocket closed before response to id=${id}`));
      }
      this.pending.clear();
    };
  }

  public static connect(wsUrl: string): Promise<CdpClient> {
    const WsCtor = getWebSocketConstructor();
    return new Promise<CdpClient>((resolve, reject) => {
      const ws = new WsCtor(wsUrl);
      const client = new CdpClient(ws);
      ws.onopen = () => resolve(client);
      ws.onerror = (err) => reject(new Error(`CDP WebSocket error: ${String(err)}`));
    });
  }

  public on(method: string, listener: EventListener): () => void {
    let set = this.listeners.get(method);
    if (!set) {
      set = new Set();
      this.listeners.set(method, set);
    }
    set.add(listener);
    return () => set?.delete(listener);
  }

  public send<T = Record<string, unknown>>(
    method: string,
    params: Record<string, unknown> = {},
    sessionId?: string,
    timeoutMs = 15000
  ): Promise<T> {
    if (this.closed) {
      return Promise.reject(new Error(`CDP client is closed (cannot send ${method})`));
    }
    const id = this.nextId++;
    const payload: Record<string, unknown> = { id, method, params };
    if (sessionId) {
      payload.sessionId = sessionId;
    }

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP command timed out (${timeoutMs}ms): ${method}`));
      }, timeoutMs);

      this.pending.set(id, {
        resolve: (val) => resolve(val as T),
        reject,
        timer,
      });
      this.ws.send(JSON.stringify(payload));
    });
  }

  public async enableAutoAttachWithWebviewSpy(preloadScript: string): Promise<void> {
    this.on('Target.attachedToTarget', (params) => {
      const sessionId = String(params.sessionId ?? '');
      const waitingForDebugger = Boolean(params.waitingForDebugger);
      const targetInfo = (params.targetInfo ?? {}) as {
        targetId?: string;
        type?: string;
        title?: string;
        url?: string;
      };
      const info: AttachedTargetInfo = {
        sessionId,
        targetId: String(targetInfo.targetId ?? ''),
        type: String(targetInfo.type ?? ''),
        title: String(targetInfo.title ?? ''),
        url: String(targetInfo.url ?? ''),
      };
      this.sessions.set(sessionId, info);
      this.knownTargetIds.add(info.targetId);
      void this.initializeAttachedSession(info, waitingForDebugger, preloadScript);
    });

    this.on('Runtime.executionContextCreated', (params, sessionId) => {
      const sid = sessionId ?? '';
      const ctx = (params.context ?? {}) as {
        id?: number;
        origin?: string;
        name?: string;
        auxData?: { frameId?: string; isDefault?: boolean };
      };
      if (typeof ctx.id !== 'number') return;
      const list = this.executionContexts.get(sid) ?? [];
      list.push({
        id: ctx.id,
        sessionId: sid,
        origin: String(ctx.origin ?? ''),
        name: String(ctx.name ?? ''),
        frameId: ctx.auxData?.frameId,
        isDefault: Boolean(ctx.auxData?.isDefault),
      });
      this.executionContexts.set(sid, list);
    });

    this.on('Runtime.executionContextDestroyed', (params, sessionId) => {
      const sid = sessionId ?? '';
      const ctxId = Number(params.executionContextId ?? -1);
      const list = this.executionContexts.get(sid);
      if (list) {
        this.executionContexts.set(
          sid,
          list.filter((c) => c.id !== ctxId)
        );
      }
    });

    this.on('Runtime.executionContextsCleared', (_params, sessionId) => {
      const sid = sessionId ?? '';
      this.executionContexts.delete(sid);
    });

    this.on('Target.targetInfoChanged', (params) => {
      const targetInfo = (params.targetInfo ?? {}) as {
        targetId?: string;
        type?: string;
        title?: string;
        url?: string;
      };
      const targetId = String(targetInfo.targetId ?? '');
      for (const session of this.sessions.values()) {
        if (session.targetId === targetId) {
          session.type = String(targetInfo.type ?? session.type);
          session.title = String(targetInfo.title ?? session.title);
          session.url = String(targetInfo.url ?? session.url);
        }
      }
    });

    this.on('Target.targetCreated', (params) => {
      const targetInfo = (params.targetInfo ?? {}) as {
        targetId?: string;
        type?: string;
        url?: string;
        attached?: boolean;
      };
      const targetId = String(targetInfo.targetId ?? '');
      const type = String(targetInfo.type ?? '');
      if (
        !this.knownTargetIds.has(targetId) &&
        !targetInfo.attached &&
        (type === 'page' || type === 'iframe' || type === 'webview')
      ) {
        this.knownTargetIds.add(targetId);
        void this.send('Target.attachToTarget', { targetId, flatten: true }).catch(() => undefined);
      }
    });

    this.on('Target.detachedFromTarget', (params) => {
      const sessionId = String(params.sessionId ?? '');
      const existing = this.sessions.get(sessionId);
      if (existing) {
        this.detachedTargetIds.push(existing.targetId);
        this.sessions.delete(sessionId);
        this.executionContexts.delete(sessionId);
      }
    });

    this.on('Runtime.consoleAPICalled', (params, sessionId) => {
      const sid = sessionId ?? '';
      const info = this.sessions.get(sid);
      const args = Array.isArray(params.args) ? params.args : [];
      const text = args
        .map((a: { value?: unknown; description?: string; type?: string }) =>
          a.value !== undefined ? String(a.value) : (a.description ?? a.type ?? '')
        )
        .join(' ');
      this.consoleEntries.push({
        ts: Date.now(),
        sessionId: sid,
        targetType: info?.type ?? 'unknown',
        targetUrl: info?.url ?? '',
        type: String(params.type ?? 'log'),
        text,
      });
    });

    this.on('Runtime.exceptionThrown', (params, sessionId) => {
      const sid = sessionId ?? '';
      const info = this.sessions.get(sid);
      const details = (params.exceptionDetails ?? {}) as {
        text?: string;
        exception?: { description?: string };
      };
      this.exceptionEntries.push({
        ts: Date.now(),
        sessionId: sid,
        targetType: info?.type ?? 'unknown',
        targetUrl: info?.url ?? '',
        text: String(details.text ?? 'Uncaught exception'),
        description: details.exception?.description,
      });
    });

    await this.send('Target.setDiscoverTargets', { discover: true });
    await this.send('Target.setAutoAttach', {
      autoAttach: true,
      waitForDebuggerOnStart: true,
      flatten: true,
    });
  }

  private async initializeAttachedSession(
    info: AttachedTargetInfo,
    waitingForDebugger: boolean,
    preloadScript: string
  ): Promise<void> {
    try {
      await this.send('Runtime.enable', {}, info.sessionId).catch(() => undefined);
      await this.send('Log.enable', {}, info.sessionId).catch(() => undefined);

      if (info.type === 'page' || info.type === 'iframe' || info.type === 'webview') {
        await this.send(
          'Target.setAutoAttach',
          {
            autoAttach: true,
            waitForDebuggerOnStart: true,
            flatten: true,
          },
          info.sessionId
        ).catch(() => undefined);

        if (!info.url.startsWith('vscode-file://')) {
          await this.send('Page.enable', {}, info.sessionId).catch(() => undefined);
          await this.send(
            'Page.addScriptToEvaluateOnNewDocument',
            { source: preloadScript },
            info.sessionId
          ).catch(() => undefined);
        }
      }
    } finally {
      if (waitingForDebugger) {
        await this.send('Runtime.runIfWaitingForDebugger', {}, info.sessionId).catch(
          () => undefined
        );
      }
    }
  }

  public async evaluate<T>(
    sessionId: string,
    expression: string,
    contextId?: number
  ): Promise<T> {
    const params: Record<string, unknown> = {
      expression,
      returnByValue: true,
      awaitPromise: true,
    };
    if (typeof contextId === 'number') {
      params.contextId = contextId;
    }
    const res = await this.send<{
      result?: { value?: T; description?: string; type?: string };
      exceptionDetails?: { text?: string; exception?: { description?: string } };
    }>('Runtime.evaluate', params, sessionId);
    if (res.exceptionDetails) {
      throw new Error(
        `Runtime.evaluate exception: ${res.exceptionDetails.exception?.description ?? res.exceptionDetails.text ?? 'unknown'}`
      );
    }
    return res.result?.value as T;
  }

  public findWorkbenchPageSession(): AttachedTargetInfo | null {
    for (const info of this.sessions.values()) {
      if (info.type === 'page' && info.url.includes('workbench')) {
        return info;
      }
    }
    for (const info of this.sessions.values()) {
      if (info.type === 'page') {
        return info;
      }
    }
    return null;
  }

  public async findActiveWebviewFrameSession(timeoutMs = 20000): Promise<AttachedTargetInfo> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      for (const info of this.sessions.values()) {
        if (!info.url.startsWith('vscode-webview://') || info.type === 'service_worker') {
          continue;
        }
        const contexts = (this.executionContexts.get(info.sessionId) ?? []).filter(
          (c) => c.isDefault
        );
        const contextIds: Array<number | undefined> =
          contexts.length > 0 ? contexts.map((c) => c.id) : [undefined];

        for (const ctxId of contextIds) {
          try {
            const isInner = await this.evaluate<boolean>(
              info.sessionId,
              `Boolean(document && document.getElementById('root') && document.querySelector('script[src*="index.js"]'))`,
              ctxId
            );
            if (isInner) {
              return { ...info, contextId: ctxId };
            }
          } catch {
            // Target or context might still be navigating
          }
        }
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    const snapshot = Array.from(this.sessions.values()).map((s) => ({
      type: s.type,
      url: s.url,
      contexts: (this.executionContexts.get(s.sessionId) ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        isDefault: c.isDefault,
      })),
    }));
    throw new Error(
      `Timed out waiting for Typing Aim inner #active-frame webview session. Attached targets: ${JSON.stringify(snapshot)}`
    );
  }

  public async dispatchMouseClick(sessionId: string, x: number, y: number): Promise<void> {
    await this.send(
      'Input.dispatchMouseEvent',
      {
        type: 'mouseMoved',
        x,
        y,
        button: 'none',
      },
      sessionId
    );
    await this.send(
      'Input.dispatchMouseEvent',
      {
        type: 'mousePressed',
        x,
        y,
        button: 'left',
        clickCount: 1,
      },
      sessionId
    );
    await this.send(
      'Input.dispatchMouseEvent',
      {
        type: 'mouseReleased',
        x,
        y,
        button: 'left',
        clickCount: 1,
      },
      sessionId
    );
  }

  public async dispatchKey(sessionId: string, key: string): Promise<void> {
    const specialMap: Record<string, { code: string; vk: number }> = {
      Escape: { code: 'Escape', vk: 27 },
      Backspace: { code: 'Backspace', vk: 8 },
      Enter: { code: 'Enter', vk: 13 },
      F1: { code: 'F1', vk: 112 },
    };
    const special = specialMap[key];
    if (special) {
      await this.send(
        'Input.dispatchKeyEvent',
        {
          type: 'rawKeyDown',
          key,
          code: special.code,
          windowsVirtualKeyCode: special.vk,
          nativeVirtualKeyCode: special.vk,
        },
        sessionId
      );
      await this.send(
        'Input.dispatchKeyEvent',
        {
          type: 'keyUp',
          key,
          code: special.code,
          windowsVirtualKeyCode: special.vk,
          nativeVirtualKeyCode: special.vk,
        },
        sessionId
      );
      return;
    }

    const vk = key.toUpperCase().charCodeAt(0);
    const isAlpha = /^[a-zA-Z]$/.test(key);
    const isDigit = /^[0-9]$/.test(key);
    const code = isAlpha
      ? `Key${key.toUpperCase()}`
      : isDigit
        ? `Digit${key}`
        : key === ' '
          ? 'Space'
          : undefined;
    const modifiers = /^[A-Z]$/.test(key) ? 8 : 0;

    await this.send(
      'Input.dispatchKeyEvent',
      {
        type: 'keyDown',
        key,
        text: key,
        unmodifiedText: key.toLowerCase(),
        code,
        modifiers,
        windowsVirtualKeyCode: vk,
        nativeVirtualKeyCode: vk,
      },
      sessionId
    );
    await this.send(
      'Input.dispatchKeyEvent',
      {
        type: 'keyUp',
        key,
        code,
        modifiers,
        windowsVirtualKeyCode: vk,
        nativeVirtualKeyCode: vk,
      },
      sessionId
    );
  }

  public close(): void {
    this.closed = true;
    this.ws.close();
  }

  private handleRawMessage(raw: string): void {
    let msg: {
      id?: number;
      method?: string;
      params?: Record<string, unknown>;
      sessionId?: string;
      result?: unknown;
      error?: { code?: number; message?: string };
    };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    if (typeof msg.id === 'number') {
      const req = this.pending.get(msg.id);
      if (req) {
        this.pending.delete(msg.id);
        clearTimeout(req.timer);
        if (msg.error) {
          req.reject(new Error(`CDP error ${msg.error.code ?? ''}: ${msg.error.message ?? 'unknown'}`));
        } else {
          req.resolve(msg.result);
        }
      }
      return;
    }

    if (msg.method) {
      const listeners = this.listeners.get(msg.method);
      if (listeners) {
        const params = msg.params ?? {};
        for (const listener of listeners) {
          try {
            listener(params, msg.sessionId);
          } catch {
            // Keep CDP dispatch loop resilient
          }
        }
      }
    }
  }
}
