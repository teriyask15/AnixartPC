import React from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Непредвиденная ошибка интерфейса' };
  }

  componentDidCatch(error: Error): void {
    console.error('[ErrorBoundary]', error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[var(--bg)] text-[var(--text)] p-6">
        <div className="surface-card max-w-md w-full p-6 text-center space-y-4">
          <AlertTriangle size={36} className="mx-auto text-rose-400" />
          <div className="text-lg font-bold">Произошёл сбой интерфейса</div>
          <p className="text-xs text-[var(--text-secondary)] break-words">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-primary inline-flex items-center gap-2 px-5 py-2 text-xs"
          >
            <RotateCw size={14} /> Перезагрузить
          </button>
        </div>
      </div>
    );
  }
}
