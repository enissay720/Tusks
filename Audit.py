#!/usr/bin/env python3
"""
Tusks Codebase Audit Script
Generates a compact, agent-friendly audit log with directory tree,
file/LOC breakdown, HTML inline block ranges, JSON keys, and JS/TS symbols.
"""

from __future__ import annotations

import argparse
import datetime
import json
import os
import re
from collections import Counter
from pathlib import Path

IGNORE_DIRS = {
    ".git", ".github", ".vscode", ".idea", "node_modules",
    "dist", "build", "__pycache__", "Audits", "audits"
}

CODE_EXTS = {".html", ".htm", ".js", ".mjs", ".cjs", ".ts", ".css", ".json", ".glsl", ".frag", ".vert"}
BINARY_SKIP_EXTS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".mp3", ".wav", ".ogg", ".woff", ".woff2", ".ttf", ".zip"}

# Regexes for JS / TS symbols and section headers
RE_CLASS = re.compile(r"^\s*(?:export\s+)?class\s+([A-Za-z_$][\w$]*)")
RE_FUNC = re.compile(r"^\s*(?:export\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(([^)]*)\)")
RE_METHOD = re.compile(r"^\s*(?:async\s+|static\s+|get\s+|set\s+)*([A-Za-z_$][\w$]*)\s*\(([^)]*)\)\s*\{")
RE_ASSIGN_FN = re.compile(r"^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)")
RE_CONST_OBJ = re.compile(r"^\s*(?:export\s+)?const\s+([A-Z][A-Z0-9_]{2,}|[A-Za-z_$][\w$]*(?:Config|CONFIG|Settings|State|Modes|MODES|Themes|THEMES|Shaders|SHADERS))\s*=\s*[\{\[]")
RE_SECTION = re.compile(r"^\s*(?://|/\*)\s*(?:={3,}|-{3,}|#{2,})\s*(.+?)\s*(?:={3,}|-{3,}|\*/)?\s*$")
RE_SECTION_ALT = re.compile(r"^\s*//\s*\[([^\]]{3,60})\]")

JS_KEYWORDS = {
    "if", "for", "while", "switch", "catch", "else", "return",
    "try", "finally", "do", "new", "function", "class", "super"
}


def is_ignored_dir(name: str) -> bool:
    return name in IGNORE_DIRS


def count_lines(path: Path) -> int:
    try:
        with path.open("r", encoding="utf-8", errors="ignore") as f:
            return sum(1 for _ in f)
    except OSError:
        return 0


def format_size(num_bytes: int) -> str:
    if num_bytes < 1024:
        return f"{num_bytes} B"
    if num_bytes < 1024 * 1024:
        return f"{num_bytes / 1024:.1f} KB"
    return f"{num_bytes / (1024 * 1024):.2f} MB"


def scan_files(root: Path) -> list[Path]:
    files: list[Path] = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if not is_ignored_dir(d))
        for fname in sorted(filenames):
            p = Path(dirpath) / fname
            files.append(p)
    return files


def build_tree(root: Path, files: list[Path]) -> list[str]:
    lines = [f"{root.name}/"]
    by_dir: dict[Path, list[Path]] = {}
    for f in files:
        by_dir.setdefault(f.parent, []).append(f)

    all_dirs = sorted({d for d in by_dir.keys() if d != root})
    for d in all_dirs:
        rel = d.relative_to(root)
        depth = len(rel.parts)
        indent = "│   " * (depth - 1) + "├── "
        dir_files = by_dir.get(d, [])
        ext_counts = Counter(p.suffix.lower() or "(no ext)" for p in dir_files)
        code_loc = sum(count_lines(p) for p in dir_files if p.suffix.lower() in CODE_EXTS)
        ext_str = ", ".join(f"{c} {e}" for e, c in ext_counts.most_common(5))
        loc_part = f" | {code_loc:,} LOC" if code_loc else ""
        lines.append(f"{indent}{rel.name}/  [{len(dir_files)} files; {ext_str}{loc_part}]")

    root_files = by_dir.get(root, [])
    if root_files:
        ext_counts = Counter(p.suffix.lower() or "(no ext)" for p in root_files)
        ext_str = ", ".join(f"{c} {e}" for e, c in ext_counts.most_common(6))
        lines.append(f"└── (root files: {len(root_files)} — {ext_str})")
    return lines


