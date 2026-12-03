#!/usr/bin/env node
// Удаляет runtime-артефакты сборки из рабочего дерева (ADR-0028).
// Whitelist: только эти каталоги, ничего больше. Запуск: npm run clean:artifacts
import { rm, stat } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIRS = ['.pages-cache', '.next-static', '.next-check', '.next'];

async function size(p) {
  try {
    const s = await stat(p);
    return s.isDirectory() ? '<dir>' : s.size;
  } catch {
    return 0;
  }
}

let freed = 0;
for (const d of DIRS) {
  const p = path.join(ROOT, d);
  try {
    await stat(p);
  } catch {
    console.log(`skip ${d} (нет)`);
    continue;
  }
  const before = await size(p);
  await rm(p, { recursive: true, force: true });
  console.log(`removed ${d} (${before})`);
  freed++;
}
console.log(freed ? `готово: ${freed} каталог(ов) удалено` : 'нечего удалять');