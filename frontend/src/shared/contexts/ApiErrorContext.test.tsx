import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { ApiErrorProvider } from "./ApiErrorContext";

const showToast = vi.hoisted(() => vi.fn());
vi.mock("./ToastContext", () => ({ useToast: () => ({ showToast }) }));

it.each([
  ["/classrooms/c/contest/e/solve/p", "連線暫時異常，系統會自動重試"],
  ["/classrooms/c/contest/e/exam-precheck", "連線暫時異常，系統會自動重試"],
  ["/classrooms/c", "伺服器錯誤 (503)"],
])("throttles global errors on %s and removes the listener on unmount", (path, title) => {
  showToast.mockClear();
  const { unmount } = render(
    <MemoryRouter initialEntries={[path]}>
      <ApiErrorProvider>Page</ApiErrorProvider>
    </MemoryRouter>,
  );
  const fail = () => window.dispatchEvent(new CustomEvent("server-error", { detail: { statusCode: 503 } }));
  fail();
  fail();
  expect(showToast).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title }));
  unmount();
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 6000);
  try {
    fail();
    expect(showToast).toHaveBeenCalledTimes(1);
  } finally {
    clock.mockRestore();
  }
});
