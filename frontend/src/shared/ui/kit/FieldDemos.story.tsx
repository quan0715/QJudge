import { useState } from "react";
import { Switch } from "./Switch";
import { Select, type SelectProps } from "./Select";

export function DemoSwitch({ id, label }: { id: string; label: string }) {
  const [checked, setChecked] = useState(false);
  return <Switch id={id} label={label} checked={checked} onChange={setChecked} />;
}

export function DemoSelect(
  props: Pick<SelectProps<string>, "id" | "label" | "options" | "hideLabel">,
) {
  const [value, setValue] = useState(props.options[0]?.value ?? "");
  return <Select hideLabel {...props} value={value} onChange={setValue} />;
}
