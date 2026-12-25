import type { FC } from "react";
import { ErrorPage } from "./ErrorPage";

export interface ServerErrorProps {
  statusCode?: number;
  message?: string;
  theme?: "white" | "g10" | "g90" | "g100";
  onRetry?: () => void;
  onHome?: () => void;
}

export const ServerError: FC<ServerErrorProps> = ({ statusCode = 500, message, theme, onRetry, onHome }) => (
  <ErrorPage code={statusCode} title={message} theme={theme} onRetry={onRetry} onHome={onHome} />
);

export default ServerError;
