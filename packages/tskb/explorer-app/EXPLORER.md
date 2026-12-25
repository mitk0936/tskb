# tskb Explorer

Visual, interactive explorer for the tskb knowledge graph.
Opens via `tskb explore`. Exportable as static HTML via `tskb explore --export`.

## Architecture

### Layout: three columns

```
┌──────────────────────────────────────────────────────────┐
│ toolbar: project, search, zoom, theme                    │
├───────────┬──────────────────────────────┬───────────────┤
│ Outline   │ Graph or Map                 │ Details       │
│ Structure │  Structure                   │ the selected  │
│ Docs      │  [Folder] → [Module] → [Exp] │ node, or what │
│ Flows     │  ──────────────────────────  │ to read first │
│ Terms     │  Externals                   │               │
└───────────┴──────────────────────────────┴───────────────┘
```

- **Outline** shows the same open folders as the map. Search results replace it while searching.
- **Graph** shows what is connected to what, docs, flows and terms included. With nothing open
  it is the whole repo; opening a node fans out its connections, and a flow becomes a path you can
  walk step by step (buttons below it, or `n` and `p`).
- **Map** draws code and external dependencies. Click a card to select it; use its pill, or a
  double click, to open its children. Drag to pan, scroll to zoom.
- **Details** shows one view at a time. Each is a step in the browser's history, and its address
  holds everything needed to show it again.
- **Terms** never open a page: a card explains them next to where they were picked.

### Data loading — chunked, on demand

```
chunks/
  meta.json           ← always loaded first (folders summary + docs + flows)
  search-index.json   ← loaded by the search worker
  folder-{id}.json    ← loaded when folder is expanded
```

### File structure

```
explorer-app/src/
  main.ts          App controller: state, selection, render loop
  render-state.ts  Pure step between app logic and drawing
  graph/, store/   Chunk loading and the loaded graph data
  graph-view/      The graph: its nodes and links, their places, and the drawing
  layout/          Which nodes are visible, and where they go
  components/      Cards, edges and boundary boxes on the map
  workers/         Search off the main thread; ranking is shared with the CLI (src/core/search/)
  router/          Panel views and the parts they share
  ui/              Outline, panel shell, tooltips, theme
```

The `.tskb.tsx` docs under `docs/src/tskb/explorer/` describe each part.

## Commands

```bash
# Serve locally (auto-opens browser)
tskb explore
tskb explore --port 4000
tskb explore --no-open

# Export static folder
tskb explore --export
tskb explore --export ./docs/explorer
```

## Development

```bash
cd packages/tskb
npm run build:explorer   # build SPA only
npm run build            # build SPA + library
```

The SPA is pre-built and shipped inside the tskb npm package (`dist/explorer/`).
