import { describe, it, expect } from "vitest";
import { SUBMISSION_STATUS_CONFIG, getStatusConfig } from "./status.config";
import type { SubmissionStatus } from "@/core/entities/submission.entity";

describe("Status Config", () => {
  describe("SUBMISSION_STATUS_CONFIG", () => {
    it("should have config for AC status", () => {
      expect(SUBMISSION_STATUS_CONFIG["AC"]).toEqual({
        tone: "success",
        labelKey: "common:status.success",
      });
    });

    it("should have config for WA status", () => {
      expect(SUBMISSION_STATUS_CONFIG["WA"]).toEqual({
        tone: "danger",
        labelKey: "common:status.notPassed",
      });
    });

    it("should have config for TLE status", () => {
      expect(SUBMISSION_STATUS_CONFIG["TLE"]).toEqual({
        tone: "warning",
        labelKey: "common:status.notPassed",
      });
    });

    it("should have config for MLE status", () => {
      expect(SUBMISSION_STATUS_CONFIG["MLE"]).toEqual({
        tone: "warning",
        labelKey: "common:status.notPassed",
      });
    });

    it("should have config for RE status", () => {
      expect(SUBMISSION_STATUS_CONFIG["RE"]).toEqual({
        tone: "danger",
        labelKey: "common:status.notPassed",
      });
    });

    it("should have config for CE status", () => {
      expect(SUBMISSION_STATUS_CONFIG["CE"]).toEqual({
        tone: "danger",
        labelKey: "common:status.failed",
      });
    });

    it("should have config for KR status", () => {
      expect(SUBMISSION_STATUS_CONFIG["KR"]).toEqual({
        tone: "danger",
        labelKey: "common:status.notPassed",
      });
    });

    it("should have config for pending status", () => {
      expect(SUBMISSION_STATUS_CONFIG["pending"]).toEqual({
        tone: "neutral",
        labelKey: "common:status.pending",
      });
    });

    it("should have config for judging status", () => {
      expect(SUBMISSION_STATUS_CONFIG["judging"]).toEqual({
        tone: "accent",
        labelKey: "common:action.processing",
      });
    });

    it("should have config for SE status", () => {
      expect(SUBMISSION_STATUS_CONFIG["SE"]).toEqual({
        tone: "danger",
        labelKey: "common:status.failed",
      });
    });

    it("should have config for NS status", () => {
      expect(SUBMISSION_STATUS_CONFIG["NS"]).toEqual({
        tone: "neutral",
        labelKey: "common:status.draft",
      });
    });
  });

  describe("getStatusConfig", () => {
    it("should return correct config for known status", () => {
      const statuses: SubmissionStatus[] = [
        "AC",
        "WA",
        "TLE",
        "MLE",
        "RE",
        "CE",
        "KR",
        "NS",
        "pending",
        "judging",
        "SE",
      ];

      statuses.forEach((status) => {
        const config = getStatusConfig(status);
        expect(config).toBeDefined();
        expect(config.tone).toBeDefined();
        expect(config.labelKey).toBeDefined();
      });
    });

    it("should return default config for unknown status", () => {
      // @ts-expect-error - testing unknown status
      const config = getStatusConfig("UNKNOWN");

      expect(config).toEqual({
        tone: "neutral",
        labelKey: "UNKNOWN",
      });
    });

    it("should return success tone for AC", () => {
      const config = getStatusConfig("AC");
      expect(config.tone).toBe("success");
    });

    it("should return danger tone for error statuses", () => {
      const errorStatuses: SubmissionStatus[] = ["WA", "RE", "CE", "KR", "SE"];

      errorStatuses.forEach((status) => {
        const config = getStatusConfig(status);
        expect(config.tone).toBe("danger");
      });
    });

    it("should return warning tone for limit exceeded statuses", () => {
      const limitStatuses: SubmissionStatus[] = ["TLE", "MLE"];

      limitStatuses.forEach((status) => {
        const config = getStatusConfig(status);
        expect(config.tone).toBe("warning");
      });
    });
  });
});
