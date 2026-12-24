import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error ? error.message : String(error || 'Unexpected error');
    return { hasError: true, message };
  }

  componentDidCatch(error: unknown) {
    console.error('[Melodic] Uncaught render error:', error);
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '' });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }
    return (
      <div className="min-h-screen w-full bg-[#09090b] text-zinc-100 flex items-center justify-center p-6">
        <div className="w-full max-w-sm rounded-3xl bg-[#141417] border border-white/15 p-6 space-y-4 shadow-2xl text-center">
          <h1 className="text-lg font-bold text-white">No se pudo cargar Melodic</h1>
          <p className="text-xs text-zinc-400 break-words leading-relaxed">
            {this.state.message || 'Ocurrió un error inesperado al iniciar la vista.'}
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="w-full py-2.5 rounded-2xl bg-white text-black text-xs font-bold hover:bg-zinc-200 transition-colors"
          >
            Recargar
          </button>
        </div>
      </div>
    );
  }
}
