import { describe, it, expect } from "vitest";
import { formatDate, getLanguageLabel } from "./format";

describe("Format Utilities", () => {
  describe("formatDate", () => {
    it("should format ISO date string to zh-TW locale", () => {
      const dateString = new Date(2024, 0, 15, 10, 30).toISOString();
      const result = formatDate(dateString);

      // Should contain date parts (actual format depends on locale)
      expect(result).toContain("2024");
      expect(result).toContain("01");
      expect(result).toContain("15");
    });

    it.each([
      "2023-12-25T00:00:00",
      new Date(2023, 11, 25, 0, 0).toISOString(),
    ])("formats local December 25 from %s", (dateString) => {
      // formatDate uses the viewer's timezone. Both inputs represent local
      // midnight; UTC midnight may still be December 24 for the viewer.
      const result = formatDate(dateString);

      expect(result).toContain("2023");
      expect(result).toContain("12");
      expect(result).toContain("25");
    });

    it("should include time in the formatted string", () => {
      const dateString = "2024-06-15T14:30:45.000Z";
      const result = formatDate(dateString);

      // Should have some time component (format varies by timezone)
      expect(result.length).toBeGreaterThan(10);
    });
  });

  it.each([
    ["cpp", "C++"], ["python", "Python"], ["java", "Java"],
    ["javascript", "JavaScript"], ["c", "C"], ["rust", "rust"],
    ["CPP", "CPP"], ["elixir", "elixir"],
  ])("shows the submission language %s as %s", (language, expected) => {
    expect(getLanguageLabel(language)).toBe(expected);
  });
});
