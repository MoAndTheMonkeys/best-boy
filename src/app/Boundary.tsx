import { Component, type ReactNode } from "react";
import { Button, Empty } from "../core/ui";

export default class Boundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: String(error) };
  }

  render() {
    if (this.state.error === null) return this.props.children;
    return (
      <Empty title="This page hit a problem">
        <p role="alert">{this.state.error}</p>
        <Button kind="secondary" onClick={() => this.setState({ error: null })}>
          Try again
        </Button>
      </Empty>
    );
  }
}
