import { render, within } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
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
