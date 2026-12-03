import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { QuestionBank } from "@/core/entities/question-bank.entity";
import { QuestionBankSettingsGeneralPanel } from "./QuestionBankSettingsGeneralPanel";
import { update } from "@/infrastructure/api/repositories/questionBank.repository";
import { LEGACY_PRESET_COVER_URLS } from "@/shared/ui/image/presetCoverImages";
const dialog = vi.hoisted(() => ({ props: null as null | { previewUrl?: string; onRemove?: unknown } }));
vi.mock("@/infrastructure/api/repositories/questionBank.repository", () => ({ update: vi.fn().mockResolvedValue({}), uploadCover: vi.fn() }));
vi.mock("@/shared/contexts/ToastContext", () => {
  const showToast = vi.fn();
  return { useToast: () => ({showToast}) };
});
vi.mock("react-i18next", () => {
  const t = (key: string, fallback?: string) => fallback ?? key;
  return { useTranslation: () => ({t}) };
});
vi.mock("@/shared/ui/image", () => ({
  ImageEditDialog: (props: { previewUrl?: string; onRemove?: unknown }) => {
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
