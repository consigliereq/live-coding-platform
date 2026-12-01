import { Worker } from 'bullmq';
import { RUN_QUEUE, type ExecuteRequest, type RunResult } from '@lcp/shared';
import { execute } from './executor.js';

/** Воркер очереди: API кладёт задания в Redis, runner их выполняет и возвращает RunResult. */
export function startWorker() {
  const url = new URL(process.env.REDIS_URL ?? 'redis://localhost:6379');
  const concurrency = Number(process.env.RUNNER_CONCURRENCY ?? 4);

  const worker = new Worker<ExecuteRequest, RunResult>(RUN_QUEUE, (job) => execute(job.data), {
    connection: { host: url.hostname, port: Number(url.port || 6379) },
    concurrency,
  });

  worker.on('ready', () => console.log(`runner: слушаю очередь "${RUN_QUEUE}", параллельно до ${concurrency} запусков`));
  worker.on('completed', (job, result) =>
    console.log(`runner: задача ${job.id} (${job.data.language}) → ${result.status}, ${result.timeMs} мс`),
  );
  worker.on('failed', (job, err) => console.error(`runner: задача ${job?.id} упала:`, err.message));
  worker.on('error', (err) => console.error('runner: ошибка соединения с Redis:', err.message));

  const shutdown = async () => {
    console.log('runner: останавливаюсь…');
    await worker.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  return worker;
}
