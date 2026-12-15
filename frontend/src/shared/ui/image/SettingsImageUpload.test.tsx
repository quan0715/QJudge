import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SettingsImageUpload } from "./SettingsImageUpload";

vi.mock("@/shared/ui/theme/ThemeContext", () => ({ useTheme: () => ({ theme: "g100" }) }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function setup(value = "", success = true) {
  const onSave = vi.fn().mockResolvedValue(success);
  const { container } = render(
    <SettingsImageUpload shape={value ? "cover" : "circle"} value={value} alt="Photo"
      disabled={false} onSave={onSave} />,
  );
  return { onSave, container, input: container.querySelector("input[type=file]")! };
}

it("previews a saved cover and removes it only on request", () => {
  const { onSave, container } = setup("/cover.png");
  expect(container.querySelector('[data-shape="cover"] img')).toHaveAttribute("src", "/cover.png");
  fireEvent.click(screen.getByRole("button", { name: "移除封面" }));
  expect(onSave).toHaveBeenCalledWith(null);
});

it("normalizes HTTP URLs and blocks unsafe schemes", async () => {
  const { onSave, container } = setup();
  fireEvent.click(container.querySelector("summary")!);
  const field = screen.getByRole("textbox");
  fireEvent.change(field, { target: { value: "javascript:alert(1)" } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(onSave).not.toHaveBeenCalled();
  fireEvent.change(field, { target: { value: " https://example.com/a b.jpg " } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(onSave).toHaveBeenCalledWith("https://example.com/a%20b.jpg");
  await waitFor(() => expect(field).toHaveValue(""));
});

it("keeps a failed URL editable", async () => {
  const { container, onSave } = setup("", false);
  fireEvent.click(container.querySelector("summary")!);
  const field = screen.getByRole("textbox");
  fireEvent.change(field, { target: { value: "https://example.org/photo.jpg" } });
  fireEvent.click(screen.getByRole("button", { name: "imageUpload.apply" }));
  await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
  expect(field).toHaveValue("https://example.org/photo.jpg");
});

it("rejects large files and saves a decoded avatar", async () => {
  const { input, onSave, container } = setup();
  expect(container.querySelector('[data-shape="circle"]')).toBeInTheDocument();
  const large = new File([new Uint8Array(5242881)], "large.png", { type: "image/png" });
  fireEvent.change(input, { target: { files: [large] } });
  expect(screen.getByRole("alert")).toBeVisible();
  expect(onSave).not.toHaveBeenCalled();
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:image");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.stubGlobal("Image", class { decode() { return Promise.resolve(); } });
  const photo = new File(["photo"], "photo.png", { type: "image/png" });
  fireEvent.change(input, { target: { files: [photo] } });
  await waitFor(() => expect(onSave).toHaveBeenCalledWith(photo));
});