def extract_js_symbols(lines: list[str], line_offset: int = 0) -> tuple[list[str], list[str]]:
    sections: list[str] = []
    symbols: list[str] = []

    for i, raw in enumerate(lines, start=1):
        lineno = line_offset + i
        if m := RE_SECTION.match(raw):
            title = m.group(1).strip(" =-*/#")
            if 2 <= len(title) <= 80:
                sections.append(f"L{lineno}: {title}")
            continue
        if m := RE_SECTION_ALT.match(raw):
            sections.append(f"L{lineno}: [{m.group(1).strip()}]")
            continue
        if m := RE_CLASS.match(raw):
            symbols.append(f"L{lineno}: [class] {m.group(1)}")
        elif m := RE_FUNC.match(raw):
            params = m.group(2).strip()
            if len(params) > 45:
                params = params[:42] + "..."
            symbols.append(f"L{lineno}: function {m.group(1)}({params})")
        elif m := RE_ASSIGN_FN.match(raw):
            symbols.append(f"L{lineno}: fn {m.group(1)}()")
        elif m := RE_CONST_OBJ.match(raw):
            symbols.append(f"L{lineno}: [config] {m.group(1)}")
        elif m := RE_METHOD.match(raw):
            name = m.group(1)
            if name not in JS_KEYWORDS and len(name) > 1:
                params = m.group(2).strip()
                if len(params) > 40:
                    params = params[:37] + "..."
                # Indent slightly to distinguish methods from top-level functions
                symbols.append(f"  L{lineno}: .{name}({params})")

    return sections, symbols


def audit_html(path: Path, rel: Path) -> list[str]:
    out = [f"=== HTML: {rel.as_posix()} ==="]
    try:
        text = path.read_text(encoding="utf-8", errors="ignore")
    except OSError as e:
        return [f"=== HTML: {rel.as_posix()} (read error: {e}) ==="]

    all_lines = text.splitlines()
    out.append(f"Total Lines: {len(all_lines):,} | Size: {format_size(path.stat().st_size)}")

    ext_scripts = re.findall(r'<script[^>]+src=["\']([^"\']+)["\']', text, re.I)
    ext_styles = re.findall(r'<link[^>]+href=["\']([^"\']+)["\']', text, re.I)
    if ext_scripts:
        out.append("External Scripts:")
        for s in ext_scripts:
            out.append(f"  * {s}")
    if ext_styles:
        out.append("Linked Styles/Assets:")
        for s in ext_styles:
            out.append(f"  * {s}")

    # Find <style> and inline <script> line ranges
    in_style = None
    in_script = None
    script_blocks: list[tuple[int, int]] = []
    style_blocks: list[tuple[int, int]] = []

    for i, line in enumerate(all_lines, start=1):
        low = line.lower()
        if in_style is None and "<style" in low and "</style>" not in low:
            in_style = i
        elif in_style is not None and "</style>" in low:
            style_blocks.append((in_style, i))
            in_style = None

        if in_script is None and "<script" in low and "src=" not in low and "</script>" not in low:
            in_script = i
        elif in_script is not None and "</script>" in low:
            script_blocks.append((in_script, i))
            in_script = None

    if style_blocks:
        out.append("Inline <style> Blocks:")
        for s, e in style_blocks:
            out.append(f"  * L{s}-L{e} ({e - s + 1:,}L)")

    if script_blocks:
        out.append("Inline <script> Blocks & Symbol Index:")
        for s, e in script_blocks:
            block_lines = all_lines[s:e - 1]
            out.append(f"  * Block L{s}-L{e} ({e - s + 1:,}L)")
            sections, symbols = extract_js_symbols(block_lines, line_offset=s)
            if sections:
                out.append("    Sections:")
                for sec in sections[:60]:
                    out.append(f"      - {sec}")
                if len(sections) > 60:
                    out.append(f"      - ... (+{len(sections) - 60} more sections)")
            if symbols:
                out.append(f"    Symbols ({len(symbols)}):")
                for sym in symbols[:180]:
                    out.append(f"      {sym}")
                if len(symbols) > 180:
                    out.append(f"      ... (+{len(symbols) - 180} more symbols)")
    out.append("")
    return out


