#!/usr/bin/env node
/**
 * scripts/gen_arch_index.js
 * Generates a compact ARCHITECTURE_INDEX.md mapping first-party modules,
 * line counts, sizes, and Symbol:Line anchors (including IIFE/UMD internals)
 * to minimize exploratory grep/read tokens.
 */
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const SKIP_NAMES = new Set([
    'if', 'for', 'while', 'switch', 'catch', 'return', 'try', 'else', 'do',
    'function', 'class', 'constructor', 'get', 'set', 'new', 'typeof', 'void',
    'super', 'this', 'with', 'delete', 'await', 'async', 'case', 'default'
]);

function walkJs(dir, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (entry.name === 'lib' || entry.name === 'node_modules') continue;
            walkJs(full, out);
        } else if (entry.isFile() && entry.name.endsWith('.js')) {
            out.push(full);
        }
    }
    return out;
}

function extractSymbols(src) {
    const lines = src.split(/\r?\n/);
    const map = new Map(); // name -> { name, line, prio }
    const add = (name, line, prio) => {
        if (!name || SKIP_NAMES.has(name) || name.length < 2) return;
        const prev = map.get(name);
        if (!prev || prio < prev.prio) {
            map.set(name, { name, line, prio });
        }
    };

    const reTopClass = /^(\s{0,4})(?:class|function)\s+([A-Za-z_$][\w$]*)(?:\s*\(|\s+extends\b|\s*\{)/;
    const reProto = /^(\s{0,4})([A-Za-z_$][\w$]*)\.prototype\.([A-Za-z_$][\w$]*)\s*=/;
    const reExport = /^(\s{0,8})(?:window|globalThis|root|exports)\.([A-Za-z_$][\w$]*)\s*=\s*(?!undefined\b|null\b)/;
    const reConstObj = /^(\s{0,4})(?:const|let|var)\s+([A-Z][A-Za-z0-9_$]*)\s*=\s*(?:\{|class\b|function\b|\(\s*function|\(\s*\()/;
    const reStaticFn = /^(\s{0,4})([A-Z][A-Za-z0-9_$]*)\.([A-Za-z_$][\w$]*)\s*=\s*function\b/;
    const reMethod = /^(\s{4,8})(?:async\s+)?([A-Za-z_$][\w$]*)\s*\([^;{}]*\)\s*\{/;
    const reInnerFn = /^(\s{4,8})function\s+([A-Za-z_$][\w$]*)\s*\(/;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const ln = i + 1;
        if (!line || line.length > 260) continue;
        const t = line.trim();
        if (t.startsWith('//') || t.startsWith('/*') || t.startsWith('*')) continue;

        let m;
        if ((m = reTopClass.exec(line))) {
            const name = m[2];
            const isPriv = name.startsWith('_');
            const prio = m[1].length === 0 ? (isPriv ? 5 : 1) : (isPriv ? 6 : 2);
            add(name, ln, prio);
            continue;
        }
        if ((m = reProto.exec(line))) {
            const isPriv = m[3].startsWith('_');
            add(`${m[2]}.${m[3]}`, ln, isPriv ? 6 : 2);
            continue;
        }
        if ((m = reConstObj.exec(line))) {
            if (/^[A-Z0-9_]+$/.test(m[2])) continue; // skip ALL_CAPS constants
            add(m[2], ln, m[1].length === 0 ? 1 : 2);
            continue;
        }
        if ((m = reStaticFn.exec(line))) {
            const isPriv = m[3].startsWith('_');
            add(`${m[2]}.${m[3]}`, ln, isPriv ? 6 : 3);
            continue;
        }
        if ((m = reExport.exec(line))) {
            const name = m[2];
            if (!name.startsWith('_')) add(name, ln, 3);
        }
    }

    // Fallback pass for IIFE/class-heavy modules with few top-level symbols
    const publicCount = Array.from(map.values()).filter(v => v.prio <= 4).length;
    if (publicCount < 3) {
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const ln = i + 1;
            if (!line || line.length > 220) continue;
            const t = line.trim();
            if (t.startsWith('//') || t.startsWith('/*') || t.startsWith('*')) continue;
            let m;
            if ((m = reInnerFn.exec(line))) {
                const isPriv = m[2].startsWith('_');
                add(m[2], ln, isPriv ? 7 : 4);
            } else if ((m = reMethod.exec(line))) {
                const name = m[2];
                if (name.startsWith('_')) continue;
                add(name, ln, 4);
            }
        }
    }

    const picked = Array.from(map.values())
        .sort((a, b) => a.prio - b.prio || a.line - b.line)
        .slice(0, 6)
        .sort((a, b) => a.line - b.line);
    return picked.map(p => `${p.name}:L${p.line}`);
}

function summarizeFiles(files) {
    return files.map((f) => {
        const rel = path.relative(rootDir, f).replace(/\\/g, '/');
        const src = fs.readFileSync(f, 'utf8');
        const lines = src.split(/\r?\n/).length;
        const kb = (Buffer.byteLength(src, 'utf8') / 1024).toFixed(1);
        const syms = extractSymbols(src).join(', ') || 'globals / IIFE';
        return { rel, lines, kb, syms };
    }).sort((a, b) => b.lines - a.lines);
}

const jsRows = summarizeFiles(walkJs(path.join(rootDir, 'js')));
const testRows = summarizeFiles(
    fs.readdirSync(path.join(rootDir, 'tests'), { withFileTypes: true })
        .flatMap((e) => {
            const p = path.join(rootDir, 'tests', e.name);
            if (e.isDirectory()) {
                return fs.readdirSync(p).filter((f) => f.endsWith('.js')).map((f) => path.join(p, f));
            }
            return e.name.endsWith('.js') ? [p] : [];
        })
);

const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const htmlLines = indexHtml.split(/\r?\n/).length;
const htmlKb = (Buffer.byteLength(indexHtml, 'utf8') / 1024).toFixed(1);

// Compact section map for js/config.js (saves scanning 1,850 lines for one key)
const configLines = fs.readFileSync(path.join(rootDir, 'js', 'config.js'), 'utf8').split(/\r?\n/);
const configSections = [];
for (let i = 0; i < configLines.length; i++) {
    const t = configLines[i].trim();
    if (/^\/\/\s*[A-Z].{4,}/.test(t) && (i < 580 || i >= 1400)) {
        const label = t.replace(/^\/\/\s*/, '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
        if (label && label.length <= 60) {
            configSections.push(`L${i + 1}: ${label}`);
        }
    }
}

const out = [
    '# Tusks Architecture & Symbol Index',
    `> Auto-generated by \`node scripts/gen_arch_index.js\`. Use \`Symbol:L123\` anchors for targeted \`StartLine\`/\`EndLine\` reads.`,
    '',
    `- **Entry**: \`index.html\` (${htmlLines} lines, ${htmlKb} KB)`,
    `- **First-party JS**: ${jsRows.length} files, ${jsRows.reduce((s, r) => s + r.lines, 0)} lines`,
    `- **Test JS**: ${testRows.length} files, ${testRows.reduce((s, r) => s + r.lines, 0)} lines`,
    '',
    '## First-Party JS Modules (by line count)',
    '| File | Lines | KB | Primary Symbols |',
    '|---|---:|---:|---|',
    ...jsRows.map((r) => `| \`${r.rel}\` | ${r.lines} | ${r.kb} | ${r.syms} |`),
    '',
    '## Test Files',
    '| File | Lines | KB |',
    '|---|---:|---:|',
    ...testRows.map((r) => `| \`${r.rel}\` | ${r.lines} | ${r.kb} |`),
    '',
    '## `js/config.js` Sections',
    configSections.join(' | ')
].join('\n') + '\n';

fs.writeFileSync(path.join(rootDir, 'ARCHITECTURE_INDEX.md'), out, 'utf8');
const unresolved = jsRows.filter(r => r.syms === 'globals / IIFE').length;
console.log(`Generated ARCHITECTURE_INDEX.md (${jsRows.length} JS modules, ${testRows.length} test files, ${unresolved} unresolved).`);
