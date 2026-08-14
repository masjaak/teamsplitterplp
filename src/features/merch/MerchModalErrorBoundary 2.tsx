import { Component, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  onRetry?: () => void;
  onClose?: () => void;
}

interface State {
  hasError: boolean;
  retryKey: number;
}

export class MerchModalErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, retryKey: 0 };

  static getDerivedStateFromError(): Partial<State> {
    return { hasError: true };
  }

  componentDidCatch() {
    console.error("[MerchModalErrorBoundary] modal render failed");
  }

  private handleRetry = () => {
    this.setState((prev) => ({ hasError: false, retryKey: prev.retryKey + 1 }));
    this.props.onRetry?.();
  };

  render() {
    if (!this.state.hasError) {
      return <div key={this.state.retryKey}>{this.props.children}</div>;
    }

    return (
      <div className="merch-quick-view-error flex flex-col items-center gap-4 p-8 text-center">
        <p className="text-base font-bold text-[var(--ink)]">
          Detail produk belum dapat dimuat
        </p>
        <p className="text-sm text-[var(--ink-secondary)]">
          Coba muat ulang detail produk atau tutup jendela ini.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={this.handleRetry}
            className="merch-quick-view-error-btn inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--landing-blue)] px-5 py-2 text-sm font-bold text-[var(--landing-dark)]"
          >
            Coba Lagi
          </button>
          {this.props.onClose && (
            <button
              type="button"
              onClick={this.props.onClose}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--line-strong)] px-5 py-2 text-sm font-bold text-[var(--ink-secondary)]"
            >
              Tutup
            </button>
          )}
        </div>
      </div>
    );
  }
}
