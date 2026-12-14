import fs from 'fs'; import path from 'path';
const L = await import(path.resolve('node_modules/lucide/dist/esm/lucide.js')).catch(()=>import('lucide'));
const files = []; const walk = d => fs.readdirSync(d,{withFileTypes:true}).forEach(f => f.isDirectory()?walk(path.join(d,f.name)):/\.js$/.test(f.name)&&files.push(path.join(d,f.name)));
walk('src');
const names = new Set(['circle']);
for (const f of files) { if (f.endsWith('icons.js')) continue; for (const m of fs.readFileSync(f,'utf8').matchAll(/['"`]([a-z0-9]+(?:-[a-z0-9]+)*)['"`]/g)) { const p = m[1].replace(/(^|-)([a-z0-9])/g,(_,__,c)=>c.toUpperCase()); if (L[p] && Array.isArray(L[p])) names.add(m[1]); } }
const pas = [...names].map(n=>[n, n.replace(/(^|-)([a-z0-9])/g,(_,__,c)=>c.toUpperCase())]);
fs.writeFileSync('src/icons.js', `// 자동 생성: node scripts/icons.mjs (사용하는 아이콘만 묶어 앱 크기를 줄임)\nimport { ${pas.map(p=>p[1]).join(', ')} } from 'lucide';\nexport default { ${pas.map(([n,p])=>`'${n}': ${p}`).join(', ')} };\n`);
console.log(names.size, 'icons');
