import { useState, type ReactNode } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MarkdownImageUploadProvider } from "../MarkdownImageUploadProvider";
import { MarkdownInput } from "./MarkdownInput";

function Harness({ initial = "", wrap }: { initial?: string; wrap?: (node: ReactNode) => ReactNode }) {
  const [value, setValue] = useState(initial);
  const field = <MarkdownInput label="考試規則" value={value} onChange={setValue} />;
  return <>{wrap ? wrap(field) : field}</>;
}

const box = () => screen.getByRole("textbox", { name: "考試規則" }) as HTMLTextAreaElement;
const select = (from: number, to: number) => {
  box().focus();
  box().setSelectionRange(from, to);
};

describe("MarkdownInput", () => {
  it("switches between writing and a preview that reads as students see it", () => {
    render(<Harness initial={"## 注意\n\n- 不可交談"} />);
    expect(screen.getByRole("tablist", { name: "考試規則" })).toHaveTextContent("編輯/預覽");
    fireEvent.click(screen.getByRole("tab", { name: "預覽" }));
    expect(screen.getByRole("heading", { name: "注意" })).toBeVisible();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("toolbar")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "編輯" }));
    expect(box()).toHaveValue("## 注意\n\n- 不可交談");
  });

  it("says so when there is nothing to preview", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("tab", { name: "預覽" }));
    expect(screen.getByText("沒有內容")).toBeVisible();
  });

  it("formats the selection from the toolbar and keeps it selected", () => {
    render(<Harness initial="請注意時間" />);
    const toolbar = screen.getByRole("toolbar", { name: "格式" });
    expect(within(toolbar).getAllByRole("button").map((button) => button.getAttribute("aria-label")))
      .toEqual(["標題", "粗體", "斜體", "連結", "項目清單", "編號清單", "引用", "程式碼區塊"]);
    select(1, 3);
    fireEvent.click(within(toolbar).getByRole("button", { name: "粗體" }));
    expect(box()).toHaveValue("請**注意**時間");
    expect([box().selectionStart, box().selectionEnd]).toEqual([3, 5]);
  });

  it("uploads a picked, pasted or dropped image and puts it at the caret", async () => {
    const uploadImage = vi.fn(async (file: File) => ({ url: "u", markdown: `![${file.name}](u)`, contentType: file.type, size: file.size }));
    render(<Harness initial="甲乙" wrap={(node) => <MarkdownImageUploadProvider uploadImage={uploadImage}>{node}</MarkdownImageUploadProvider>} />);
    select(1, 1);
    const picker = screen.getByLabelText("選擇圖片") as HTMLInputElement;
    fireEvent.change(picker, { target: { files: [new File(["x"], "a.png", { type: "image/png" })] } });
    await waitFor(() => expect(box()).toHaveValue("甲\n![a.png](u)\n乙"));

    fireEvent.paste(box(), { clipboardData: { files: [new File(["x"], "b.png", { type: "image/png" })], getData: () => "" } });
    await waitFor(() => expect(box().value).toContain("![b.png](u)"));

    fireEvent.drop(box(), { dataTransfer: { files: [new File(["x"], "c.txt", { type: "text/plain" }), new File(["x"], "d.png", { type: "image/png" })] } });
    await waitFor(() => expect(box().value).toContain("![d.png](u)"));
    expect(uploadImage).toHaveBeenCalledTimes(3);
  });

  it("offers no image button where images cannot be uploaded", () => {
    render(<Harness />);
    expect(screen.queryByRole("button", { name: "插入圖片" })).toBeNull();
  });

  it("can sit under a label of its own, show an error and report leaving the box", () => {
    const onBlur = vi.fn();
    render(<MarkdownInput id="desc" label="題目描述" hideLabel error="必填" value="" onChange={() => {}} onBlur={onBlur} />);
    const field = screen.getByRole("textbox", { name: "題目描述" });
    expect(field).toHaveAttribute("id", "desc");
    expect(field).toHaveAccessibleDescription("必填");
    expect(field).toBeInvalid();
    expect(screen.queryByText("題目描述", { selector: "span" })).toBeNull();
    fireEvent.blur(field);
    expect(onBlur).toHaveBeenCalled();
  });

  it("can leave out the preview where the text is already shown laid out", () => {
    render(<MarkdownInput label="題幹" preview={false} value="甲" onChange={() => {}} />);
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByRole("toolbar", { name: "格式" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "題幹" })).toHaveValue("甲");
  });
});

it("preserves typing and overlapping image uploads", async () => {
  const uploadImage = async (file: File) => ({ url: "u", markdown: file.name, contentType: file.type, size: file.size });
  render(<Harness initial="甲" wrap={(node) => <MarkdownImageUploadProvider uploadImage={uploadImage}>{node}</MarkdownImageUploadProvider>} />);
  for (const name of ["one.png", "two.png"]) {
    fireEvent.drop(box(), { dataTransfer: { files: [new File(["x"], name, { type: "image/png" })] } });
  }
  fireEvent.change(box(), { target: { value: "甲乙" } });
  await waitFor(() => expect(box()).toHaveValue("甲乙\none.png\ntwo.png\n"));
});
