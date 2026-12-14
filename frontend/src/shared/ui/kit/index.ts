import { Link } from "react-router-dom";
import { configureUiDefaults } from "@popcornt/ui";
import { EDU_DEFAULT_APP_SHELL_LABELS } from "./EduUiProvider";

configureUiDefaults({
  linkComponent: Link,
  appShellLabels: EDU_DEFAULT_APP_SHELL_LABELS,
});

export * from "@popcornt/ui";
export { EDU_DEFAULT_APP_SHELL_LABELS, EduUiProvider } from "./EduUiProvider";
export { DateTimePicker, type DateTimePickerProps } from "./dateTime/DateTimePicker";
export { DateTimeRangePicker, type DateTimeRangePickerProps } from "./dateTime/DateTimeRangePicker";