def audit_json(path: Path, rel: Path) -> str:
    loc = count_lines(path)
    try:
        data = json.loads(path.read_text(encoding="utf-8", errors="ignore"))
        if isinstance(data, dict):
            keys = ", ".join(list(data.keys())[:12])
            if len(data) > 12:
                keys += f", ... (+{len(data) - 12})"
            return f"  * {rel.as_posix()} ({loc}L) -> keys: {keys}"
        if isinstance(data, list):
            return f"  * {rel.as_posix()} ({loc}L) -> [array: {len(data)} items]"
        return f"  * {rel.as_posix()} ({loc}L) -> {type(data).__name__}"
    except Exception:
        return f"  * {rel.as_posix()} ({loc}L) -> (invalid/unparsed JSON)"


def main() -> None:
    parser = argparse.ArgumentParser(description="Audit Tusks codebase for AI coding agents.")
    parser.add_argument("--root", default=".", help="Repository root directory (default: current dir)")
    parser.add_argument("--out", default="Audits/tusks_codebase_audit.log", help="Output log path")
    args = parser.parse_args()

    root = Path(args.root).resolve()
    out_path = Path(args.out)
    if not out_path.is_absolute():
        out_path = root / out_path
    out_path.parent.mkdir(parents=True, exist_ok=True)

    files = scan_files(root)
    ext_counts = Counter(p.suffix.lower() or "(no ext)" for p in files)
    code_files = [p for p in files if p.suffix.lower() in CODE_EXTS]
    total_loc = sum(count_lines(p) for p in code_files)
    total_bytes = sum(p.stat().st_size for p in files if p.exists())
    now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    report: list[str] = [
        "=" * 80,
        "  Tusks Game — Full Codebase, Directory & Symbol Audit Log",
        "=" * 80,
        f"Timestamp      : {now}",
        f"Repo Root      : {root}",
        f"Total Files    : {len(files)} ({format_size(total_bytes)})",
        f"Code Files     : {len(code_files)} | {total_loc:,} total LOC",
        "File Breakdown : " + ", ".join(f"{e}:{c}" for e, c in ext_counts.most_common()),
        "",
        "## 1. Directory Tree",
        *build_tree(root, files),
        "",
        "## 2. File Inventory (Size & LOC)",
    ]

    for p in files:
        rel = p.relative_to(root).as_posix()
        size = format_size(p.stat().st_size)
        if p.suffix.lower() in CODE_EXTS:
            report.append(f"  * {rel} ({count_lines(p):,}L | {size})")
        else:
            report.append(f"  * {rel} ({size})")

    json_files = [p for p in files if p.suffix.lower() == ".json"]
    if json_files:
        report.extend(["", f"## 3. JSON Config Manifest ({len(json_files)})"])
        for jf in json_files:
            report.append(audit_json(jf, jf.relative_to(root)))

    html_files = [p for p in files if p.suffix.lower() in {".html", ".htm"}]
    if html_files:
        report.extend(["", "## 4. HTML Structure & Inline Block Map"])
        for hf in html_files:
            report.extend(audit_html(hf, hf.relative_to(root)))

    js_files = [p for p in files if p.suffix.lower() in {".js", ".mjs", ".cjs", ".ts"}]
    if js_files:
        report.extend(["", "## 5. JS/TS Symbol & Section Index"])
        for jf in js_files:
            rel = jf.relative_to(root).as_posix()
            text = jf.read_text(encoding="utf-8", errors="ignore")
            jlines = text.splitlines()
            sections, symbols = extract_js_symbols(jlines)
            report.append(f"=== {rel} ({len(jlines):,}L) ===")
            if sections:
                report.append("  Sections:")
                for sec in sections:
                    report.append(f"    - {sec}")
            if symbols:
                report.append(f"  Symbols ({len(symbols)}):")
                for sym in symbols[:200]:
                    report.append(f"    {sym}")
                if len(symbols) > 200:
                    report.append(f"    ... (+{len(symbols) - 200} more symbols)")
            report.append("")

    out_path.write_text("\n".join(report), encoding="utf-8")
    print(f"Audit written to: {out_path} ({len(report):,} lines, {format_size(out_path.stat().st_size)})")


if __name__ == "__main__":
    main()