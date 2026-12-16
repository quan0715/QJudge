import { useState, type SyntheticEvent, type ReactElement, type ReactNode } from "react";
import { Tooltip } from "@popcornt/ui";

/** Keyboard focus and hover use the library trigger. A tap can also reveal a score. */
export function DomainHint({ label, children }: {
  label: ReactNode;
  children(show: (event: SyntheticEvent) => void): ReactElement;
}) {
  const [open, setOpen] = useState(false);
  return <Tooltip label={label} open={open} onOpenChange={setOpen} delayDuration={160}>
    {children(event => {
      event.preventDefault();
      setOpen(true);
    })}
  </Tooltip>;
}
