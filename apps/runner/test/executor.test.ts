import { describe, expect, it } from 'vitest';
import type { DockerResult } from '../src/docker.js';
import { normalizeOutput, statusOf } from '../src/executor.js';
import { LANGUAGE_SPECS } from '../src/languages.js';

const result = (patch: Partial<DockerResult>): DockerResult => ({
  stdout: '',
  stderr: '',
  exitCode: 0,
  timeMs: 10,
  timedOut: false,
  outputExceeded: false,
  ...patch,
});

describe('normalizeOutput — сравнение вывода с ожидаемым', () => {
  it('игнорирует \\r\\n, пробелы в конце строк и пустые строки в конце', () => {
    expect(normalizeOutput('1 2  \r\n3\t\r\n\r\n')).toBe('1 2\n3');
  });
  it('не трогает пробелы в начале и внутри строк', () => {
    expect(normalizeOutput('  a  b')).toBe('  a  b');
  });
  it('разные ответы остаются разными', () => {
    expect(normalizeOutput('0 1')).not.toBe(normalizeOutput('1 0'));
  });
});

describe('statusOf — статус запуска', () => {
  it('успех при коде 0', () => expect(statusOf(result({}))).toBe('success'));
  it('таймаут важнее кода выхода', () => expect(statusOf(result({ timedOut: true, exitCode: 137 }))).toBe('timeout'));
  it('переполнение вывода', () => expect(statusOf(result({ outputExceeded: true, exitCode: null }))).toBe('output_limit'));
  it('код 137 без таймаута — OOM killer', () => expect(statusOf(result({ exitCode: 137 }))).toBe('memory_limit'));
  it('ненулевой код — ошибка выполнения', () => expect(statusOf(result({ exitCode: 1 }))).toBe('runtime_error'));
});

describe('LANGUAGE_SPECS — настройки языков', () => {
  it('для компилируемых языков есть команда компиляции', () => {
    expect(LANGUAGE_SPECS.java.compile).toBeTruthy();
    expect(LANGUAGE_SPECS.cpp.compile).toBeTruthy();
    expect(LANGUAGE_SPECS.python.compile).toBeUndefined();
  });
  it('JVM получает больше потоков, чем остальные', () => {
    expect(LANGUAGE_SPECS.java.pidsLimit).toBeGreaterThan(LANGUAGE_SPECS.python.pidsLimit);
  });
  it('у Java файл называется Main.java', () => expect(LANGUAGE_SPECS.java.fileName).toBe('Main.java'));
});
