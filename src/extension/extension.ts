import * as vscode from 'vscode';
import { StorageService } from './storage/StorageService';
import { TypingAimPanel, type PanelHostDelegate } from './TypingAimPanel';

export function activate(
  context: vscode.ExtensionContext
): { storage: StorageService; globalState: vscode.Memento } {
  const storage = new StorageService(context.globalState);

  const delegate: PanelHostDelegate = {
    getInitialData: () => {
      const data = storage.load();
      return {
        profile: data.profile,
        settings: data.settings,
        records: data.records,
        recentSessions: data.recentSessions,
        achievements: data.achievements,
        contentMastery: data.contentMastery,
      };
    },
    onMessage: async (message, reply) => {
      switch (message.type) {
        case 'UPDATE_SETTINGS':
        case 'SAVE_SETTINGS': {
          const updated = await storage.saveSettings(message.payload);
          reply({
            type: 'STATE_SYNC',
            payload: {
              profile: updated.profile,
              settings: updated.settings,
              records: updated.records,
              recentSessions: updated.recentSessions,
              achievements: updated.achievements,
              contentMastery: updated.contentMastery,
            },
          });
          break;
        }
        case 'SAVE_SESSION': {
          const saved = await storage.saveSession(message.payload);
          reply({
            type: 'STATE_SYNC',
            payload: {
              profile: saved.data.profile,
              settings: saved.data.settings,
              records: saved.data.records,
              recentSessions: saved.data.recentSessions,
              newRecords: saved.newRecords,
              xpReward: saved.xpReward,
              achievements: saved.data.achievements,
              newAchievements: saved.newAchievements,
              contentMastery: saved.data.contentMastery,
            },
          });
          break;
        }
        case 'RESET_RECORDS': {
          const scope = message.payload?.scope ?? 'RECORDS';
          const reset = await storage.resetScope(scope);
          reply({
            type: 'STATE_SYNC',
            payload: {
              profile: reset.profile,
              settings: reset.settings,
              records: reset.records,
              recentSessions: reset.recentSessions,
              achievements: reset.achievements,
              contentMastery: reset.contentMastery,
            },
          });
          break;
        }
        case 'EXPORT_DATA': {
          const json = storage.exportData();
          const dateTag = new Date().toISOString().slice(0, 10);
          reply({
            type: 'EXPORT_READY',
            payload: {
              filename: `typing-aim-progress-${dateTag}.json`,
              json,
            },
          });
          break;
        }
        case 'OPEN_EXTERNAL_URL': {
          void vscode.env.openExternal(vscode.Uri.parse(message.payload.url));
          break;
        }
        default:
          break;
      }
    },
  };

  const openArenaCmd = vscode.commands.registerCommand('typingAim.openArena', () => {
    TypingAimPanel.createOrShow(context.extensionUri, delegate);
  });

  const quickPlayCmd = vscode.commands.registerCommand('typingAim.quickPlay', () => {
    TypingAimPanel.createOrShow(context.extensionUri, delegate, 'QUICK_PLAY');
  });

  const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.command = 'typingAim.openArena';
  statusBarItem.text = '$(target) Typing Aim';
  statusBarItem.tooltip = 'Open Typing Aim Arcade';
  statusBarItem.show();

  context.subscriptions.push(openArenaCmd, quickPlayCmd, statusBarItem);
  return { storage, globalState: context.globalState };
}

export function deactivate(): void {
  // Panel and command disposables are cleaned up via context.subscriptions.
}
