declare module 'jsdom' {
  export class VirtualConsole {
    on(event: string, listener: (...args: any[]) => void): this;
  }
  export class JSDOM {
    constructor(html?: string, options?: { url?: string; virtualConsole?: VirtualConsole });
    readonly window: Window & typeof globalThis;
  }
}
