import { Injectable, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { Queue, QueueEvents } from 'bullmq';
// Только типы: в рантайме API не загружает пакет @lcp/shared
import type { ExecuteRequest, RunResult } from '@lcp/shared' with { 'resolution-mode': 'import' };

/** Должно совпадать с RUN_QUEUE из packages/shared. */
const RUN_QUEUE = 'code-runs';
const WAIT_TIMEOUT_MS = 120_000;

/** Отправляет задания в очередь runner'а и ждёт результат. */
@Injectable()
export class RunnerQueueService implements OnModuleDestroy {
  private readonly connection = (() => {
    const url = new URL(process.env.REDIS_URL ?? 'redis://localhost:6379');
    return { host: url.hostname, port: Number(url.port || 6379) };
  })();

  private readonly queue = new Queue<ExecuteRequest, RunResult>(RUN_QUEUE, { connection: this.connection });
  private readonly events = new QueueEvents(RUN_QUEUE, { connection: this.connection });

  async execute(jobId: string, request: ExecuteRequest): Promise<RunResult> {
    const job = await this.queue.add('execute', request, {
      jobId,
      removeOnComplete: { age: 3600 },
      removeOnFail: { age: 24 * 3600 },
    });
    try {
      return await job.waitUntilFinished(this.events, WAIT_TIMEOUT_MS);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (message.includes('timed out')) {
        throw new ServiceUnavailableException('Runner не ответил вовремя. Он запущен?');
      }
      throw e;
    }
  }

  async onModuleDestroy() {
    await Promise.allSettled([this.queue.close(), this.events.close()]);
  }
}
