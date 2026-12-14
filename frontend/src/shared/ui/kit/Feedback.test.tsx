import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { Notice } from "./Notice";
import { Spinner } from "./Spinner";

it("announces a pending operation even when the label is visually hidden", () => {
  render(<Spinner label="載入題庫" size="lg" overlay />);
  expect(screen.getByRole("status")).toHaveTextContent("載入題庫");
});

it("reserves alerts for errors and keeps notice details and actions accessible", () => {
  const { rerender } = render(<Notice tone="warning" title="尚未發布" />);
  expect(screen.getByRole("status")).toHaveTextContent("尚未發布");
  rerender(
    <Notice tone="danger" title="匯入失敗" description="請檢查檔案格式">
      <button>重試</button>
    </Notice>,
  );
  expect(screen.getByRole("alert")).toHaveTextContent("請檢查檔案格式");
  expect(screen.getByRole("button", { name: "重試" })).toBeVisible();
});
