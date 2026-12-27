import { afterEach, describe, expect, it, vi } from "vitest";
import i18n from "./index";

vi.unmock("react-i18next");

afterEach(async () => {
  await i18n.changeLanguage("zh-TW");
});

describe("language resources", () => {
  it("starts with the fallback, then loads the chosen language across all sections", async () => {
    expect(i18n.t("button.cancel")).toBe("取消");
    for (const language of ["en", "ja", "ko"]) {
      expect(i18n.hasResourceBundle(language, "common")).toBe(false);
    }
    await i18n.changeLanguage("ja");
    expect(i18n.t("button.cancel")).toBe("キャンセル");
    for (const namespace of ["common", "problem", "contest", "admin", "classroom", "chatbot"]) {
      expect(i18n.hasResourceBundle("ja", namespace)).toBe(true);
    }
    expect(i18n.hasResourceBundle("ko", "contest")).toBe(false);
  });

  it("keeps the most recent choice when the previous download completes late", async () => {
    const pending = i18n.changeLanguage("ko");
    await i18n.changeLanguage("zh-TW");
    await pending;
    expect(i18n.language).toBe("zh-TW");
    expect(i18n.t("button.cancel")).toBe("取消");
  });

  it("falls back to Traditional Chinese for unavailable locales", async () => {
    await i18n.changeLanguage("fr");
    expect(i18n.t("button.cancel")).toBe("取消");
  });
});
