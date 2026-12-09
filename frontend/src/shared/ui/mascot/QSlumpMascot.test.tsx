import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { QSlumpMascot } from "./QSlumpMascot";

vi.mock("./QSlumpCanvas", () => ({ default: () => <div data-testid="mascot-canvas" /> }));

afterEach(() => vi.restoreAllMocks());

// A context the browser only offers in software (no GPU) would freeze the page while the model is built.
const RENDERER = 0x9246;
function offerWebGL({ hardware, renderer = "ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro)" }: { hardware: boolean; renderer?: string }) {
  const context = {
    getExtension: (name: string) => (name === "WEBGL_debug_renderer_info" ? { UNMASKED_RENDERER_WEBGL: RENDERER } : null),
    getParameter: (key: number) => (key === RENDERER ? renderer : null),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((_kind: string, options?: WebGLContextAttributes) =>
    options?.failIfMajorPerformanceCaveat && !hardware ? null : (context as unknown as RenderingContext)) as typeof HTMLCanvasElement.prototype.getContext);
  vi.stubGlobal("WebGLRenderingContext", function WebGLRenderingContext() {});
}

it("keeps the still mascot when WebGL is only offered in software", async () => {
  offerWebGL({ hardware: false });
  render(<QSlumpMascot mode="idle" fallback={<span>still</span>} />);
  await act(() => vi.dynamicImportSettled());
  expect(screen.getByText("still")).toBeInTheDocument();
  expect(screen.queryByTestId("mascot-canvas")).not.toBeInTheDocument();
});

it("keeps the still mascot when the browser hands out a software renderer anyway", async () => {
  offerWebGL({ hardware: true, renderer: "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)" });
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
