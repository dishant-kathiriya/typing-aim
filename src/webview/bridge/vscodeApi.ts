import type { ExtensionToWebviewMessage, WebviewToExtensionMessage } from '../../shared/protocol';

interface VsCodeApi {
  postMessage(message: unknown): void;
  getState<T>(): T | undefined;
  setState<T>(state: T): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

class ExtensionBridge {
  private readonly api: VsCodeApi | null;

  constructor() {
    this.api = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : null;
  }

  public postMessage(message: WebviewToExtensionMessage): void {
    this.api?.postMessage(message);
  }

  public onMessage(handler: (message: ExtensionToWebviewMessage) => void): () => void {
    const listener = (event: MessageEvent<ExtensionToWebviewMessage>) => {
      if (event.data && typeof event.data.type === 'string') {
        handler(event.data);
      }
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }
}

export const vscodeBridge = new ExtensionBridge();
