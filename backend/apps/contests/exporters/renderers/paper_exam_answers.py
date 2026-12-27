"""Render choice and open answers for the paper report."""
from django.utils.html import escape

from ..utils import inline_markdown, render_markdown


class PaperAnswerMixin:
    def _render_choice_question(self, question, answer):
        """Render choice options + answer summary line."""
        options = question.options or []

        # Normalize student selection to set of int indices
        student_indices = set()
        if answer and answer.answer:
            sel = answer.answer.get('selected')
            if sel is not None:
                if isinstance(sel, list):
                    student_indices = set(sel)
                else:
                    student_indices = {sel}

        # Correct answers — only on copies that carry the answer key
        correct_indices = set()
        if self.include_answer_key:
            correct_answer = question.correct_answer
            if correct_answer is not None:
                if isinstance(correct_answer, list):
                    correct_indices = set(correct_answer)
                else:
                    correct_indices = {correct_answer}

        has_ans = bool(student_indices)

        lines = ['<div class="question-options">']

        for i, opt in enumerate(options):
            letter = self.OPTION_LETTERS[i] if i < len(self.OPTION_LETTERS) else str(i)
            opt_text = opt if isinstance(opt, str) else str(opt)

            is_selected = i in student_indices
            is_correct = i in correct_indices

            css_classes = ['option-row']
            if self.include_grading and not self.include_answer_key:
                # Without the key, only the student's own pick is marked right or wrong.
                if is_selected:
                    css_classes.append('option-correct-selected' if answer and answer.is_correct else 'option-wrong-selected')
            elif self.include_grading:
                if is_selected and is_correct:
                    css_classes.append('option-correct-selected')
                elif is_selected and not is_correct:
                    css_classes.append('option-wrong-selected')
                elif is_correct:
                    css_classes.append('option-correct')
            elif is_selected:
                css_classes.append('option-selected')

            cls_str = ' '.join(css_classes)

            markers = []
            if is_selected:
                sel_label = self.get_label('your_choice')
                markers.append(f'<span class="option-marker-text marker-selected">{sel_label}</span>')
            if self.include_answer_key and is_correct:
                cor_label = self.get_label('correct')
                markers.append(f'<span class="option-marker-text marker-correct">{cor_label}</span>')

            marker_html = f'<span class="option-markers">{"".join(markers)}</span>' if markers else ''

            lines.append(
                f'<div class="{cls_str}">'
                f'<span class="option-letter">{letter}.</span>'
                f'<span class="option-text">{inline_markdown(opt_text)}</span>'
                f'{marker_html}'
                f'</div>'
            )

        lines.append('</div>')

        student_letters = {self._index_to_letter(idx) for idx in student_indices}

        if self.include_answer_key:
            correct_letters = {self._index_to_letter(idx) for idx in correct_indices}
            if has_ans or correct_letters:
                lines.append(self._render_choice_answer_summary(
                    student_letters, correct_letters, student_indices == correct_indices and has_ans
                ))
        elif has_ans:
            # Answer-only mode: just show what the student picked
            your_label = self.get_label('your_answer')
            student_str = ', '.join(sorted(student_letters))
            lines.append(f'<div class="choice-answer-summary">{your_label}: <strong>{student_str}</strong></div>')

        explanation = question.explanation
        if self.include_answer_key and explanation:
            explanation_label = self.get_label('explanation', '詳解')
            lines.append(
                f'<div class="answer-block answer-block-reference">'
                f'<div class="answer-block-label">{explanation_label}</div>'
                f'<div class="answer-block-content">{render_markdown(explanation)}</div>'
                f'</div>'
            )

        return '\n'.join(lines)

    def _render_choice_answer_summary(self, student_letters, correct_letters, is_match):
        """Render a compact summary: Your answer: B · Correct answer: D"""
        student_str = ', '.join(sorted(student_letters)) if student_letters else '—'
        correct_str = ', '.join(sorted(correct_letters)) if correct_letters else ''

        val_class = 'choice-summary-correct' if is_match else 'choice-summary-wrong'

        your_label = self.get_label('your_answer')
        correct_label = self.get_label('reference_answer') # or correct_answer

        parts = ['<div class="choice-answer-summary">']
        parts.append(f'{your_label}: <strong class="{val_class}">{student_str}</strong>')
        if correct_str:
            parts.append(f' &nbsp;·&nbsp; {correct_label}: <strong class="choice-summary-correct">{correct_str}</strong>')
        parts.append('</div>')
        return ''.join(parts)

    def _index_to_letter(self, idx):
        """Convert 0-based index to letter (0→A, 1→B, ...)."""
        if isinstance(idx, int) and 0 <= idx < len(self.OPTION_LETTERS):
            return self.OPTION_LETTERS[idx]
        return str(idx)

    def _render_subjective_question(self, question, answer):
        """Render subjective question with answer comparison."""
        lines = ['<div class="answer-compare">']

        student_text = ''
        if answer and answer.answer:
            student_text = answer.answer.get('text', '')

        if student_text:
            ans_label = self.get_label('your_answer')
            is_plain_text = question.answer_format == 'plain_text'
            student_html = escape(student_text) if is_plain_text else render_markdown(student_text)
            content_class = 'answer-block-content'
            if is_plain_text:
                content_class += ' answer-block-content-plain-text'
            lines.append(
                f'<div class="answer-block answer-block-student">'
                f'<div class="answer-block-label">{ans_label}</div>'
                f'<div class="{content_class}">{student_html}</div>'
                f'</div>'
            )

        # Reference answer — only on copies that carry the answer key
        reference_answer = question.correct_answer
        if self.include_answer_key and reference_answer:
            ref_label = self.get_label('reference_answer')
            ref_text = reference_answer
            ref_html = render_markdown(ref_text) if isinstance(ref_text, str) else str(ref_text)
            lines.append(
                f'<div class="answer-block answer-block-reference">'
                f'<div class="answer-block-label">{ref_label}</div>'
                f'<div class="answer-block-content">{ref_html}</div>'
                f'</div>'
            )

        explanation = question.explanation
        if self.include_answer_key and explanation:
            explanation_label = self.get_label('explanation', '詳解')
            lines.append(
                f'<div class="answer-block answer-block-reference">'
                f'<div class="answer-block-label">{explanation_label}</div>'
                f'<div class="answer-block-content">{render_markdown(explanation)}</div>'
                f'</div>'
            )

        lines.append('</div>')
        return '\n'.join(lines)

    @staticmethod
    def _has_answer(answer) -> bool:
        """Check if an ExamAnswer actually has content."""
        if not answer or not answer.answer:
            return False
        data = answer.answer
        if isinstance(data, dict):
            if 'selected' in data:
                sel = data['selected']
                if isinstance(sel, list):
                    return len(sel) > 0
                return sel is not None and sel != ''
            if 'text' in data:
                return bool(data['text'])
        return False
