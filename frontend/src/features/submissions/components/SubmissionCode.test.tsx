import { render, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import { SubmissionCode } from "./SubmissionCode";

it.each(["c", "cpp", "java", "python"])("shows %s as text with matching line numbers and syntax", async (language) => {
  const code = '  return "<img src=x>"\n\n';
  const { container, rerender } = render(<SubmissionCode language={language} code={code} label="Code" />);
  expect(container.querySelector("code")?.textContent).toBe(code);
  await waitFor(() => expect(container.querySelector(".hljs-keyword")).toHaveTextContent("return"));
  expect(container.querySelector("img")).toBeNull();
  expect(container.querySelector("code")?.textContent).toBe(code);
  expect(container.querySelector("[aria-hidden]")?.textContent).toBe("1\n2\n3");
  rerender(<SubmissionCode language="unknown" code={code} label="Code" />);
  expect(container.querySelector("code")?.textContent).toBe(code);
  expect(container.querySelector("code span")).toBeNull();
});
