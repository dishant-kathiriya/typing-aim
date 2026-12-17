import * as assert from 'node:assert';
import * as http from 'node:http';
import * as vscode from 'vscode';
import type { StorageService } from '../../../src/extension/storage/StorageService';

interface ControlTask {
  id: string;
  action: 'execCommand' | 'getStorage' | 'getCommands' | 'done';
  command?: string;
  args?: unknown[];
}

function requestJson<T>(
  baseUrl: string,
  method: 'GET' | 'POST',
  path: string,
  body?: unknown
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const target = new URL(path, baseUrl);
    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    const req = http.request(
      {
        hostname: target.hostname,
        port: Number(target.port),
        path: `${target.pathname}${target.search}`,
        method,
        headers: payload
          ? {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(payload),
            }
          : undefined,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          if ((res.statusCode ?? 500) >= 400) {
            reject(new Error(`Control HTTP ${res.statusCode}: ${text}`));
            return;
          }
          try {
            resolve(JSON.parse(text) as T);
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on('error', reject);
    if (payload) {
      req.write(payload);
    }
    req.end();
  });
}

suite('Typing Aim Live EDH Driver', () => {
  test('Serves Extension Host commands and storage checks to CDP coordinator', async function () {
    this.timeout(240000);

    const ctrlUrl = process.env.TYPING_AIM_EDH_CTRL_URL;
    assert.ok(ctrlUrl, 'TYPING_AIM_EDH_CTRL_URL must be provided');

    const ext = vscode.extensions.getExtension('dishant-kathiriya.typing-aim');
    assert.ok(ext, 'dishant-kathiriya.typing-aim must be discoverable');

    const api = (await ext.activate()) as {
      storage: StorageService;
      globalState: vscode.Memento;
    };
    assert.ok(ext.isActive, 'Extension must activate');
    assert.ok(api?.storage, 'Extension API must expose storage');

    await requestJson(ctrlUrl, 'POST', '/ready', {
      pid: process.pid,
      phase: process.env.TYPING_AIM_EDH_PHASE ?? '1',
    });

    while (true) {
      const task = await requestJson<ControlTask | { action: 'idle' }>(ctrlUrl, 'GET', '/next');
      if (task.action === 'idle') {
        await new Promise((r) => setTimeout(r, 80));
        continue;
      }

      if (task.action === 'done') {
        await requestJson(ctrlUrl, 'POST', '/result', {
          id: task.id,
          ok: true,
        });
        break;
      }

      try {
        let data: unknown = null;
        if (task.action === 'execCommand' && task.command) {
          data = await vscode.commands.executeCommand(task.command, ...(task.args ?? []));
        } else if (task.action === 'getStorage') {
          data = api.storage.load();
        } else if (task.action === 'getCommands') {
          const all = await vscode.commands.getCommands(true);
          data = all.filter((c) => c.startsWith('typingAim.'));
        }
        await requestJson(ctrlUrl, 'POST', '/result', {
          id: task.id,
          ok: true,
          data,
        });
      } catch (err) {
        await requestJson(ctrlUrl, 'POST', '/result', {
          id: task.id,
          ok: false,
          error: err instanceof Error ? err.stack ?? err.message : String(err),
        });
      }
    }
  });
});
