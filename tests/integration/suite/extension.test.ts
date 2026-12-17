import * as assert from 'node:assert';
import * as vscode from 'vscode';
import { STORAGE_KEYS } from '../../../src/extension/storage/StorageKeys';
import { StorageService } from '../../../src/extension/storage/StorageService';
import { DEFAULT_USER_SETTINGS } from '../../../src/shared/types';

suite('Typing Aim VS Code Integration Suite', () => {
  test('Extension activates, registers commands, opens Webview, and persists to real globalState', async () => {
    const ext = vscode.extensions.getExtension('dishant-kathiriya.typing-aim');
    assert.ok(ext, 'Extension should be discoverable in Extension Development Host');

    const api = (await ext.activate()) as {
      storage: StorageService;
      globalState: vscode.Memento;
    };
    assert.ok(ext.isActive, 'Extension should be active');
    assert.ok(api?.storage, 'Extension activate() should expose StorageService');
    assert.ok(api?.globalState, 'Extension activate() should expose globalState Memento');

    const commands = await vscode.commands.getCommands(true);
    assert.ok(commands.includes('typingAim.openArena'), 'typingAim.openArena should be registered');
    assert.ok(commands.includes('typingAim.quickPlay'), 'typingAim.quickPlay should be registered');

    // Execute both commands to verify WebviewPanel creation & reveal without error
    await vscode.commands.executeCommand('typingAim.openArena');
    await vscode.commands.executeCommand('typingAim.quickPlay');

    // Test real VS Code globalState persistence & reload behavior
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
    assert.strictEqual(saved.data.records.byGame['typing-arena'].bestScore, 1234);
    assert.strictEqual(saved.data.settings.theme, 'cyber-violet');
    assert.strictEqual(saved.data.profile.totalGamesPlayed, 1);

    // Simulate extension host reload with a fresh StorageService reading real globalState
    const reloaded = new StorageService(api.globalState).load();
    assert.strictEqual(reloaded.schemaVersion, 3);
    assert.strictEqual(reloaded.records.byGame['typing-arena'].bestScore, 1234);
    assert.strictEqual(reloaded.settings.theme, 'cyber-violet');
    assert.ok(reloaded.achievements.some((a) => a.id === 'first-launch'));

    // Test v1 -> v3 migration and legacy key preservation in real globalState
    await api.globalState.update(STORAGE_KEYS.ROOT_V3, undefined);
    await api.globalState.update(STORAGE_KEYS.ROOT_V2, undefined);
    const v1Fixture = {
      schemaVersion: 1,
      settings: { wordPack: 'developer', soundEnabled: false },
      profile: { playerId: 'integ-v1', xp: 450, level: 3, totalGamesPlayed: 4 },
      records: { quickPlay: { bestScore: 2100, bestNetWpm: 68, gamesPlayed: 4, totalWordsDestroyed: 80 } },
      rewardedSessionIds: ['integ-v1-s1'],
    };
    await api.globalState.update(STORAGE_KEYS.LEGACY_V1, v1Fixture);

    const v1MigratedService = new StorageService(api.globalState);
    const v1Migrated = v1MigratedService.load();
    assert.strictEqual(v1Migrated.schemaVersion, 3);
    assert.strictEqual(v1Migrated.profile.xp, 450);
    assert.strictEqual(v1Migrated.settings.defaultContentCategory, 'prog-terminology');
    assert.strictEqual(v1Migrated.records.byGame['typing-arena'].bestScore, 2100);
    await v1MigratedService.saveSettings(v1Migrated.settings);
    assert.deepStrictEqual(api.globalState.get(STORAGE_KEYS.LEGACY_V1), v1Fixture);
    assert.ok(api.globalState.get(STORAGE_KEYS.ROOT_V3));

    // Test v2 -> v3 migration and legacy key preservation in real globalState
    await api.globalState.update(STORAGE_KEYS.ROOT_V3, undefined);
    await api.globalState.update(STORAGE_KEYS.LEGACY_V1, undefined);
    const v2Fixture = {
      schemaVersion: 2,
      settings: { wordPack: 'sentences', theme: 'solar-flare' },
      profile: { playerId: 'integ-v2', xp: 780, level: 5, totalGamesPlayed: 11 },
      records: { endless: { bestScore: 3300, bestNetWpm: 82, gamesPlayed: 11, totalWordsDestroyed: 150 } },
      rewardedSessionIds: ['integ-v2-s1'],
    };
    await api.globalState.update(STORAGE_KEYS.ROOT_V2, v2Fixture);

    const v2MigratedService = new StorageService(api.globalState);
    const v2Migrated = v2MigratedService.load();
    assert.strictEqual(v2Migrated.schemaVersion, 3);
    assert.strictEqual(v2Migrated.profile.xp, 780);
    assert.strictEqual(v2Migrated.settings.defaultContentCategory, 'pro-sentences');
    assert.strictEqual(v2Migrated.records.byGame['typing-arena'].bestScore, 3300);
    assert.ok(v2Migrated.achievements.some((a) => a.id === 'level-5'));
    await v2MigratedService.saveSettings(v2Migrated.settings);
    assert.deepStrictEqual(api.globalState.get(STORAGE_KEYS.ROOT_V2), v2Fixture);
    assert.ok(api.globalState.get(STORAGE_KEYS.ROOT_V3));

    // Clean up test state
    await api.globalState.update(STORAGE_KEYS.LEGACY_V1, undefined);
    await api.globalState.update(STORAGE_KEYS.ROOT_V2, undefined);
    await api.storage.resetScope('ALL');
  });
});
