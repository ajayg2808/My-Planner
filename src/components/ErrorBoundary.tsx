import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  error: Error | null;
}

/** Without this a render error leaves nothing but a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('My Planner crashed:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="app app--loading">
        <div className="stack" style={{ maxWidth: 520, padding: 24 }}>
          <h1>Something went wrong</h1>
          <p className="alert alert--danger">{this.state.error.message}</p>
          <p className="hint">
            Your data is still stored locally. Reload the page, or reset the planner from Settings if the problem
            persists.
          </p>
          <button type="button" className="button button--primary" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      </div>
    );
  }
}
