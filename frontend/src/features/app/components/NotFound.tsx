import type { FC } from "react";
import { ErrorPage } from "./ErrorPage";

export interface NotFoundProps {
  title?: string;
  description?: string;
  theme?: "white" | "g10" | "g90" | "g100";
  onBack?: () => void;
  onHome?: () => void;
  backLabel?: string;
  homeLabel?: string;
}

export const NotFound: FC<NotFoundProps> = (props) => <ErrorPage code={404} {...props} />;

export default NotFound;
