import React from 'react';
import { AlertTriangle, Download, RefreshCw } from 'lucide-react';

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
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Unexpected interface error.',
    };
  }

  private handleDownloadLocalBackup = () => {
    try {
      const payload: Record<string, string | null> = {};
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith('rupeeflow_')) {
          payload[key] = window.localStorage.getItem(key);
        }
      }
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rupeeflow-emergency-backup-${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      // Ignore download errors in restricted environments
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F4F5F7] p-4 text-slate-950">
        <div className="frosted-card w-full max-w-md rounded-3xl p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="mt-3 text-lg font-bold">Something went wrong</h1>
          <p className="mt-1 text-sm text-slate-600">
            Your saved financial data is safe on your device and in Supabase.
          </p>
          {this.state.message && (
            <p className="mt-2 rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-700 break-words">
              {this.state.message}
            </p>
          )}
          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="pressable inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-slate-900 text-sm font-semibold text-white"
            >
              <RefreshCw className="h-4 w-4" /> Reload RupeeFlow
            </button>
            <button
              type="button"
              onClick={this.handleDownloadLocalBackup}
              className="pressable inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-slate-100 text-xs font-semibold text-slate-800"
            >
              <Download className="h-4 w-4" /> Download Local Backup JSON
            </button>
          </div>
        </div>
      </div>
    );
  }
}
