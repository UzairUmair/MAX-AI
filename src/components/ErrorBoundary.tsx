import React from "react";

export class ErrorBoundary extends React.Component<React.PropsWithChildren, { failed: boolean; message?: string }> {
  state: { failed: boolean; message?: string } = { failed: false };
  static getDerivedStateFromError(error: unknown) {
    return { failed: true, message: error instanceof Error ? error.message : "Unknown component error" };
  }
  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    const normalized = error instanceof Error ? error : new Error(String(error));
    // Keep the original exception and component stack available in DevTools.
    // Neither contains MAX's stored contacts, keys, history, or WhatsApp auth.
    console.error("[MAX UI] Component render failed; saved data was not reset.", normalized, info.componentStack);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main role="alert" className="max-w-xl mx-auto my-12 p-6 rounded-xl border border-amber-400/40 bg-neutral-950 text-neutral-100 space-y-4">
      <h1 className="text-xl text-amber-300">MAX couldn't display this screen</h1>
      <p>A component failed. Your saved history, contacts, keys and WhatsApp pairing have not been reset. Reload to reconnect; if this repeats, keep your data and report the affected screen.</p>
      {this.state.message && <pre className="whitespace-pre-wrap break-words rounded border border-amber-400/20 bg-black/40 p-3 text-xs text-amber-200">{this.state.message}</pre>}
      <button className="hud-btn-primary rounded px-4 py-2" onClick={() => window.location.reload()}>Reload MAX</button>
    </main>;
  }
}
