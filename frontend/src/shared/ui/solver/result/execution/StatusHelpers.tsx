import { CheckmarkFilled, ErrorFilled as CloseFilled, InProgress } from "@popcornt/ui";
import type { HeaderInfo } from "./utils";

export const getHeaderStatusIcon = (type: HeaderInfo["type"]) => {
  switch (type) {
    case "green":
      return (
        <CheckmarkFilled
          size={24}
          fill="var(--qj-success)"
        />
      );
    case "red":
      return (
        <CloseFilled
          size={24}
          fill="var(--qj-danger)"
        />
      );
    case "blue":
      return (
        <InProgress
          size={24}
          fill="var(--qj-brand)"
        />
      );
    default:
      return null;
  }
};
