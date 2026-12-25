---
name: tskb
description: "CLI for exploring the codebase map (TSKB Monorepo) — search, pick, context, ls, docs, flows. Use whenever you enter unfamiliar territory: discover the architecture around an area or concept, find what's related, inspect a module/export/folder/flow/doc, check constraints — all before grepping or reading files."
argument-hint: [query]
allowed-tools: Bash(npx --no -- tskb *)
---

# TSKB — Codebase Map CLI (TSKB Monorepo)

Commands for exploring the codebase map. Use to discover the architecture around an area or concept, find what's related to a node, trace a flow, or check rules — before you grep or open files.

## When to Use

tskb is the **high-level map** — bearings, directions, the rules that apply. Use it to orient; then read the code it points you at.

- **Know a node ID or path** — `context` gets the full picture in one call: children, modules, exports, all referencing docs and constraints. Pass a node ID or a repo path.
- **Don't know where to start** — `search` with a question or keywords to find relevant node IDs, then use `context` or `pick`.
- **Check rules** — Constraint docs define rules you must follow. They show up in `pick` results automatically.
- **Skip it** — If you already know exactly which file to edit and the change is self-contained.

## Commands

```bash
npx --no -- tskb search "<query>" [--type=<kind>] --plain     # Search by question, keywords or name (incl. docs and flows)
npx --no -- tskb pick "<identifier>" --plain                  # Detailed info on any node (by ID or path)
npx --no -- tskb context "<identifier>" --depth=2 --plain     # Node + neighborhood + docs (BFS traversal)
npx --no -- tskb ls --depth=4 --plain                         # Folder hierarchy
npx --no -- tskb docs [<query>] --plain                       # List or search docs
npx --no -- tskb flows [<query>] --plain                      # List or search flows
npx --no -- tskb registry [<query>] [--type=<kind>] --plain   # Discover registered nodes (folders/modules/exports/files/externals/terms)
```

Drop `--plain` for JSON output. Use `--optimized` for compact JSON (no whitespace). With a query, `search`, `docs`, `flows` and `registry` show only the best results; `--limit=<n>` changes how many.

## What's on the Map

- **Folder** — a logical area (feature, layer, package). Has a path and description.
- **Module** — a source file. Shows imports, exports, and code stubs with line numbers.
- **Export** — a function, class, type, or constant from a module.
- **File** — a non-JS/TS file (README, config, etc.).
- **External** — something outside the repo (npm package, API, cloud service, database). Has free-form key-value metadata.
- **Term** — a domain concept, not tied to a file.
- **Flow** — a named, ordered sequence of steps through the system. Has priority like docs.
- **Doc** — a `.tskb.tsx` documentation file. Has priority: essential, constraint, or supplementary.

All paths are relative to project root and can be used directly to read files.

## What Each Command Returns

- **context** — the most efficient single call: returns a node's full neighborhood (children, modules, exports) plus all referencing docs, deduplicated and sorted by priority. Takes a node ID or repo path. Constraint doc IDs are surfaced at the top level.
- **search** — takes a question, keywords or a name, and searches the entire graph, including the text of docs. `--type=<kind>` keeps one kind: folder, module, export, file, external, term, flow or doc. Returns ranked results, each with a score from 0 to 1 and how many of your words it matched (`[0.87, 2/2 words]`). Few words matched or a low score means a weak result: rephrase before you trust it. `0/1 words` means a guess at a misspelled name. Use `pick` or `context` on any `nodeId` for details.
- **pick** — full detail for one node. Modules/exports show code stubs with line ranges (`// :42-68`). Modules show imports, importedBy, and exports list. Folders show children. Externals show metadata key-value pairs. Constraint docs in results **MUST** be read.
- **ls** — folder tree with essential docs.
- **docs** — list docs by priority, or search only docs.
- **flows** — list flows by priority, or search only flows. Use `pick` on a flow ID for steps.
- **registry** — list or search registered nodes (folders, modules, exports, files, externals, terms). Use this when authoring docs to discover what's already declared before adding something new — reuse a Term, link to a known External, find sibling Modules. Without args, returns counts and a sample of each kind.
