import { useEffect, useRef } from 'react';
import { MonacoBinding } from 'y-monaco';
import type { Awareness } from 'y-protocols/awareness';
import type * as Y from 'yjs';
import { monaco } from './monaco';

interface Props {
  text: Y.Text;
  awareness: Awareness;
  language: string;
  readOnly?: boolean;
  fontSize?: number;
  onReady?: (editor: monaco.editor.IStandaloneCodeEditor) => void;
}

/** Monaco, привязанный к Y.Text: правки и курсоры синхронизируются между участниками. */
export function CollabEditor({ text, awareness, language, readOnly, fontSize = 14, onReady }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);

  useEffect(() => {
    if (!host.current) return;
    const model = monaco.editor.createModel('', language);
    const editor = monaco.editor.create(host.current, {
      model,
      theme: 'livecode',
      automaticLayout: true,
      fontFamily: "'JetBrains Mono', monospace",
      fontSize,
      lineHeight: 24,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      tabSize: 4,
      padding: { top: 12 },
      readOnly,
      wordWrap: language === 'markdown' ? 'on' : 'off',
    });
    const binding = new MonacoBinding(text, model, new Set([editor]), awareness);
    editorRef.current = editor;
    onReady?.(editor);
    return () => {
      binding.destroy();
      editor.dispose();
      model.dispose();
      editorRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, awareness]);

  useEffect(() => {
    const model = editorRef.current?.getModel();
    if (model) monaco.editor.setModelLanguage(model, language);
  }, [language]);

  useEffect(() => {
    editorRef.current?.updateOptions({ readOnly });
  }, [readOnly]);

  return <div ref={host} className="editor-host" />;
}

/** Цвет и имя чужих курсоров: y-monaco вешает классы yRemoteSelection-<clientId>. */
export function useRemoteCursorStyles(awareness: Awareness | undefined) {
  useEffect(() => {
    if (!awareness) return;
    const style = document.createElement('style');
    document.head.appendChild(style);
    const render = () => {
      const css: string[] = [];
      awareness.getStates().forEach((state, id) => {
        const user = (state as { user?: { name: string; color: string } }).user;
        if (!user || id === awareness.clientID) return;
        const color = /^#[0-9a-f]{6}$/i.test(user.color) ? user.color : '#7aa7ff';
        const name = user.name.replace(/["\\\n]/g, '').slice(0, 30);
        css.push(
          `.yRemoteSelection-${id}{background-color:${color}}`,
          `.yRemoteSelectionHead-${id}{border-color:${color}}`,
          `.yRemoteSelectionHead-${id}::after{content:"${name}";position:absolute;top:-16px;left:-2px;padding:0 6px;border-radius:4px;background:${color};color:#0b0d12;font:600 11px/16px Inter,sans-serif;white-space:nowrap;pointer-events:none}`,
        );
      });
      style.textContent = css.join('\n');
    };
    awareness.on('change', render);
    render();
    return () => {
      awareness.off('change', render);
      style.remove();
    };
  }, [awareness]);
}
