import fs from 'node:fs';
import path from 'node:path';

function walk(dir) {
  let results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results = results.concat(walk(fullPath));
    } else if (entry.name.endsWith('.tsx')) {
      results.push(fullPath);
    }
  }
  return results;
}

const files = walk(path.join(process.cwd(), 'src'));
let updatedCount = 0;

for (const file of files) {
  const original = fs.readFileSync(file, 'utf8');
  if (!original.includes('local_names') || !original.includes('गाँव का नाम')) {
    continue;
  }

  const lines = original.split('\n');
  const linesToRemove = new Set();

  lines.forEach((line, idx) => {
    if (line.includes('local_names')) {
      const start = Math.max(0, idx - 6);
      for (let i = start; i <= idx; i++) {
        if (lines[i].includes('गाँव का नाम')) {
          const standaloneTag =
            /^\s*<(p|span|div|label|h[1-6])\b[^>]*>\s*गाँव का नाम\s*[:：]?\s*<\/\1>\s*$/;
          if (standaloneTag.test(lines[i])) {
            linesToRemove.add(i);
          } else {
            lines[i] = lines[i]
              .replace(/<span[^>]*>\s*गाँव का नाम\s*[:：]?\s*<\/span>\s*/g, '')
              .replace(/गाँव का नाम\s*[:：]?\s*/g, '');
          }
        }
      }
    }
  });

  const nextContent = lines.filter((_, idx) => !linesToRemove.has(idx)).join('\n');

  if (nextContent !== original) {
    fs.writeFileSync(file, nextContent, 'utf8');
    updatedCount++;
    console.log('Updated:', path.relative(process.cwd(), file));
  }
}

if (updatedCount === 0) {
  console.log('Koi change nahi hua — src/components/farmer/KisanAppClient.tsx check karein.');
}