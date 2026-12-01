import { describe, expect, it } from 'vitest';
import { FILE_NAME, initials, LANGUAGE_LABEL, MONACO_LANGUAGE } from '../src/lib/labels';

describe('initials', () => {
  it('берёт первые буквы двух слов', () => expect(initials('Айгерим Садыкова')).toBe('АС'));
  it('одно слово — одна буква', () => expect(initials('тимур')).toBe('Т'));
  it('лишние пробелы не мешают', () => expect(initials('  Ермек   Асанов  ')).toBe('ЕА'));
  it('пустое имя — вопрос', () => expect(initials(null)).toBe('?'));
});

describe('таблицы языков согласованы', () => {
  it('для каждого языка есть подпись, файл и режим Monaco', () => {
    for (const lang of Object.keys(LANGUAGE_LABEL)) {
      expect(FILE_NAME[lang as keyof typeof FILE_NAME]).toBeTruthy();
      expect(MONACO_LANGUAGE[lang as keyof typeof MONACO_LANGUAGE]).toBeTruthy();
    }
  });
});
