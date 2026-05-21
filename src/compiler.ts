import * as vscode from 'vscode';
import * as cp from 'child_process';
import * as path from 'path';
import * as fs from 'fs';

export interface CompileResult {
  success: boolean;
  pdfPath?: string;
  log: string;
}

export class LatexCompiler {
  private activeProcess: cp.ChildProcess | null = null;

  async compile(texFilePath: string): Promise<CompileResult> {
    if (this.activeProcess) {
      this.activeProcess.kill();
      this.activeProcess = null;
    }

    const config = vscode.workspace.getConfiguration('liveLaTeX');
    const tectonicPath: string = config.get('tectonicPath', 'tectonic');
    const dir = path.dirname(texFilePath);
    const baseName = path.basename(texFilePath, path.extname(texFilePath));
    const pdfPath = path.join(dir, baseName + '.pdf');

    return new Promise((resolve) => {
      const proc = cp.spawn(tectonicPath, [texFilePath], { cwd: dir });
      this.activeProcess = proc;

      let log = '';

      proc.stdout.on('data', (d) => { log += d.toString(); });
      proc.stderr.on('data', (d) => { log += d.toString(); });

      proc.on('close', (code) => {
        this.activeProcess = null;
        if (code === 0 && fs.existsSync(pdfPath)) {
          resolve({ success: true, pdfPath, log });
        } else {
          resolve({ success: false, log });
        }
      });

      proc.on('error', (err) => {
        this.activeProcess = null;
        resolve({ success: false, log: `Failed to spawn tectonic: ${err.message}\n${log}` });
      });
    });
  }

  dispose() {
    if (this.activeProcess) {
      this.activeProcess.kill();
    }
  }
}
