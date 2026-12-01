import { readdirSync, readFileSync } from 'node:fs';

const [a, b] = process.argv.slice(2) as [string, string];
const names = [...new Set([...readdirSync(a), ...readdirSync(b)])].sort();
let different = 0;
for (const name of names) {
  let x: Buffer;
  let y: Buffer;
  try {
    x = readFileSync(`${a}/${name}`);
    y = readFileSync(`${b}/${name}`);
  } catch {
    console.log(`MISSING ${name}`);
    different++;
    continue;
  }
  // The one expected change: the cluster and the status block now carry the
  // class Svelte scopes StatusCell's styles by.
  if (name.endsWith('.dom.txt')) {
    const plain = (v: Buffer) =>
      Buffer.from(
        v.toString().replace(/class="((?:attr-cluster|status-area)[^"]*?) svelte-[a-z0-9]+"/g, 'class="$1"'),
      );
    x = plain(x);
    y = plain(y);
  }
  if (x.equals(y)) continue;
  different++;
  console.log(`DIFFERS ${name}`);
  if (name.endsWith('.png')) continue;
  const l = x.toString().split('\n');
  const r = y.toString().split('\n');
  console.log(`  lines ${l.length} vs ${r.length}`);
  let shown = 0;
  for (let i = 0; i < Math.max(l.length, r.length) && shown < 8; i++)
    if (l[i] !== r[i]) {
      const was = (l[i] ?? '').split(';');
      const is = (r[i] ?? '').split(';');
      console.log(`  ${i} old ${was.filter((v) => !is.includes(v)).join(';').slice(0, 300)}`);
      console.log(`  ${i} new ${is.filter((v) => !was.includes(v)).join(';').slice(0, 300)}`);
      shown++;
    }
}
console.log(`compared ${names.length} files, ${different} differ`);
process.exit(different ? 1 : 0);
