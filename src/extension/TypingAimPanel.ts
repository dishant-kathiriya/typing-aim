import * as crypto from 'node:crypto';
import * as vscode from 'vscode';
import {
  isWebviewMessage,
  type ExtensionToWebviewMessage,
  type WebviewToExtensionMessage,
} from '../shared/protocol';
import type {
  AchievementUnlock,
  ContentCategory,
  ContentMasteryRecord,
  GameMode,
  PersonalRecords,
  PlayerProfile,
  SessionSummary,
  UserSettings,
} from '../shared/types';

export interface PanelHostDelegate {
  getInitialData(): {
    profile: PlayerProfile;
    settings: UserSettings;
    records: PersonalRecords;
    recentSessions: SessionSummary[];
    achievements?: AchievementUnlock[];
    contentMastery?: Record<ContentCategory, ContentMasteryRecord>;
  };
  onMessage(
    message: WebviewToExtensionMessage,
    reply: (msg: ExtensionToWebviewMessage) => void
  ): Promise<void> | void;
}

export class TypingAimPanel {
  public static readonly viewType = 'typingAim.arena';
  private static currentPanel: TypingAimPanel | undefined;

  private readonly panel: vscode.WebviewPanel;
  private readonly extensionUri: vscode.Uri;
  private readonly delegate: PanelHostDelegate;
  private readonly disposables: vscode.Disposable[] = [];
  private pendingInitialMode: GameMode | undefined;

  private constructor(
    panel: vscode.WebviewPanel,
    extensionUri: vscode.Uri,
    delegate: PanelHostDelegate,
    initialMode?: GameMode
  ) {
    this.panel = panel;
    this.extensionUri = extensionUri;
    this.delegate = delegate;
    this.pendingInitialMode = initialMode;

    this.panel.webview.html = this.getHtmlForWebview(this.panel.webview);

    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);

    this.panel.onDidChangeViewState(
      (event) => {
        this.postMessage({
          type: 'HOST_VISIBILITY',
          payload: {
            visible: event.webviewPanel.visible,
            active: event.webviewPanel.active,
          },
        });
      },
      null,
      this.disposables
    );

    this.panel.webview.onDidReceiveMessage(
      async (rawMessage: unknown) => {
        if (!isWebviewMessage(rawMessage)) {
          return;
        }

        if (rawMessage.type === 'READY' || rawMessage.type === 'LOAD_STATE') {
          const data = this.delegate.getInitialData();
          this.postMessage({
            type: 'INIT_STATE',
            payload: {
              initialMode: this.pendingInitialMode,
              profile: data.profile,
              settings: data.settings,
              records: data.records,
              recentSessions: data.recentSessions,
              achievements: data.achievements,
              contentMastery: data.contentMastery,
            },
          });
          this.pendingInitialMode = undefined;
          return;
        }

        await this.delegate.onMessage(rawMessage, (msg) => this.postMessage(msg));
      },
      null,
      this.disposables
    );
  }

  public static createOrShow(
    extensionUri: vscode.Uri,
    delegate: PanelHostDelegate,
    initialMode?: GameMode
  ): void {
    const column = vscode.ViewColumn.Active ?? vscode.ViewColumn.One;

    if (TypingAimPanel.currentPanel) {
      TypingAimPanel.currentPanel.panel.reveal(column);
      if (initialMode) {
        TypingAimPanel.currentPanel.postMessage({
          type: 'START_MODE',
          payload: { mode: initialMode },
        });
      }
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      TypingAimPanel.viewType,
      'Typing Aim',
      column,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [
          vscode.Uri.joinPath(extensionUri, 'dist', 'webview'),
          vscode.Uri.joinPath(extensionUri, 'assets'),
        ],
      }
    );

    TypingAimPanel.currentPanel = new TypingAimPanel(panel, extensionUri, delegate, initialMode);
  }

  public postMessage(message: ExtensionToWebviewMessage): void {
    void this.panel.webview.postMessage(message);
  }

  private getHtmlForWebview(webview: vscode.Webview): string {
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview', 'index.js')
    );
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview', 'index.css')
    );
    const racerAssetsUri = webview
      .asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'assets', 'racer'))
      .toString();
    const thumbnailsUri = webview
      .asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'assets', 'thumbnails'))
      .toString();

    const nonce = crypto.randomBytes(16).toString('hex');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'none'; img-src ${webview.cspSource} data: blob:; style-src ${webview.cspSource}; script-src 'nonce-${nonce}' 'wasm-unsafe-eval'; worker-src ${webview.cspSource} blob:; font-src ${webview.cspSource}; connect-src ${webview.cspSource} blob: data:;"
  />
  <link rel="stylesheet" href="${styleUri.toString()}" />
  <title>Typing Aim</title>
</head>
<body>
  <div id="root" data-racer-assets-uri="${racerAssetsUri}" data-thumbnails-uri="${thumbnailsUri}"></div>
  <script nonce="${nonce}" src="${scriptUri.toString()}"></script>
</body>
</html>`;
  }

  private dispose(): void {
    TypingAimPanel.currentPanel = undefined;
    this.panel.dispose();
    while (this.disposables.length > 0) {
      const disposable = this.disposables.pop();
      disposable?.dispose();
    }
  }
}
