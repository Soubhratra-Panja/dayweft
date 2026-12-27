// Build a single, portable page with no external runtime assets.
const fs = require('node:fs'),
  path = require('node:path');
const read = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8');
const html = read('index.html')
  .replaceAll(
    'mark.svg',
    'data:image/svg+xml;base64,' + Buffer.from(read('mark.svg')).toString('base64'),
  )
  .replace(
    /<link rel="stylesheet" href="style\.css(?:\?v=\d+)?"\s*\/?>/,
    () => '<style>' + read('style.css') + '</style>',
  )
  .replace(
    /<script src="([a-z]+\.js)(?:\?v=\d+)?"><\/script>/g,
    (_, file) => '<script>' + read(file).replace(/<\/script/gi, '<\\/script') + '</script>',
  );
if (
  !html.includes('<style>') ||
  (html.match(/<script>/g) || []).length !== 5 ||
  html.includes('<script src')
)
  throw Error('Check bundled assets');
new (require('node:vm').Script)(
  Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), (m) => m[1]).join('\n'),
);
const out = path.resolve(process.argv[2] || 'dayweft-offline.html');
fs.writeFileSync(out, html);
console.log('Wrote', out);
