import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(full));
    } else if (/\.(ts|tsx|js|html)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

describe('MV3 CSP and XSS safety checks', () => {
  it('contains zero innerHTML/outerHTML/insertAdjacentHTML/eval/new Function in runtime source', () => {
    const files = [
      ...walkFiles(path.resolve('src')),
      path.resolve('sidepanel.html'),
      path.resolve('options.html'),
    ].filter((f) => fs.existsSync(f));

    const forbidden = [
      /\.innerHTML\s*=/,
      /\.outerHTML\s*=/,
      /\.insertAdjacentHTML\s*\(/,
      /\bdocument\.write\s*\(/,
      /\beval\s*\(/,
      /\bnew\s+Function\s*\(/,
    ];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      for (const regex of forbidden) {
        expect(content, `Forbidden pattern ${regex} found in ${file}`).not.toMatch(regex);
      }
    }
  });
});
