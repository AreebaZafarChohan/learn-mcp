/**
 * Shared React plumbing for Stockroom's MCP Apps widgets.
 *
 * Only standard `@modelcontextprotocol/ext-apps` APIs are used, so the same
 * widget works inside Claude, ChatGPT and any other compliant MCP Apps host.
 */

import type { CallToolResult } from "@modelcontextprotocol/client";
import { useApp, useHostStyles } from "@modelcontextprotocol/ext-apps/react";
import {
  Component,
  useState,
  type ReactNode,
} from "react";

const APP_INFO = { name: "Stockroom Widgets", version: "1.0.0" };

export type WidgetConnection = {
  app: ReturnType<typeof useApp>["app"];
  isConnected: boolean;
  error: Error | null;
  toolResult: CallToolResult | null;
};

/**
 * Connects this page to its host and captures the tool result the host sends.
 *
 * Handlers are attached in `onAppCreated`, before `connect()` runs, because a
 * host may send `ui/notifications/tool-result` immediately after the handshake.
 */
export function useWidget(): WidgetConnection {
  const [toolResult, setToolResult] = useState<CallToolResult | null>(null);
  const { app, isConnected, error } = useApp({
    appInfo: APP_INFO,
    capabilities: {},
    onAppCreated: (created) => {
      created.ontoolresult = (params) => setToolResult(params);
    },
  });

  // Adopt the host's theme, CSS variables and fonts. Flat styles below fall
  // back to readable colours when a host sends none of them.
  useHostStyles(app, app?.getHostContext());

  return { app, isConnected, error, toolResult };
}

/** Catches a render error in one widget so the chat shows a readable message. */
export class WidgetErrorBoundary extends Component<
  { children: ReactNode },
  { message: string | null }
> {
  state: { message: string | null } = { message: null };

  static getDerivedStateFromError(error: unknown): { message: string } {
    return {
      message:
        error instanceof Error && error.message.trim() !== ""
          ? error.message
          : "The widget could not be drawn.",
    };
  }

  render(): ReactNode {
    if (this.state.message !== null) {
      return (
        <div className="stockroom-widget">
          <div className="state-panel" role="alert">
            <p className="state-title">Something went wrong in this widget</p>
            <p className="state-text">{this.state.message}</p>
            <p className="state-hint">
              Ask again in the chat to reload the widget.
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function LoadingPanel({ label }: { label: string }) {
  return (
    <div className="stockroom-widget">
      <div className="state-panel" role="status" aria-live="polite">
        <span className="spinner" aria-hidden="true" />
        <p className="state-text">{label}</p>
      </div>
    </div>
  );
}

export function ConnectionGate({
  connection,
  loadingLabel,
  children,
}: {
  connection: WidgetConnection;
  loadingLabel: string;
  children: ReactNode;
}) {
  if (connection.error !== null) {
    return (
      <div className="stockroom-widget">
        <div className="state-panel" role="alert">
          <p className="state-title">Could not connect to the chat host</p>
          <p className="state-text">{connection.error.message}</p>
          <p className="state-hint">
            Reload the widget, or ask again in the chat for the text answer.
          </p>
        </div>
      </div>
    );
  }

  if (!connection.isConnected) {
    return <LoadingPanel label={loadingLabel} />;
  }

  return <>{children}</>;
}

export function ErrorPanel({ message }: { message: string }) {
  return (
    <div className="stockroom-widget">
      <div className="state-panel" role="alert">
        <p className="state-title">Could not show this result</p>
        <p className="state-text">{message}</p>
        <p className="state-hint">
          Ask again in the chat; the text answer beside this widget still has
          the details.
        </p>
      </div>
    </div>
  );
}

export function EmptyPanel({
  title,
  message,
}: {
  title: string;
  message: string;
}) {
  return (
    <div className="stockroom-widget">
      <div className="state-panel" role="status">
        <p className="state-title">{title}</p>
        <p className="state-text">{message}</p>
      </div>
    </div>
  );
}
