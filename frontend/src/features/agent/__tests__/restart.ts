import { fireEvent, screen, within } from "@testing-library/react";

export async function openAdvanced() {
  const menu = screen.getByRole("button", { name: "選單" });
  menu.focus();
  fireEvent.keyDown(menu, { key: "Enter" });
  fireEvent.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: "偏好設定" }));
  const preferences = within(await screen.findByRole("dialog"));
  fireEvent.click(preferences.getByRole("button", { name: "進階" }));
  return preferences.findByRole("button", { name: "重新開始" });
}

export async function openRestartDialog() {
  const trigger = await openAdvanced();
  trigger.focus();
  fireEvent.click(trigger);
  return screen.findByRole("alertdialog");
}
