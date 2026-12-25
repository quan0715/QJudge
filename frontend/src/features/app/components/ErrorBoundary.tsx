import { Component } from "react";
import { recoverClassroomImport } from "./recoverClassroomImport";
import type { ErrorInfo, ReactNode } from "react";
import { ErrorPage } from "./ErrorPage";

export interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
}

interface State {
  hasError: boolean;
}

/**
 * 通用 Error Boundary（Gate 1 / shared-ui）
 * - 預設提供簡易錯誤介面，可注入 fallback 取代
 * - onError 可串接外部追蹤（Sentry 等）
 */
class ErrorBoundary extends Component<ErrorBoundaryProps, State> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
    };
  }

  static getDerivedStateFromError(): Partial<State> {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    void recoverClassroomImport(error);
    console.error("ErrorBoundary caught an error:", error, errorInfo);
    if (this.props.onError) {
      this.props.onError(error, errorInfo);
    }
  }

  handleReload = (): void => {
    window.location.reload();
  };

  handleGoHome = (): void => {
    window.location.href = "/";
  };

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children;
    if (this.props.fallback != null) return this.props.fallback;
    return <ErrorPage onRetry={this.handleReload} onHome={this.handleGoHome} />;
  }
}

export { ErrorBoundary };
export default ErrorBoundary;
