import * as assert from 'node:assert';
import * as vscode from 'vscode';
import { DEFAULT_USER_SETTINGS } from '../../../src/shared/types';
import type { StorageService } from '../../../src/extension/storage/StorageService';

suite('Typing Aim VS Code Integration Suite', () => {
  test('Extension activates, registers commands, opens Webview, and persists to real globalState', async () => {
    const ext = vscode.extensions.getExtension('your-publisher-id.typing-aim');
    assert.ok(ext, 'Extension should be discoverable in Extension Development Host');

    const api = (await ext.activate()) as { storage: StorageService };
    assert.ok(ext.isActive, 'Extension should be active');
    assert.ok(api?.storage, 'Extension activate() should expose StorageService');

    const commands = await vscode.commands.getCommands(true);
    assert.ok(commands.includes('typingAim.openArena'), 'typingAim.openArena should be registered');
    assert.ok(commands.includes('typingAim.quickPlay'), 'typingAim.quickPlay should be registered');

    // Execute both commands to verify WebviewPanel creation & reveal without error
    await vscode.commands.executeCommand('typingAim.openArena');
    await vscode.commands.executeCommand('typingAim.quickPlay');

    // Test real VS Code globalState persistence
    await api.storage.resetScope('ALL');
    await api.storage.saveSettings({
      ...DEFAULT_USER_SETTINGS,
      soundEnabled: false,
      theme: 'cyber-violet',
    });

    const saved = await api.storage.saveSession({
      sessionId: 'integration-test-1',
      mode: 'QUICK_PLAY',
      outcome: 'COMPLETED',
      score: 1234,
      netWpm: 75,
      rawWpm: 78,
      netCpm: 375,
      accuracy: 97.5,
      maxCombo: 16,
      wordsDestroyed: 24,
      targetsMissed: 0,
      mistakes: 2,
      avgReactionMs: 280,
      durationSec: 90,
      timestamp: Date.now(),
    });

    assert.strictEqual(saved.data.records.quickPlay.bestScore, 1234);
    assert.strictEqual(saved.data.settings.theme, 'cyber-violet');
    assert.strictEqual(saved.data.profile.totalGamesPlayed, 1);

    // Clean up test state
    await api.storage.resetScope('ALL');
  });
});
