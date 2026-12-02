import { Component, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** The address the failure belongs to; a new one tries again. */
  resetKey: string;
}

interface State {
  failed: boolean;
}

/**
 * The route table's error boundary: a section chunk that fails to load, or a
 * page that throws, leaves the shell standing with one line and a way to try
 * again instead of React unmounting everything to a blank page. React.lazy
 * caches a rejected import, so trying again on the dead route is a reload; a
 * new address clears the failure, so the next section opens without one.
 */
export default class RouteErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidUpdate(prevProps: Props): void {
    if (this.state.failed && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    }
  }

  render(): ReactNode {
    if (this.state.failed) {
      return (
        <div>
          <p className="form-error" role="alert">
            Could not load this page.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
