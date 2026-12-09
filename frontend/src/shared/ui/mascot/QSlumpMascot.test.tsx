import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { QSlumpMascot } from "./QSlumpMascot";

vi.mock("./QSlumpCanvas", () => ({ default: () => <div data-testid="mascot-canvas" /> }));

afterEach(() => vi.restoreAllMocks());

// A context the browser only offers in software (no GPU) would freeze the page while the model is built.
function offerWebGL({ hardware }: { hardware: boolean }) {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((_kind: string, options?: WebGLContextAttributes) =>
    options?.failIfMajorPerformanceCaveat && !hardware ? null : ({} as RenderingContext)) as typeof HTMLCanvasElement.prototype.getContext);
  vi.stubGlobal("WebGLRenderingContext", function WebGLRenderingContext() {});
}

it("keeps the still mascot when WebGL is only offered in software", async () => {
  offerWebGL({ hardware: false });
  render(<QSlumpMascot mode="idle" fallback={<span>still</span>} />);
  await act(() => vi.dynamicImportSettled());
  expect(screen.getByText("still")).toBeInTheDocument();
  expect(screen.queryByTestId("mascot-canvas")).not.toBeInTheDocument();
});

it("draws the 3D mascot on hardware WebGL", async () => {
  offerWebGL({ hardware: true });
  render(<QSlumpMascot mode="idle" fallback={<span>still</span>} />);
  expect(await screen.findByTestId("mascot-canvas")).toBeInTheDocument();
});
