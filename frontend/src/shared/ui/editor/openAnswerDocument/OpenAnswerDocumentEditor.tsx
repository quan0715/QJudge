import { Add } from "@popcornt/ui";
import { Undo, Redo, CodeBracketsIcon as Code, TextAlignLeft, FunctionMath, TextFont } from "@/shared/ui/kit/FormatIcons";
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { AppShellRailGroup, AppShellRailButton, Button as KitButton, Tooltip } from '@/shared/ui/kit';
import Placeholder from '@tiptap/extension-placeholder';
import { EditorContent, useEditor } from '@tiptap/react';
import type { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { OpenAnswerDocument } from '@/core/entities/contest.entity';
import { normalizeOpenAnswerDocument } from './openAnswerDocument';
import { documentToTiptap, tiptapToDocument, MATH_BLOCK_NAME, MATH_INLINE_NAME } from './openAnswerTiptap';
import FormulaEditorModal from './FormulaEditorModal';
import { MathInlineExtension, MathBlockExtension } from './MathInlineExtension';
import styles from './OpenAnswerDocumentEditor.module.scss';

interface OpenAnswerDocumentEditorProps {
  variant?: 'default' | 'paper';
  value?: OpenAnswerDocument | null;
  onChange: (value: OpenAnswerDocument) => void;
  onBlur?: () => void;
  readOnly?: boolean;
  ariaLabel?: string;
  placeholder?: string;
  toolbarTitle?: string;
  toolbarTarget?: HTMLElement | null;
  'data-testid'?: string;
}
const choices = [
  { kind: 'text', icon: TextAlignLeft },
  { kind: 'code', icon: Code },
  { kind: 'block', icon: FunctionMath },
  { kind: 'inline', icon: TextFont },
] as const;
type InsertKind = typeof choices[number]['kind'];
function findMath(editor: Editor, id: string) {
  let found: { pos: number; size: number; latex: string } | null = null;
  editor.state.doc.descendants((node, pos) => {
    if (node.attrs.id === id && [MATH_INLINE_NAME, MATH_BLOCK_NAME].includes(node.type.name)) found = { pos, size: node.nodeSize, latex: node.attrs.latex };
  });
  return found as { pos: number; size: number; latex: string } | null;
}
function floatingPosition(editor: Editor, pos: number, height: number, preferredWidth = 448, anchorNode = false) {
  const nodeElement = anchorNode ? editor.view.nodeDOM(pos) : null;
  const coords = nodeElement instanceof HTMLElement ? nodeElement.getBoundingClientRect() : editor.view.coordsAtPos(pos);
  const bounds = editor.view.dom.getBoundingClientRect();
  const width = Math.min(preferredWidth, window.innerWidth - 32, bounds.width);
  return { position: 'fixed' as const, width, left: Math.max(16, bounds.left, Math.min(coords.left, bounds.right - width, window.innerWidth - width - 16)), top: Math.max(16, Math.min(coords.bottom + 8, window.innerHeight - height - 16)) };
}
export function OpenAnswerDocumentEditor({ variant = 'default', toolbarTarget, toolbarTitle, value, onChange, onBlur, readOnly = false, ariaLabel = '開放題作答區', placeholder = '直接開始寫，或輸入 / 插入內容', 'data-testid': dataTestId }: OpenAnswerDocumentEditorProps) {
  const { t } = useTranslation("contest");
  const insertLabel = t("studentWorkspace.editorTools.insert", "插入內容");
  const normalized = useMemo(() => normalizeOpenAnswerDocument(value), [value]);
  const [menu, setMenu] = useState<{ from: number; to: number } | null>(null);
  const [panel, setPanel] = useState<{ id: string; latex: string } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const openHelper = useCallback((id: string, latex: string) => setPanel({ id, latex }), []);
  const editor = useEditor({
    editable: !readOnly,
    extensions: [
      StarterKit.configure({ heading: false, bulletList: false, orderedList: false, blockquote: false, codeBlock: { enableTabIndentation: true }, horizontalRule: false, bold: false, italic: false, strike: false, code: false, link: false, underline: false }),
      Placeholder.configure({
        placeholder: ({ editor: current }) => {
          const attrs = current.options.editorProps.attributes;
          return typeof attrs === "object" ? attrs["data-hint"] ?? "" : "";
        },
      }),
      MathInlineExtension.configure({ onEdit: openHelper }),
      MathBlockExtension.configure({ onEdit: openHelper }),
    ],
    content: documentToTiptap(normalized),
    editorProps: {
      attributes: { class: styles.editorSurface, 'data-hint': placeholder, 'aria-label': ariaLabel, role: 'textbox', 'aria-multiline': 'true' },
      handleTextInput: (view, from, to, text) => {
        if (text !== '/' || !view.editable || view.composing || view.state.doc.resolve(from).parent.type.spec.code) return false;
        const before = view.state.doc.resolve(from).parent.textBetween(0, view.state.doc.resolve(from).parentOffset);
        if (!before || /\s$/.test(before)) { setMenu({ from, to }); return true; }
        return false;
      },
    },
  });
  useEffect(() => {
    if (!editor) return;
    const handler = () => onChange(tiptapToDocument(editor.getJSON()));
    editor.on('update', handler);
    return () => { editor.off('update', handler); };
  }, [editor, onChange]);
  useEffect(() => {
    if (!editor) return;
    // Compare persisted content, not generated node IDs or Tiptap normalization.
    if (JSON.stringify(tiptapToDocument(editor.getJSON())) !== JSON.stringify(normalized)) {
      editor.commands.setContent(documentToTiptap(normalized), { emitUpdate: false });
    }
  }, [editor, normalized]);
  useLayoutEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const { editorProps } = editor.options;
    editor.setOptions({ editorProps: { ...editorProps, attributes: {
      ...editorProps.attributes, "aria-label": ariaLabel, "data-hint": placeholder,
    } } });
    editor.view.dispatch(editor.state.tr.setMeta("addToHistory", false));
  }, [editor, placeholder, ariaLabel]);
  useEffect(() => { editor?.setEditable(!readOnly, false); }, [editor, readOnly]);
  useEffect(() => {
    if (!menu) return;
    const frame = requestAnimationFrame(() => menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus());
    return () => cancelAnimationFrame(frame);
  }, [menu]);
  // TipTap's focus command may wait a frame, dropping keys typed as the menu closes.
  const restoreFocus = () => { setMenu(null); editor?.view.focus(); };
  const insert = (kind: InsertKind) => {
    if (!editor || readOnly || !menu) return;
    const { from, to } = menu;
    const selected = editor.state.doc.nodeAt(from);
    const selectedMath = selected && [MATH_BLOCK_NAME, MATH_INLINE_NAME].includes(selected.type.name);
    const cursor = editor.state.doc.resolve(from);
    const afterCode = cursor.parent.type.name === 'codeBlock';
    const at = afterCode ? cursor.after() : selectedMath ? from + selected.nodeSize : from;
    const range = { from: at, to: selectedMath || afterCode ? at : to };
    const inParagraph = editor.state.doc.resolve(at).parent.type.name === 'paragraph';
    if (kind === 'code') {
      const text = editor.state.doc.textBetween(range.from, range.to, '\n');
      editor.chain().insertContentAt(range, {
        type: 'codeBlock', content: text ? [{ type: 'text', text }] : [],
      }).scrollIntoView().run();
      restoreFocus();
      return;
    }
    if (kind === 'text') {
      if (inParagraph) editor.chain().setTextSelection(at).splitBlock().scrollIntoView().run();
      else editor.chain().insertContentAt(at, { type: 'paragraph' }).setTextSelection(at + 1).scrollIntoView().run();
      restoreFocus();
      return;
    }
    setMenu(null);
    const id = crypto.randomUUID();
    const math = { type: kind === 'block' ? MATH_BLOCK_NAME : MATH_INLINE_NAME, attrs: { id, latex: '' } };
    const content = kind === 'inline' && !inParagraph ? { type: 'paragraph', content: [math] } : math;
    editor.chain().insertContentAt(range, content).run();
    const inserted = findMath(editor, id);
    if (inserted) { editor.commands.setNodeSelection(inserted.pos); setPanel({ id, latex: '' }); }
  };
  const panelTarget = panel && editor ? findMath(editor, panel.id) : null;
  const submitFormula = (latex: string) => {
    if (!editor || !panelTarget || readOnly) return;
    editor.view.dispatch(editor.state.tr.setNodeMarkup(panelTarget.pos, undefined, { ...editor.state.doc.nodeAt(panelTarget.pos)?.attrs, latex }));
  };
  const removeFormula = () => {
    if (!editor || !panelTarget || readOnly) return;
    const { pos, size } = panelTarget;
    if (editor.state.doc.nodeAt(pos)?.type.name === MATH_BLOCK_NAME) editor.commands.insertContentAt({ from: pos, to: pos + size }, { type: 'paragraph' });
    else editor.commands.deleteRange({ from: pos, to: pos + size });
  };
  const tools = [
    { label: insertLabel, icon: Add, expanded: !!menu, run: () => {
      if (editor) setMenu({ from: editor.state.selection.from, to: editor.state.selection.to });
    } },
    { label: t("studentWorkspace.editorTools.undo", "復原"), icon: Undo, run: () => editor?.chain().focus().undo().run() },
    { label: t("studentWorkspace.editorTools.redo", "重做"), icon: Redo, run: () => editor?.chain().focus().redo().run() },
  ];
  const Toolbar = toolbarTarget ? AppShellRailGroup : "div";
  const toolbar = (
    <Toolbar className={toolbarTarget ? undefined : styles.toolbar} data-exam-tour="writing" role="group" aria-label={toolbarTitle ?? t("studentWorkspace.editorTools.toolbar", "作答工具列")}>
      {!toolbarTarget && toolbarTitle && <span className={styles.toolbarTitle}>{toolbarTitle}</span>}
      {tools.map(({ label, icon: Icon, run, expanded }) => toolbarTarget ? (
        <AppShellRailButton key={label} label={label} icon={<Icon size={18} aria-hidden="true" />}
          aria-expanded={expanded} aria-haspopup={expanded == null ? undefined : "menu"}
          onMouseDown={event => event.preventDefault()} onClick={run} />
      ) : (
        <Tooltip key={label} label={label} side="bottom">
          <KitButton
            kind="ghost"
            aria-label={label}
            aria-expanded={expanded}
            aria-haspopup={expanded == null ? undefined : "menu"}
            onMouseDown={event => event.preventDefault()}
            onClick={run}
          >
            <Icon size={16} aria-hidden="true" />
          </KitButton>
        </Tooltip>
      ))}
    </Toolbar>
  );
  return <div className={`${styles.root} ${variant === 'paper' ? styles.paper : ''}`} data-testid={dataTestId} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget as globalThis.Node | null)) onBlur?.();
  }}>
    {!readOnly && (toolbarTarget ? createPortal(toolbar, toolbarTarget) : toolbar)}
    <div className={styles.sheet}><EditorContent editor={editor}/></div>
    {menu && editor && !readOnly && <div ref={menuRef} className={styles.insertMenu} style={floatingPosition(editor, menu.from, 316, 312)} role="menu" aria-label={insertLabel} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as globalThis.Node | null)) setMenu(null); }} onKeyDown={event => {
      const buttons = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); buttons[(index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus(); }
      if (event.key === 'Escape') { event.preventDefault(); restoreFocus(); }
    }}>
      <div className={styles.menuHeading}>{insertLabel}</div>
      {choices.map(({ kind, icon: Icon }) => (
        <KitButton kind="ghost" role="menuitem" key={kind} className={styles.insertChoice} onClick={() => insert(kind)}>
          <span className={styles.choiceIcon} aria-hidden="true"><Icon size={18} /></span>
          <span>{t("studentWorkspace.editorTools." + kind)}
            <small>{t("studentWorkspace.editorTools." + kind + "Hint")}</small>
          </span>
        </KitButton>
      ))}
      <div className={styles.menuFooter}>
        <span>↑ ↓ {t("studentWorkspace.editorTools.choose")}</span>
        <span>↵ {insertLabel}</span>
        <span>Esc {t("studentWorkspace.editorTools.close")}</span>
      </div>
    </div>}
    <FormulaEditorModal key={panel?.id ?? 'closed'} open={!!panel && !!panelTarget && !readOnly} initialLatex={panel?.latex ?? ''} onClose={() => {
      if (editor && panel) {
        const target = findMath(editor, panel.id);
        if (target) {
          if (!target.latex) editor.commands.deleteRange({from: target.pos, to: target.pos + target.size});
          else {
            const after = target.pos + target.size;
            if (editor.state.doc.nodeAt(target.pos)?.type.name === MATH_BLOCK_NAME && editor.state.doc.nodeAt(after)?.type.name !== 'paragraph') editor.commands.insertContentAt(after, {type:'paragraph'});
            editor.commands.setTextSelection(Math.min(after + (editor.state.doc.nodeAt(target.pos)?.type.name === MATH_BLOCK_NAME ? 1 : 0), editor.state.doc.content.size));
          }
        }
      }
      setPanel(null); editor?.view.focus();
    }} onSubmit={submitFormula} onRemove={removeFormula} style={editor && panelTarget ? floatingPosition(editor, panelTarget.pos, 112, 448, true) : undefined}/>
  </div>;
}
export default OpenAnswerDocumentEditor;
