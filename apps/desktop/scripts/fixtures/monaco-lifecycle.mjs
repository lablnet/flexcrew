import { editor } from 'monaco-editor/editor/editor.api.js';
import 'monaco-editor/editor/contrib/suggest/browser/suggestController.js';
import { createInstantHoverDelegate } from 'monaco-editor/base/browser/ui/hover/hoverDelegateFactory.js';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker&inline';

globalThis.MonacoEnvironment = { getWorker: () => new EditorWorker() };

/** Exercise the global factory after the diff editor that last installed it has been destroyed. */
window.monacoLifecycle = (async () => {
  const errors = [];
  window.addEventListener('error', event => errors.push(event.message));
  window.addEventListener('unhandledrejection', event => errors.push(String(event.reason)));
  const container = () => {
    const element = document.createElement('div');
    element.style.cssText = 'width:600px;height:200px';
    document.body.append(element);
    return element;
  };
  const fileContainer = container();
  const file = editor.create(fileContainer, { value: 'hello', language: 'plaintext' });
  try {
    for (let cycle = 0; cycle < 3; cycle++) {
      const diffContainer = container();
      const original = editor.createModel('before', 'plaintext');
      const modified = editor.createModel('after', 'plaintext');
      const diff = editor.createDiffEditor(diffContainer);
      diff.setModel({ original, modified });
      await new Promise(resolve => {
        if (diff.getLineChanges() !== null) return resolve();
        const subscription = diff.onDidUpdateDiff(() => {
          subscription.dispose();
          resolve();
        });
      });
      diff.dispose();
      original.dispose();
      modified.dispose();
      diffContainer.remove();
      // The suggest widget and context menus use this same factory. Calling it directly makes
      // the lifecycle regression deterministic instead of depending on idle-callback timing.
      createInstantHoverDelegate().dispose();
      file.trigger('regression', 'editor.action.triggerSuggest', {});
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (errors.length) throw new Error(errors.join('\n'));
    return 'Monaco survives repeated diff disposal and suggestion creation';
  } finally {
    const model = file.getModel();
    file.dispose();
    model?.dispose();
    fileContainer.remove();
  }
})();
