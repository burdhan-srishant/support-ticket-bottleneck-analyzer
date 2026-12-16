import { cp, mkdir, rm, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const dest = new URL('dist/', root);
await rm(dest, { recursive:true, force:true });
await mkdir(new URL('vendor/', dest), { recursive:true });
for (const path of ['index.html','app.mjs','signal.css','data']) {
  await cp(new URL(path,root),new URL(path,dest),{recursive:true});
}
for (const [source,name] of [
  ['dist/sql-wasm-inline.js','sql-wasm-inline.js'],
  ['LICENSE','sql.js-LICENSE.txt'],
]) {
  await cp(new URL('node_modules/sql.js/' + source,root),new URL('vendor/' + name,dest));
}
await writeFile(new URL('.nojekyll',dest),'');
