// Monaco собирается локально (без CDN), воркеры — через Vite.
import * as monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import TsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';

self.MonacoEnvironment = {
  getWorker(_workerId: string, label: string) {
    if (label === 'typescript' || label === 'javascript') return new TsWorker();
    return new EditorWorker();
  },
};

monaco.editor.defineTheme('livecode', {
  base: 'vs-dark',
  inherit: true,
  rules: [],
  colors: {
    'editor.background': '#0f1115',
    'editor.lineHighlightBackground': '#161a22',
    'editorLineNumber.foreground': '#5c6473',
    'editorLineNumber.activeForeground': '#9aa3b2',
  },
});

export { monaco };

// Monaco отменяет отложенные задачи при закрытии редактора и бросает Canceled — это не ошибка.
window.addEventListener('unhandledrejection', (e) => {
  if ((e.reason as { name?: string } | undefined)?.name === 'Canceled') e.preventDefault();
});
