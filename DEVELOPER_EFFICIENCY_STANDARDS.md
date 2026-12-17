# Developer & AI Token Efficiency Standards
**Narwhale 1.4.4 Engineering Guidelines**

## 1. Overview & Objectives
As the Narwhale codebase grows with multi-thousand-line systems, complex AI state machines, and expansive regression test suites (>1,000 unit assertions), maintaining low token consumption and fast iteration speed is critical. These standards govern test execution, file exploration, code edits, and context hygiene for both human engineers and AI assistants.

---

## 2. Test Execution Standard
Verbose test outputs dump thousands of lines into the terminal, bloating context windows and slowing down AI tool operations.

- **Mandatory `--concise` or `--quiet` Flag**: Always run unit tests with `--concise` (or `--quiet` when iterating) during development:
  ```powershell
  node tests/unit_test_fixes.js --concise
  node tests/unit_test_fixes.js --quiet
  ```
- **Targeted Domain Files & Group Filtering**: Prefer running the specific domain test file (`tests/unit/*.test.js`) or filtering by group:
  ```powershell
  # Dodgeball Mode & AI Tests
  node tests/unit_test_fixes.js -g 21 --concise

  # Spatial Index / RBush Tests
  node tests/unit_test_fixes.js -g 12 --concise
  ```
- **End-of-Task Suite Gate**: Full multi-suite regression audits (`node tests/run_all_tests.js`) must only be executed at the end of a feature or fix before final delivery.

---

## 3. Targeted File Inspection Standard
- **Check Architecture Index First**: Consult `ARCHITECTURE_INDEX.md` to locate modules before running broad recursive searches. Exclude `js/lib/` (enforced via `.rgignore`).
- **No Full-File Dumps**: Never read files $> 200$ lines in full (e.g. `js/main.js`, `js/sfx.js`, `js/dodgeball.js`, large test suites).
- **Find First, Read Second**: Locate relevant function or variable definitions using narrow pattern matches / regex search.
- **Constrained Windows**: Read only contiguous 30–80 line blocks around target logic using start/end line offsets.

---

## 4. Surgical In-Place Code Modifications
- **Precise Diff Targets**: Use targeted string replacement for changes rather than rewriting entire files.
- **Boilerplate Suppression**: In code explanations and reviews, avoid printing large blocks of unmodified code. Provide concise logic rationales and direct file links ([`file.js#L10-L25`](file:///...)).

---

## 5. Vision Tokens & Context Hygiene
- **High-Overhead Vision Pruning**: Screenshots consume substantial vision tokens on every subsequent conversational turn.
- **Proactive Compaction**: Execute or recommend `/compact` immediately after finishing image-dependent visual bug fixes to purge image data from memory while retaining the architectural summary.
