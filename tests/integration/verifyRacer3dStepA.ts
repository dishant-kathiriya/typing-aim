import * as cp from 'node:child_process';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { downloadAndUnzipVSCode } from '@vscode/test-electron';
import { CdpClient, waitForCdpEndpoint, type AttachedTargetInfo } from './cdpClient';

const SCREENSHOT_PATH =
  'C:\\Users\\Dishant\\.gemini\\antigravity\\brain\\65098739-5ced-420c-87b9-5f9b2a362c3e\\racer_3d_step_a.png';

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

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
  for (let i = 0; i < 40; i++) {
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
  for (let i = 0; i < 40; i++) {
    const row = await cdp.evaluate<string>(
      workbenchSid,
      `(document.querySelector('.quick-input-list .monaco-list-row')?.textContent || '').trim()`
    );
    if (row.toLowerCase().includes(commandTitle.toLowerCase())) {
      matched = true;
      break;
    }
    await sleep(80);
  }
  if (!matched) {
    throw new Error(`Command Palette did not match "${commandTitle}"`);
  }
  await sleep(100);
  await cdp.dispatchKey(workbenchSid, 'Enter');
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

async function main(): Promise<void> {
  delete process.env.ELECTRON_RUN_AS_NODE;

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'typing-aim-racer3d-'));
  const userDataDir = path.join(tmpRoot, 'user-data');
  const extensionsDir = path.join(tmpRoot, 'extensions');
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.mkdirSync(extensionsDir, { recursive: true });

  const cachedCodeExe = path.resolve(
    process.cwd(),
    '.vscode-test/vscode-win32-x64-archive-1.151.0/Code.exe'
  );
  const vscodeExe = fs.existsSync(cachedCodeExe)
    ? cachedCodeExe
    : await downloadAndUnzipVSCode('1.151.0');

  const cdpPort = await getFreePort();
  const extensionDevelopmentPath = process.cwd();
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

  const child = cp.spawn(vscodeExe, args, { env: { ...process.env } });
  const version = await waitForCdpEndpoint(cdpPort, 30000);
  const cdp = await CdpClient.connect(version.webSocketDebuggerUrl);

  const spyScript = `(() => {
    if (window.__racerSpy) return;
    const errors = [];
    window.addEventListener('error', (e) => errors.push(String(e.message || 'error')));
    window.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason || 'rejection')));
    window.__racerSpy = { errors };
  })();`;
  await cdp.enableAutoAttachWithWebviewSpy(spyScript);

  try {
    let workbenchSid = '';
    for (let i = 0; i < 60; i++) {
      const targetsRes = await cdp
        .send<{ targetInfos?: Array<{ targetId: string; type: string }> }>('Target.getTargets')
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
      throw new Error('Workbench session not found');
    }
    await sleep(1500);

    await runCommandPalette(cdp, workbenchSid, 'Typing Aim: Open Arena');
    const webview = await cdp.findActiveWebviewFrameSession(25000);
    await waitForSelector(cdp, webview, '.dashboard-root');
    await sleep(400);

    // Open Games (G) -> click Quick Play on Typing Racer card
    const openedGames = await cdp.evaluate<boolean>(
      webview.sessionId,
      `(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const gBtn = btns.find((b) => (b.textContent || '').includes('Games (G)'));
        if (gBtn) {
          gBtn.click();
          return true;
        }
        return false;
      })()`,
      webview.contextId
    );
    if (!openedGames) {
      throw new Error('Could not find Games (G) button on HomePage');
    }
    await sleep(300);

    const launchedRacer = await cdp.evaluate<boolean>(
      webview.sessionId,
      `(() => {
        const cards = Array.from(document.querySelectorAll('.showcase-card'));
        const racerCard = cards.find(
          (el) =>
            (el.textContent || '').includes('Typing Racer') &&
            Array.from(el.querySelectorAll('button')).some((b) => (b.textContent || '').includes('Quick Play'))
        );
        if (!racerCard) return false;
        const quickBtn = Array.from(racerCard.querySelectorAll('button')).find((b) =>
          (b.textContent || '').includes('Quick Play')
        );
        if (!quickBtn) return false;
        quickBtn.click();
        return true;
      })()`,
      webview.contextId
    );
    if (!launchedRacer) {
      throw new Error('Could not find Typing Racer Quick Play button on GameSelectionPage');
    }

    await waitForSelector(cdp, webview, '.arena-canvas');
    await waitForSelector(cdp, webview, '.racer-3d-canvas');

    // Wait 3.5s for GLB + HDRI + textures to load and render
    await sleep(3500);

    // Ensure running (unpause if blurred)
    const isPaused = await cdp.evaluate<boolean>(
      webview.sessionId,
      `Boolean(document.querySelector('.arena-overlay'))`,
      webview.contextId
    );
    if (isPaused) {
      await cdp.evaluate(
        webview.sessionId,
        `(() => {
          const btns = Array.from(document.querySelectorAll('button'));
          const res = btns.find((b) => (b.textContent || '').includes('Resume'));
          if (res) res.click();
        })()`,
        webview.contextId
      );
      await sleep(500);
    }

    // Measure FPS over 1.5s via requestAnimationFrame
    const fpsResult = await cdp.evaluate<{ fps: number; frames: number; has3dCanvas: boolean; width: number; height: number; errors: string[] }>(
      webview.sessionId,
      `new Promise((resolve) => {
        const c3d = document.querySelector('.racer-3d-canvas');
        let frames = 0;
        const start = performance.now();
        function tick(now) {
          frames++;
          if (now - start >= 1500) {
            const fps = Math.round((frames * 1000) / (now - start));
            resolve({
              fps,
              frames,
              has3dCanvas: Boolean(c3d),
              width: c3d ? c3d.width : 0,
              height: c3d ? c3d.height : 0,
              errors: window.__racerSpy ? window.__racerSpy.errors : [],
            });
            return;
          }
          requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      })`,
      webview.contextId
    );

    // Capture screenshot of the full VS Code window showing Typing Racer 3D
    const shot = await cdp.send<{ data: string }>(
      'Page.captureScreenshot',
      { format: 'png' },
      workbenchSid
    );
    fs.mkdirSync(path.dirname(SCREENSHOT_PATH), { recursive: true });
    fs.writeFileSync(SCREENSHOT_PATH, Buffer.from(shot.data, 'base64'));

    const webviewConsoleErrors = cdp.consoleEntries.filter(
      (e) => e.type === 'error' && !e.targetUrl.startsWith('vscode-file://')
    );
    const webviewExceptions = cdp.exceptionEntries.filter(
      (e) => !e.targetUrl.startsWith('vscode-file://')
    );

    console.log('=== Typing Racer 3D Step A Live Verification ===');
    console.log('FPS Result:', JSON.stringify(fpsResult));
    console.log('Webview Console Errors:', JSON.stringify(webviewConsoleErrors));
    console.log('Webview Exceptions:', JSON.stringify(webviewExceptions));
    console.log('Screenshot saved:', SCREENSHOT_PATH);

    await runCommandPalette(cdp, workbenchSid, 'File: Exit').catch(() =>
      cdp.send('Browser.close').catch(() => undefined)
    );
  } finally {
    cdp.close();
    child.kill();
    try {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    } catch {
      // ignore cleanup lock
    }
  }
}

void main().catch((err) => {
  console.error('verifyRacer3dStepA failed:', err);
  process.exit(1);
});
