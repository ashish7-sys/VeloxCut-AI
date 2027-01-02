import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "Unexpected rendering error occurred.",
    };
  }

  componentDidCatch(error: Error): void {
    console.error("VeloxCut ErrorBoundary caught:", error);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; path?: string };
        if (parsed.error) {
          friendly = `Database access issue${parsed.path ? ` on ${parsed.path}` : ""}: ${parsed.error}`;
        }
      } catch {
        // Keep plain message
      }

      return (
        <div className="min-h-screen bg-[#050406] text-[#F1F5F9] flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl bg-[#12161D] border border-white/10 p-6 space-y-4">
            <div className="flex items-center gap-3 text-rose-400">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h2 className="text-base font-semibold">Studio ran into a hiccup</h2>
            </div>
            <p className="text-sm text-stone-300 leading-relaxed break-words">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#e6be7a] text-[#050406] text-sm font-semibold hover:bg-[#e6be7a] transition-colors cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              Reload Studio
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
