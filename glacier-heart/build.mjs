// Concatenates src/ into the single-file page glacier-heart.html (inline CSS + one module script).
import fs from 'node:fs';
const dir = new URL('./src/', import.meta.url);
const files = fs.readdirSync(dir).sort();
let html = fs.readFileSync(new URL('00_head.html', dir), 'utf8');
html += '<script type="module">\n';
for (const f of files.filter((f) => f.endsWith('.js'))) {
  html += `\n// ${'='.repeat(100)}\n// SECTION ${f.replace('.js', '')}\n// ${'='.repeat(100)}\n`;
  html += fs.readFileSync(new URL(f, dir), 'utf8');
}
html += '\n</script>\n</body>\n</html>\n';
fs.writeFileSync(new URL('./glacier-heart.html', import.meta.url), html);
console.log('built glacier-heart.html', (html.length / 1024).toFixed(0) + ' KB from', files.length, 'parts');
