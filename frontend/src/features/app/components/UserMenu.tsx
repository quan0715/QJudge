import { useContestRuntimeMode } from "@/features/contest/hooks/useContestRuntimeMode";
import { AccountMenu } from "./AccountMenu";

export function UserMenu({ settingsOnly }: { settingsOnly?: boolean }) {
  const { isRuntime } = useContestRuntimeMode();
  return <AccountMenu compact header settingsOnly={settingsOnly ?? isRuntime} />;
}
