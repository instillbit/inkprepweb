import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="min-h-screen flex items-center justify-center p-6"
          style={{ backgroundColor: 'var(--bg)', color: 'var(--ink-primary)' }}
        >
          <div
            className="w-full max-w-md rounded-[10px] p-6"
            style={{
              backgroundColor: 'var(--surface)',
              border: '1px solid var(--border-ink)',
            }}
          >
            <h1 className="text-[18px] font-extrabold tracking-tight">Something went wrong</h1>
            <p className="mt-2 text-[13px] break-words" style={{ color: 'var(--ink-secondary)' }}>
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 h-10 px-4 rounded-[8px] font-semibold text-[13px] cursor-pointer"
              style={{
                backgroundColor: 'var(--splash-blue)',
                color: '#FFFFFF',
                border: '1px solid var(--border-ink)',
              }}
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
