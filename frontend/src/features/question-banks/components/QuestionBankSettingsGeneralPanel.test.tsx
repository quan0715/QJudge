import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { QuestionBank } from "@/core/entities/question-bank.entity";
import { QuestionBankSettingsGeneralPanel } from "./QuestionBankSettingsGeneralPanel";
import { update, uploadCover } from "@/infrastructure/api/repositories/questionBank.repository";
import { LEGACY_PRESET_COVER_URLS } from "@/shared/ui/image/presetCoverImages";
interface CoverProps {
  previewUrl?: string;
  disabled: boolean;
  onUpload(file: File): Promise<void>;
  onApplyUrl(url: string): Promise<void>;
  onRemove?: () => Promise<void>;
}
const dialog = vi.hoisted(() => ({ props: null as CoverProps | null, toast: vi.fn() }));
vi.mock("@/infrastructure/api/repositories/questionBank.repository", () => ({ update: vi.fn().mockResolvedValue({}), uploadCover: vi.fn() }));
vi.mock("@/shared/contexts/ToastContext", () => {
  const showToast = dialog.toast;
  return { useToast: () => ({showToast}) };
});
vi.mock("react-i18next", () => {
  const t = (key: string, fallback?: string) => fallback ?? key;
  return { useTranslation: () => ({t}) };
});
vi.mock("@/shared/ui/image", () => ({
  ImageEditDialog: (props: CoverProps) => {
    dialog.props = props;
    return null;
  },
}));
it("exposes named and described fields and saves edits", async () => {
  render(<QuestionBankSettingsGeneralPanel bank={{id:"bank",name:"Original",description:"Notes"} as QuestionBank} onRefresh={vi.fn().mockResolvedValue(undefined)} />);
  const name = screen.getByRole("textbox", {name:"題庫名稱"});
  expect(name).toHaveAccessibleDescription("顯示在題庫列表和頁首的名稱");
  expect(screen.getByRole("textbox", {name:"題庫描述"})).toHaveAccessibleDescription("簡短描述，出現在題庫概覽頁面");
  fireEvent.change(name, {target:{value:"Updated"}});
  await waitFor(() => expect(update).toHaveBeenCalledWith("bank", expect.objectContaining({name:"Updated"})), {timeout:2000});
});

it("previews no legacy preset cover and offers nothing to remove", () => {
  render(<QuestionBankSettingsGeneralPanel bank={{id:"bank",name:"B",description:"",coverUrl:LEGACY_PRESET_COVER_URLS[0]} as QuestionBank} onRefresh={vi.fn().mockResolvedValue(undefined)} />);
  expect(dialog.props?.previewUrl).toBeUndefined();
  expect(dialog.props?.onRemove).toBeUndefined();
});

it("saves a picked icon on its own", async () => {
  const onRefresh = vi.fn().mockResolvedValue(undefined);
  render(<QuestionBankSettingsGeneralPanel bank={{id:"bank",name:"Python",description:"",icon:""} as QuestionBank} onRefresh={onRefresh} />);
  expect(screen.getByRole("radio", {name:"entityIcon.code"})).toBeChecked();
  fireEvent.click(screen.getByRole("radio", {name:"entityIcon.trophy"}));
  expect(screen.getByRole("radio", {name:"entityIcon.trophy"})).toBeChecked();
  await waitFor(() => expect(update).toHaveBeenCalledWith("bank", {icon:"trophy"}));
  await waitFor(() => expect(onRefresh).toHaveBeenCalled());
});

it("saves uploads and trimmed URLs once, ignores blank input and removes a saved cover", async () => {
  const onRefresh = vi.fn().mockResolvedValue(undefined);
  const bank = { id: "bank", name: "B" } as QuestionBank;
  render(<QuestionBankSettingsGeneralPanel bank={bank} onRefresh={onRefresh} />);
  vi.mocked(update).mockClear();
  const file = new File(["cover"], "cover.png");
  vi.mocked(uploadCover).mockResolvedValueOnce("/cover.png");
  await act(() => dialog.props!.onUpload(file));
  expect(uploadCover).toHaveBeenCalledWith("bank", file);
  expect(dialog.props?.previewUrl).toBe("/cover.png");
  await act(() => dialog.props!.onApplyUrl("   "));
  expect(update).not.toHaveBeenCalled();
  await act(() => dialog.props!.onApplyUrl("  https://example.org/new.png  "));
  expect(update).toHaveBeenLastCalledWith("bank", { cover_url: "https://example.org/new.png" });
  expect(dialog.props?.previewUrl).toBe("https://example.org/new.png");
  await act(() => dialog.props!.onRemove!());
  expect(update).toHaveBeenLastCalledWith("bank", { cover_url: "" });
  expect(update).toHaveBeenCalledTimes(2);
  expect(onRefresh).toHaveBeenCalledTimes(3);
  expect(dialog.props?.onRemove).toBeUndefined();
});

it("keeps the previous cover and enables retry after an upload fails", async () => {
  const onRefresh = vi.fn();
  const bank = { id: "bank", name: "B", coverUrl: "/old.png" } as QuestionBank;
  render(<QuestionBankSettingsGeneralPanel bank={bank} onRefresh={onRefresh} />);
  vi.mocked(uploadCover).mockRejectedValueOnce(new Error("upload failed"));
  await act(() => dialog.props!.onUpload(new File(["cover"], "cover.png")));
  expect(dialog.toast).toHaveBeenCalledWith(expect.objectContaining({ kind: "error", subtitle: "upload failed" }));
  expect(dialog.props?.previewUrl).toBe("/old.png");
  expect(dialog.props?.disabled).toBe(false);
  expect(onRefresh).not.toHaveBeenCalled();
});
