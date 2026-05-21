import * as vscode from 'vscode';
import { LatexCompiler } from './compiler';
import { PdfPreviewPanel } from './preview';

let compiler: LatexCompiler;
let debounceTimer: ReturnType<typeof setTimeout> | undefined;

export function activate(context: vscode.ExtensionContext) {
  compiler = new LatexCompiler();

  context.subscriptions.push(
    vscode.commands.registerCommand('liveLaTeX.openPreview', () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || editor.document.languageId !== 'latex') {
        vscode.window.showWarningMessage('Open a .tex file first.');
        return;
      }
      PdfPreviewPanel.createOrShow(context.extensionUri, editor.document.fileName);
      triggerCompile(editor.document.fileName);
    }),

    vscode.commands.registerCommand('liveLaTeX.compile', () => {
      const editor = vscode.window.activeTextEditor;
      if (editor?.document.languageId === 'latex') {
        triggerCompile(editor.document.fileName);
      }
    }),

    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (doc.languageId !== 'latex') return;
      const config = vscode.workspace.getConfiguration('liveLaTeX');
      if (!config.get('compileOnSave', true)) return;
      if (!PdfPreviewPanel.currentPanel) return;
      triggerCompile(doc.fileName);
    }),

    vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.document.languageId !== 'latex') return;
      const config = vscode.workspace.getConfiguration('liveLaTeX');
      if (!config.get('compileOnType', false)) return;
      if (!PdfPreviewPanel.currentPanel) return;

      const delay: number = config.get('debounceMs', 1500);
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        triggerCompile(event.document.fileName);
      }, delay);
    })
  );
}

async function triggerCompile(texFile: string) {
  const panel = PdfPreviewPanel.currentPanel;
  if (!panel) return;

  panel.setStatus('compiling');

  const result = await compiler.compile(texFile);

  if (result.success && result.pdfPath) {
    panel.updatePdf(result.pdfPath);
    panel.setStatus('success');
  } else {
    panel.setStatus('error', 'Compilation failed');
    panel.showError(result.log);
  }
}

export function deactivate() {
  compiler?.dispose();
  clearTimeout(debounceTimer);
}
