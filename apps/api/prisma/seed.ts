// Демо-данные: npm run db:seed -w @lcp/api
// Вход: demo@livecode.local / demo12345
import { PrismaClient, type Language } from '@prisma/client';
import { hash } from 'bcryptjs';

const prisma = new PrismaClient();

const twoSumLarge = (() => {
  const n = 10000;
  const nums = Array.from({ length: n }, (_, i) => i * 2);
  nums[n - 2] = 1_000_001;
  nums[n - 1] = 999_999;
  return { input: `${n} 2000000\n${nums.join(' ')}\n`, expectedOutput: `${n - 2} ${n - 1}` };
})();

type Seed = {
  title: string;
  description: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  tags: string[];
  templates: Partial<Record<Language, string>>;
  tests: { input: string; expectedOutput: string; isHidden?: boolean }[];
};

const problems: Seed[] = [
  {
    title: 'Два числа с заданной суммой',
    difficulty: 'EASY',
    tags: ['массивы', 'хеш-таблица'],
    description: [
      'Дан массив из `n` целых чисел и число `target`. Найдите индексы `i < j` двух элементов, сумма которых равна `target`.',
      'Гарантируется, что ответ ровно один.',
      '',
      '**Ввод:** в первой строке `n` и `target`, во второй — `n` чисел через пробел.',
      '**Вывод:** два индекса (с нуля) через пробел.',
      '',
      '**Пример:**',
      '```',
      '4 9',
      '2 7 11 15',
      '```',
      'Ответ: `0 1`',
    ].join('\n'),
    templates: {
      python: [
        'def two_sum(nums, target):',
        '    # ваше решение',
        '    return [0, 0]',
        '',
        '',
        'n, target = map(int, input().split())',
        'nums = list(map(int, input().split()))',
        'print(*two_sum(nums, target))',
        '',
      ].join('\n'),
      javascript: [
        "const [first, second] = require('fs').readFileSync(0, 'utf8').trim().split('\\n');",
        'const [n, target] = first.split(/\\s+/).map(Number);',
        'const nums = second.split(/\\s+/).map(Number);',
        '',
        'function twoSum(nums, target) {',
        '  // ваше решение',
        '  return [0, 0];',
        '}',
        '',
        "console.log(twoSum(nums, target).join(' '));",
        '',
      ].join('\n'),
      java: [
        'import java.util.*;',
        '',
        'public class Main {',
        '    static int[] twoSum(int[] nums, int target) {',
        '        // ваше решение',
        '        return new int[]{0, 0};',
        '    }',
        '',
        '    public static void main(String[] args) {',
        '        Scanner in = new Scanner(System.in);',
        '        int n = in.nextInt(), target = in.nextInt();',
        '        int[] nums = new int[n];',
        '        for (int i = 0; i < n; i++) nums[i] = in.nextInt();',
        '        int[] r = twoSum(nums, target);',
        '        System.out.println(r[0] + " " + r[1]);',
        '    }',
        '}',
        '',
      ].join('\n'),
      cpp: [
        '#include <bits/stdc++.h>',
        'using namespace std;',
        '',
        'pair<int, int> twoSum(const vector<int>& nums, int target) {',
        '    // ваше решение',
        '    return {0, 0};',
        '}',
        '',
        'int main() {',
        '    int n, target;',
        '    cin >> n >> target;',
        '    vector<int> nums(n);',
        '    for (auto& x : nums) cin >> x;',
        '    auto [i, j] = twoSum(nums, target);',
        '    cout << i << " " << j << "\\n";',
        '}',
        '',
      ].join('\n'),
    },
    tests: [
      { input: '4 9\n2 7 11 15\n', expectedOutput: '0 1' },
      { input: '3 6\n3 2 4\n', expectedOutput: '1 2' },
      { input: '2 6\n3 3\n', expectedOutput: '0 1' },
      { input: '5 -8\n-1 -2 -3 -4 -5\n', expectedOutput: '2 4', isHidden: true },
      { ...twoSumLarge, isHidden: true },
    ],
  },
  {
    title: 'Валидные скобки',
    difficulty: 'EASY',
    tags: ['стек', 'строки'],
    description: [
      'Дана строка из символов `()[]{}`. Определите, правильная ли это скобочная последовательность.',
      '',
      '**Ввод:** одна строка (может быть пустой).',
      '**Вывод:** `YES` или `NO`.',
    ].join('\n'),
    templates: {
      python: 's = input().strip()\n\n# ваше решение\nprint("YES")\n',
      javascript: "const s = require('fs').readFileSync(0, 'utf8').trim();\n\n// ваше решение\nconsole.log('YES');\n",
    },
    tests: [
      { input: '()[]{}\n', expectedOutput: 'YES' },
      { input: '(]\n', expectedOutput: 'NO' },
      { input: '([{}])\n', expectedOutput: 'YES' },
      { input: '((\n', expectedOutput: 'NO', isHidden: true },
      { input: '{[]}(\n', expectedOutput: 'NO', isHidden: true },
    ],
  },
  {
    title: 'Слияние интервалов',
    difficulty: 'MEDIUM',
    tags: ['сортировка', 'интервалы'],
    description: [
      'Даны `n` отрезков `[l, r]`. Объедините пересекающиеся и выведите результат по возрастанию левых концов.',
      '',
      '**Ввод:** `n`, затем `n` строк `l r`.',
      '**Вывод:** по строке `l r` на каждый отрезок результата.',
    ].join('\n'),
    templates: {
      python: [
        'n = int(input())',
        'intervals = [list(map(int, input().split())) for _ in range(n)]',
        '',
        '# ваше решение',
        'for l, r in intervals:',
        '    print(l, r)',
        '',
      ].join('\n'),
    },
    tests: [
      { input: '4\n1 3\n2 6\n8 10\n15 18\n', expectedOutput: '1 6\n8 10\n15 18' },
      { input: '2\n1 4\n4 5\n', expectedOutput: '1 5' },
      { input: '3\n5 6\n1 2\n2 3\n', expectedOutput: '1 3\n5 6', isHidden: true },
    ],
  },
];

async function main() {
  const email = 'demo@livecode.local';
  let user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    user = await prisma.user.create({
      data: {
        email,
        name: 'Демо Интервьюер',
        role: 'ADMIN',
        passwordHash: await hash('demo12345', 10),
        organization: { create: { name: 'Демо-команда' } },
      },
    });
    console.log(`Создан пользователь ${email} / demo12345`);
  } else {
    console.log(`Пользователь ${email} уже есть`);
  }

  for (const p of problems) {
    const exists = await prisma.problem.findFirst({ where: { organizationId: user.organizationId, title: p.title } });
    if (exists) {
      console.log(`Задача «${p.title}» уже есть`);
      continue;
    }
    await prisma.problem.create({
      data: {
        organizationId: user.organizationId,
        authorId: user.id,
        title: p.title,
        description: p.description,
        difficulty: p.difficulty,
        tags: p.tags,
        templates: {
          create: Object.entries(p.templates).map(([language, starterCode]) => ({
            language: language as Language,
            starterCode: starterCode!,
          })),
        },
        testCases: {
          create: p.tests.map((t, i) => ({ ...t, isHidden: t.isHidden ?? false, order: i })),
        },
      },
    });
    console.log(`Создана задача «${p.title}»`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
