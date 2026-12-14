import type { ReactNode } from "react";
import { Button } from "@popcornt/ui";
interface Props {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
}
export function AuthProviderButton({ label, ...props }: Props) {
  return (
    <Button
      type="button"
      size="lg"
      fullWidth
      kind="secondary"
      iconPosition="start"
      {...props}
    >
      {label}
    </Button>
  );
}
