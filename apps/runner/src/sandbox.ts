import { randomUUID } from 'node:crypto';
import { LIMITS } from '@lcp/shared';
import { docker, type DockerResult } from './docker.js';
import type { LanguageSpec } from './languages.js';

/**
 * Одноразовый изолированный контейнер.
 * Контейнер стартует с `sleep`, код записывается и выполняется через `docker exec`,
 * после работы контейнер удаляется.
 */
export class Sandbox {
  readonly name = `lcp-sbx-${randomUUID().slice(0, 12)}`;
  private alive = false;

  constructor(private readonly spec: LanguageSpec) {}

  get isAlive() {
    return this.alive;
  }

  async start(): Promise<void> {
    const args = [
      'run', '-d',
      '--name', this.name,
      '--label', 'lcp.sandbox=1',
      // изоляция
      '--network', 'none',
      '--read-only',
      '--tmpfs', '/sandbox:rw,exec,nosuid,size=64m,mode=1777',
      '--tmpfs', '/tmp:rw,exec,nosuid,size=64m,mode=1777',
      '--user', '65534:65534',
      '--cap-drop', 'ALL',
      '--security-opt', 'no-new-privileges',
      // лимиты
      '--memory', `${LIMITS.memoryMb}m`,
      '--memory-swap', `${LIMITS.memoryMb}m`,
      '--cpus', String(LIMITS.cpus),
      '--pids-limit', String(this.spec.pidsLimit),
      '--ulimit', 'fsize=16777216:16777216',
      // окружение
      '--workdir', '/sandbox',
      '-e', 'HOME=/tmp',
      '-e', 'PYTHONDONTWRITEBYTECODE=1',
      this.spec.image,
      'sleep', '3600',
    ];
    const r = await docker(args, { timeoutMs: 30_000 });
    if (r.exitCode !== 0) {
      throw new Error(`Не удалось запустить песочницу (${this.spec.image}): ${r.stderr.trim()}`);
    }
    this.alive = true;
  }

  async writeFile(fileName: string, content: string): Promise<void> {
    const r = await docker(['exec', '-i', this.name, 'sh', '-c', `cat > /sandbox/${fileName}`], {
      input: content,
      timeoutMs: 10_000,
    });
    if (r.exitCode !== 0) {
      throw new Error(`Не удалось записать код в песочницу: ${r.stderr.trim()}`);
    }
  }

  /** Выполняет команду внутри контейнера. При таймауте или переполнении вывода контейнер уничтожается. */
  exec(command: string, stdin: string, timeoutMs: number): Promise<DockerResult> {
    return docker(['exec', '-i', this.name, 'sh', '-c', command], {
      input: stdin,
      timeoutMs,
      maxOutputBytes: LIMITS.maxOutputBytes,
      onLimit: () => this.destroy(),
    });
  }

  async destroy(): Promise<void> {
    if (!this.alive) return;
    this.alive = false;
    await docker(['rm', '-f', this.name], { timeoutMs: 15_000 }).catch(() => undefined);
  }
}
