import fs from 'node:fs';
const root = new URL('../', import.meta.url);
const index = new URL('index.js', root);
let source = fs.readFileSync(index, 'utf8');
for (const file of ['settings-ui.js', 'scene-field-size.js', 'scene-collection-ui.js', 'custom-injection.js', 'slow-burn-turns.js', 'slow-burn-auto.js', 'scene-body.js', 'body-tokens.js', 'compact-report.js']) {
    const start = `// BEGIN ${file}\n`, end = `\n// END ${file}`;
    const a = source.indexOf(start), b = source.indexOf(end, a);
    if (a < 0 || b < 0) throw new Error(`Missing embedded block: ${file}`);
    const helper = fs.readFileSync(new URL(file, root), 'utf8').replaceAll('export function ', 'function ');
    source = source.slice(0, a + start.length) + helper + source.slice(b);
}
fs.writeFileSync(index, source);

// Keep the shipped stylesheet self-contained as well.
const style = new URL('style.css', root);
let css = fs.readFileSync(style, 'utf8');
const start = '/* BEGIN settings-ui.css */\n', end = '\n/* END settings-ui.css */';
const a = css.indexOf(start), b = css.indexOf(end, a);
if (a < 0 || b < 0) throw new Error('Missing embedded settings-ui.css');
css = css.slice(0, a + start.length) + fs.readFileSync(new URL('settings-ui.css', root), 'utf8') + css.slice(b);
fs.writeFileSync(style, css);
