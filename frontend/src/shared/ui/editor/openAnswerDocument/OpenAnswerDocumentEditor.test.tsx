import { render, waitFor, within } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import { OpenAnswerDocumentRenderer } from './OpenAnswerDocumentRenderer';
import { OpenAnswerDocumentEditor } from './OpenAnswerDocumentEditor';

it('does not report an answer change when opening an empty document or changing read-only state', () => {
  const onChange = vi.fn();
  const { rerender } = render(<OpenAnswerDocumentEditor onChange={onChange}/>);
  expect(onChange).not.toHaveBeenCalled();
  rerender(<OpenAnswerDocumentEditor onChange={onChange} readOnly/>);
  expect(onChange).not.toHaveBeenCalled();
});

it('moves the writing tools between the rail and editor and clears them in read-only mode', () => {
  const rail = document.createElement('div');
  const onChange = vi.fn();
  const view = render(<OpenAnswerDocumentEditor variant="paper" toolbarTarget={rail} onChange={onChange} />);
  expect(within(rail).getAllByRole('button')).toHaveLength(3);
  expect(within(view.container).queryByRole('button')).toBeNull();
  view.rerender(<OpenAnswerDocumentEditor variant="paper" onChange={onChange} />);
  expect(rail).toBeEmptyDOMElement();
  expect(within(view.container).getAllByRole('button')).toHaveLength(3);
  view.rerender(<OpenAnswerDocumentEditor variant="paper" toolbarTarget={rail} readOnly onChange={onChange} />);
  expect(rail).toBeEmptyDOMElement();
  expect(within(view.container).queryByRole('button')).toBeNull();
  expect(onChange).not.toHaveBeenCalled();
});

it("updates translated editor labels without recreating the document or saving", () => {
  const onChange = vi.fn();
  const view = render(<OpenAnswerDocumentEditor onChange={onChange} placeholder="輸入" ariaLabel="作答" />);
  const field = view.getByRole("textbox", { name: "作答" });
  view.rerender(<OpenAnswerDocumentEditor onChange={onChange} placeholder="Write" ariaLabel="Answer" />);
  expect(view.getByRole("textbox", { name: "Answer" })).toBe(field);
  expect(field.querySelector("p")).toHaveAttribute("data-placeholder", "Write");
  expect(onChange).not.toHaveBeenCalled();
});

it("shows inline and standalone formulas in both read and edit views without saving", async () => {
  const document = {
    version: 1 as const,
    nodes: [
      { type: "paragraph" as const, children: [{ type: "text" as const, text: "Equation " }, { type: "math" as const, latex: "a^2" }] },
      { type: "paragraph" as const, children: [{ type: "math" as const, latex: "x=1" }] },
    ],
  };
  const onChange = vi.fn();
  const view = render(<OpenAnswerDocumentRenderer document={document} />);
  await waitFor(() => expect(view.container.querySelectorAll(".katex")).toHaveLength(2));
  expect(view.container.querySelectorAll(".katex-display")).toHaveLength(1);
  view.rerender(<OpenAnswerDocumentEditor value={document} onChange={onChange} />);
  await waitFor(() => expect(view.container.querySelectorAll(".katex")).toHaveLength(2));
  expect(view.container.querySelectorAll(".katex-display")).toHaveLength(1);
  expect(onChange).not.toHaveBeenCalled();
});
