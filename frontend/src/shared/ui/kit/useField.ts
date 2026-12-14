import { useId, type AriaAttributes } from "react";

export type FieldProps = {
  label: string;
  hideLabel?: boolean;
  error?: string;
  id?: string;
  /** Sizes the whole field, e.g. as a flex item in a toolbar. */
  className?: string;
};

type Control = Pick<AriaAttributes, "aria-invalid" | "aria-describedby"> & { id: string };

export function useField<T extends FieldProps & AriaAttributes>({
  id, label, hideLabel, error, className, ...props
}: T) {
  const fallbackId = useId();
  const controlId = id ?? fallbackId;
  const errorId = `${controlId}-error`;
  const description = props["aria-describedby"];
  const control: Control = {
    id: controlId,
    "aria-invalid": error ? true : props["aria-invalid"],
    "aria-describedby": error ? [description, errorId].filter(Boolean).join(" ") : description,
  };
  return {
    frame: { id: controlId, label, hideLabel, error, className, errorId },
    control: { ...props, ...control },
    invalid: error ? true : undefined,
  };
}
