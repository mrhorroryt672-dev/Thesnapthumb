import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('SnapThumb UI error:', error, info);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleGoHome = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen flex items-center justify-center bg-[var(--bg,#0a0e13)] text-[var(--text,#eef4f7)] p-6">
          <div className="w-full max-w-md rounded-2xl border border-[var(--line-strong,rgba(255,255,255,0.15))] bg-[var(--panel,#111820)] p-6 space-y-4 shadow-xl">
            <h1 className="font-display text-xl font-bold tracking-tight">SnapThumb ran into a display error</h1>
            <p className="text-sm text-[var(--muted,#8b9ca8)] leading-relaxed">
              Something interrupted this view on your device. Return home or reload the page to continue.
            </p>
            {this.state.errorMessage && (
              <pre className="max-h-32 overflow-auto rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-mono text-rose-600 dark:text-rose-300 whitespace-pre-wrap break-words">
                {this.state.errorMessage}
              </pre>
            )}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={this.handleGoHome}
                className="inline-flex h-11 items-center justify-center rounded-xl bg-[var(--accent,#149e99)] px-5 text-sm font-bold text-white hover:opacity-90 transition-opacity cursor-pointer"
              >
                Back to Home
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex h-11 items-center justify-center rounded-xl border border-[var(--line-strong,rgba(255,255,255,0.16))] bg-[var(--panel2,#16202a)] px-4 text-sm font-semibold text-[var(--text,#eef4f7)] hover:opacity-90 transition-opacity cursor-pointer"
              >
                Reload Page
              </button>
            </div>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
