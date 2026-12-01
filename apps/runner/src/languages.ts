import type { Language } from '@lcp/shared';

export interface LanguageSpec {
  /** Docker-образ, собирается из apps/runner/images/<dir>. */
  image: string;
  imageDir: string;
  fileName: string;
  /** Команда компиляции (для компилируемых языков). */
  compile?: string;
  run: string;
  /** Лимит процессов/потоков: JVM нужно больше потоков. */
  pidsLimit: number;
}

export const LANGUAGE_SPECS: Record<Language, LanguageSpec> = {
  python: {
    image: 'lcp-sandbox-python',
    imageDir: 'python',
    fileName: 'main.py',
    run: 'python3 -I main.py',
    pidsLimit: 64,
  },
  javascript: {
    image: 'lcp-sandbox-node',
    imageDir: 'node',
    fileName: 'main.js',
    run: 'node --max-old-space-size=192 main.js',
    pidsLimit: 64,
  },
  java: {
    image: 'lcp-sandbox-java',
    imageDir: 'java',
    fileName: 'Main.java',
    compile: 'javac -J-Xmx192m -J-XX:+UseSerialGC -J-XX:TieredStopAtLevel=1 Main.java',
    run: 'java -Xmx160m -Xss16m -XX:+UseSerialGC -XX:TieredStopAtLevel=1 Main',
    pidsLimit: 128,
  },
  cpp: {
    image: 'lcp-sandbox-cpp',
    imageDir: 'cpp',
    fileName: 'main.cpp',
    compile: 'g++ -O2 -std=c++20 -o main main.cpp',
    run: './main',
    pidsLimit: 64,
  },
};
