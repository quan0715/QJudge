import { fireEvent, render, screen, within } from "@testing-library/react";
import { createInstance } from "i18next";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";
import contest from "@/i18n/locales/zh-TW/contest.json";
import type { ScoreImpactResult } from "../scorePolicyImpact.utils";
import ScorePolicyImpactDialog from "./ScorePolicyImpactDialog";

vi.unmock("react-i18next");

const i18n = createInstance();
void i18n.init({ lng: "zh-TW", resources: { "zh-TW": { contest } } });

const result: ScoreImpactResult = {
  beforeScores: [5, 13, 14],
  afterScores: [15, 16, 17],
  beforeMax: 100,
  afterMax: 100,
  beforeAvg: 10.67,
  afterAvg: 16,
  beforeDistribution: [{ rangeLabel: "10-20%", count: 2 }, { rangeLabel: "0-10%", count: 1 }],
  afterDistribution: [{ rangeLabel: "0-10%", count: 0 }, { rangeLabel: "10-20%", count: 3 }],
};

function show(impactResult: ScoreImpactResult | null, submitting = false) {
  const actions = { onConfirm: vi.fn(), onClose: vi.fn(), onBackToTargetSelection: vi.fn() };
  render(
    <I18nextProvider i18n={i18n}>
      <ScorePolicyImpactDialog {...actions} open newPolicy="redistribute" impactResult={impactResult} submitting={submitting} />
    </I18nextProvider>,
  );
  return actions;
}

describe("score policy preview", () => {
  it("sorts ranges, compares counts against the same peak and exposes counts to readers", () => {
    show(result);
    const meters = screen.getAllByRole("meter");
    expect(meters.map((meter) => meter.getAttribute("aria-valuenow"))).toEqual(["33", "67", "0", "100"]);
    expect(meters[0]).toHaveAccessibleName("調整前 0-10% · 1 人");
    expect(meters[3]).toHaveAccessibleName("調整後 10-20% · 3 人");
  });

  it("distinguishes matching score ranges and reads their full counts", () => {
    const rangeLabel = "90.125–100.000%";
    show({ ...result,
      beforeDistribution: [{ rangeLabel, count: 1234 }],
      afterDistribution: [{ rangeLabel, count: 0 }],
    });
    expect(screen.getByRole("meter", { name: `調整前 ${rangeLabel} · 1234 人` })).toHaveAttribute("aria-valuenow", "100");
    expect(screen.getByRole("meter", { name: `調整後 ${rangeLabel} · 0 人` })).toHaveAttribute("aria-valuenow", "0");
  });

  it("keeps missing ranges distinct from zero with an all-zero series", () => {
    show({ ...result, beforeDistribution: [], afterDistribution: [{ rangeLabel: "0-10%", count: 0 }] });
    expect(within(screen.getByRole("region", { name: "調整前" })).getByText("—")).toBeVisible();
    expect(screen.getByRole("meter")).toHaveAttribute("aria-valuenow", "0");
  });

  it("blocks confirmation until the simulation is ready", () => {
    show(null);
    expect(screen.getByRole("status")).toHaveTextContent(contest.grading.loading);
    expect(screen.getByRole("button", { name: "確認套用" })).toBeDisabled();
  });

  it("allows explicit confirmation with an empty class", () => {
    const actions = show({ ...result, beforeScores: [], afterScores: [] });
    expect(screen.queryByRole("meter")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "確認套用" }));
    expect(actions.onConfirm).toHaveBeenCalledOnce();
  });

  it("does not save on back, cancel or repeated clicks while submitting", () => {
    const actions = show(result, true);
    fireEvent.click(screen.getByRole("button", { name: "確認套用" }));
    fireEvent.click(screen.getByRole("button", { name: /重選目標題目/ }));
    fireEvent.click(screen.getAllByRole("button", { name: "取消" }).at(-1)!);
    expect(actions.onBackToTargetSelection).toHaveBeenCalledOnce();
    expect(actions.onClose).toHaveBeenCalledOnce();
    expect(actions.onConfirm).not.toHaveBeenCalled();
  });
});
