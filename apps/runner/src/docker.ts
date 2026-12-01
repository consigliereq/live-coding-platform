import { spawn } from 'node:child_process';

export interface DockerResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timeMs: number;
  timedOut: boolean;
  outputExceeded: boolean;
}

export interface DockerOptions {
  input?: string;
  timeoutMs?: number;
  maxOutputBytes?: number;
  /** Вызывается при таймауте или переполнении вывода: должен убить контейнер. */
  onLimit?: () => void | Promise<void>;
}

/** Запускает docker CLI и собирает вывод с ограничениями по времени и объёму. */
export function docker(args: string[], opts: DockerOptions = {}): Promise<DockerResult> {
  const { input, timeoutMs, maxOutputBytes = Infinity, onLimit } = opts;

  return new Promise((resolve, reject) => {
    const started = performance.now();
    const child = spawn('docker', args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });

    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let outBytes = 0;
    let errBytes = 0;
    let timedOut = false;
    let outputExceeded = false;
    let limitHit = false;

    const hitLimit = () => {
      if (limitHit) return;
      limitHit = true;
      Promise.resolve(onLimit?.()).finally(() => child.kill());
    };

    const timer = timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          hitLimit();
        }, timeoutMs)
      : undefined;

    child.stdout.on('data', (chunk: Buffer) => {
      if (outBytes + chunk.length > maxOutputBytes) {
        outputExceeded = true;
        hitLimit();
        return;
      }
      outBytes += chunk.length;
      out.push(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (errBytes + chunk.length > maxOutputBytes) {
        outputExceeded = true;
        hitLimit();
        return;
      }
      errBytes += chunk.length;
      err.push(chunk);
    });

    child.on('error', (e) => {
      if (timer) clearTimeout(timer);
      reject(new Error(`Не удалось запустить docker: ${e.message}`));
    });

    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      resolve({
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
        exitCode: code,
        timeMs: Math.round(performance.now() - started),
        timedOut,
        outputExceeded,
      });
    });

    child.stdin.on('error', () => {
      /* программа могла не читать stdin — это нормально */
    });
    child.stdin.end(input ?? '');
  });
}
