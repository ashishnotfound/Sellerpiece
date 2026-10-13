import { Component, type ReactNode } from "react";
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: boolean }
> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="startup">
        <div className="startup-card" role="alert">
          <h1>Workspace needs review</h1>
          <p>
            A financial record or configuration could not be calculated safely.
            Review the source data before using these results.
          </p>
          <button
            className="button primary"
            onClick={() => {
              window.location.hash = "Settings";
              window.location.reload();
            }}
          >
            Open settings
          </button>
          <button className="button" onClick={() => window.location.reload()}>
            Try again
          </button>
        </div>
      </div>
    );
  }
}
