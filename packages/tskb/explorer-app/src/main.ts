import * as d3 from "d3";
import { ChunkLoader } from "./graph/loader";
import type { MetaChunk } from "./graph/chunk-types";
import { GraphStore } from "./store/graph-store";
import { childrenOf, computeLayout, type LaneLayout } from "./layout/lane-engine";
import { createNodeRenderer } from "./components/nodes/index";
import type { NodeComponent } from "./components/nodes/base";
import { nodeTitle } from "./components/nodes/title";
import {
  renderStructureEdges,
  renderLanes,
  renderRelationEdges,
  renderRelationEndpoints,
  setRelationEdgeHighlight,
  setRelationFocus,
} from "./components/edges/EdgeRenderer";
import { renderBoundaryGroups, applyBoundaryLabelTransforms } from "./components/BoundaryRenderer";
import { computeRenderState, type StructureLink, type RelationLink } from "./render-state";
import { readSearchQuery, withSearchQuery } from "./ui/search-url";
import {
  showGlobalSpinner,
  hideGlobalSpinner,
  showNodeSpinner,
  removeNodeSpinner,
} from "./ui/Spinner";
import {
  hideCodeTooltip,
  isCodeTooltipOpen,
  mountCodeTooltip,
  toggleCodeTooltip,
  updateCodeTooltipTransform,
} from "./ui/CodeTooltip";
import { mountNodeTooltip, updateNodeTooltipTransform } from "./ui/NodeTooltip";
import { showToast } from "./ui/Toast";
import { startReloadWatcher } from "./ui/ReloadWatcher";
import { showReloadDialog } from "./ui/ReloadDialog";
import { DocPanel } from "./ui/DocPanel";
import { hideDomTooltip, mountDomTooltip, showDomTooltip } from "./ui/DomTooltip";
import { StepBar } from "./ui/StepBar";
import { TermCard } from "./ui/TermCard";
import { GraphView } from "./graph-view/GraphView";
import { buildGraph, type KnowledgeGraph } from "./graph-view/model";
import { flowScene, nodeScene } from "./graph-view/scene";
import { flowSteps, type FlowStepEntry } from "./router/components/Accordion";
import { Sidebar } from "./ui/Sidebar";
import { mountSplitter } from "./ui/Splitter";
import { mountThemeToggle } from "./ui/theme";
import { NodeView, OverviewView, panelRouter, RefsView, type View } from "./router";
import type {
  ExplorerLink,
  ExplorerNode,
  NodeRefHooks,
  NodeType,
  PositionedNode,
  SearchResult,
} from "./types";
import { hasChildren } from "./types";
import type { OutMessage } from "./workers/search.worker";
import { configure, createLogger } from "./log";

configure();
const log = createLogger("app:render");

type Layer = d3.Selection<SVGGElement, unknown, null, undefined>;

/** Zoom level applied when the map jumps to a node. */
const READABLE_ZOOM = 0.85;
/** A strip of map narrower than this is too small to show a node in. */
const MIN_FREE = 160;
/** With less width than this, the graph uses its one-sided layout. */
const COMPACT_WIDTH = 480;
/** Space kept between framed nodes and the edge of the map. */
const FRAME_MARGIN = 28;
/** Open the top-level folders on load, unless there are so many that it is a wall. */
const MAX_AUTO_EXPAND = 8;
const SEARCH_DEBOUNCE_MS = 120;
const MODE_KEY = "tskb-view";

/** The two ways to look at the repo: by what is connected, or by where it is. */
type Mode = "graph" | "map";

/** Kinds the map has no place for. They live in the outline, the results and the panel. */
const OFF_MAP_TYPES = new Set<NodeType>(["doc", "flow", "term"]);

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const boxOf = (nodes: PositionedNode[]): Box => ({
  x0: Math.min(...nodes.map((n) => n.x)),
  y0: Math.min(...nodes.map((n) => n.y)),
  x1: Math.max(...nodes.map((n) => n.x + n.w)),
  y1: Math.max(...nodes.map((n) => n.y + n.h)),
});

/**
 * Top-level SPA controller. Owns the D3 canvas, UI state, and the render loop.
 * Call `mount()` once on page load.
 *
 * Selection has one source: the panel router. Selecting a node anywhere pushes its
 * view; the map and the outline follow the router. That makes a selection
 * linkable, and back/forward work, without further bookkeeping.
 */
export class ExplorerApp {
  private readonly loader = new ChunkLoader();
  private readonly store = new GraphStore();

  private readonly router = panelRouter;
  private nodeRefHelperHooks!: NodeRefHooks;
  private sidebar!: Sidebar;

  // Built once from the meta chunk's crossEdges
  private linksOf = new Map<string, ExplorerLink[]>();

  // UI state — lives here, not in the store.
  // Expanded keys are "nodeId:nodeType" so a folder and a module sharing the same
  // id can be expanded independently. The outline shares this set with the map.
  private expanded = new Set<string>();

  private static expandKey(node: { id: string; type: string }): string {
    return `${node.id}:${node.type}`;
  }
  private selectedId: string | null = null;
  /**
   * The node a reader pointed at from a doc or flow: marked and shown on the map
   * while that doc or flow stays open. Lasts until the panel shows another view.
   */
  private pointedId: string | null = null;
  private route: string | null = null;
  /** The steps of the open flow, and the one being looked at (null for the whole path). */
  private steps: FlowStepEntry[] = [];
  private step: number | null = null;
  private mode: Mode = "graph";
  private graph: KnowledgeGraph | null = null;
  private compact = false;
  private graphView!: GraphView;
  private stepBar!: StepBar;
  private termCard!: TermCard;
  /** Nodes connected to the selected one; outlined on the map. */
  private linkedIds = new Set<string>();
  private hintedId: string | null = null;
  /** Set while a click on the map selects a node: it is in view, so don't move the map. */
  private selectingOnMap = false;
  /** Nodes framed by "Show on map"; they win over search matches for dimming. */
  private framedIds: string[] | null = null;

  private results: SearchResult[] | null = null;
  private query = "";
  private searchTimer = 0;
  /** Enter was pressed before the results for the current query arrived. */
  private openFirstResult = false;
  private searchWorker: Worker | null = null;
  private searchInput!: HTMLInputElement;
  private searchClear!: HTMLButtonElement;
  private zoomK = 1;

  // Layout cache — invalidated on structural changes, reused for highlight-only re-renders
  private cachedLayout: LaneLayout | null = null;
  private layoutDirty = true;

  // Canvas layers — assigned during mount()
  private svgEl!: SVGSVGElement;
  private svg!: d3.Selection<SVGSVGElement, unknown, null, undefined>;
  private zoom!: d3.ZoomBehavior<SVGSVGElement, unknown>;
  private laneLayer!: Layer;
  private boundaryLayer!: Layer;
  private edgeLayer!: Layer;
  private relationEdgeLayer!: Layer;
  private nodeLayer!: Layer;
  private relationEndLayer!: Layer;
  private renderer!: NodeComponent;

  async mount(): Promise<void> {
    this.setupCanvas();
    this.setupTooltips();
    this.setupRenderer();
    this.setupShell();
    this.setupGraphView();
    this.nodeRefHelperHooks = {
      getNode: (nodeId) => this.findNode(nodeId),
      getRefsFor: (nodeId, kind) => this.getRefsFor(nodeId, kind),
      onNodeRef: (nodeId, anchor) => this.selectNode(nodeId, anchor),
      onPointAt: (nodeId) => this.pointAt(nodeId),
      onNodeHighlight: (nodeId) => this.onNodeHighlight(nodeId),
      onNodePrefetch: (nodeId) => this.prefetchNodeChunk(nodeId),
      onRelationHighlight: (edge) =>
        setRelationEdgeHighlight(this.relationEdgeLayer, edge ? `${edge.from}→${edge.to}` : null),
      getRefMeta: (nodeId) => this.store.meta?.refs?.[nodeId],
      getLinks: (nodeId) => this.linksOf.get(nodeId) ?? [],
      getChildren: (nodeId) => {
        const node = this.findNode(nodeId);
        return node ? childrenOf(this.store, node) : [];
      },
      onShowOnMap: (nodeIds) => void this.showOnMap(nodeIds),
      onPassage: (nodeIds) => this.graphView.setPassage(nodeIds),
      onStep: (index) => this.goToStep(index),
      onAddressChange: () => {
        this.router.rewrite();
        this.followInGraph();
      },
      onViewReady: () => this.router.refresh(),
    };
    // The DocPanel registers itself as a Router listener on construction; the
    // listener closure keeps the instance alive for the SPA's lifetime.
    new DocPanel(this.router, new OverviewView(() => this.store.meta, this.nodeRefHelperHooks));
    this.router.subscribe((view) => this.onRouteChange(view));
    this.router.registerView(RefsView, this.nodeRefHelperHooks);
    this.router.registerView(NodeView, this.nodeRefHelperHooks);
    this.router.init();
    this.setupSearch();
    this.store.subscribe(() => {
      this.layoutDirty = true;
      this.render();
    });
    await this.loadInitialData();
    if (!this.store.meta) return;
    this.restoreSearchFromUrl();

    // Reload-on-change: only active when served by a live `tskb explore` server
    // (meta.mode === "served"). No-op in the static export.
    const meta = await this.loader.load("meta");
    startReloadWatcher({
      mode: (meta as { mode?: string }).mode,
      baseline: (meta as { version?: number }).version,
      onUpdate: showReloadDialog,
    });
  }

  // ── Setup phase ─────────────────────────────────────────────────────────────

  private setupCanvas(): void {
    this.svgEl = document.getElementById("canvas") as unknown as SVGSVGElement;
    const svg = d3.select<SVGSVGElement, unknown>(this.svgEl);

    const zoomLayer = svg.append("g").attr("class", "zoom-layer");
    this.laneLayer = zoomLayer.append("g").attr("class", "lane-layer") as unknown as Layer;
    this.boundaryLayer = zoomLayer.append("g").attr("class", "boundary-layer") as unknown as Layer;
    this.edgeLayer = zoomLayer.append("g").attr("class", "edge-layer") as unknown as Layer;
    this.relationEdgeLayer = zoomLayer
      .append("g")
      .attr("class", "relation-edge-layer") as unknown as Layer;
    this.nodeLayer = zoomLayer.append("g").attr("class", "node-layer") as unknown as Layer;
    this.relationEndLayer = zoomLayer
      .append("g")
      .attr("class", "relation-end-layer") as unknown as Layer;

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.05, 5])
      .on("zoom", (event) => {
        zoomLayer.attr("transform", event.transform);
        const { k, x, y } = event.transform;
        this.zoomK = k;
        const rect = this.svgEl.getBoundingClientRect();
        updateCodeTooltipTransform({ k, x, y }, rect);
        updateNodeTooltipTransform({ k, x, y });
        applyBoundaryLabelTransforms(this.boundaryLayer, k);
      });

    svg.call(zoom).on("dblclick.zoom", null);

    this.svg = svg;
    this.zoom = zoom;
  }

  private setupTooltips(): void {
    mountNodeTooltip(this.svgEl);
    mountCodeTooltip(this.svgEl);
    mountDomTooltip();
  }

  private setupRenderer(): void {
    this.renderer = createNodeRenderer({
      onExpand: (node) => void this.onExpand(node),
      onSelect: (node) => this.onSelect(node),
      onCodePreview: (node) => {
        void toggleCodeTooltip(
          node.id,
          node.detail.code as string[],
          node.path ?? node.id,
          node.x + node.w / 2,
          node.y + node.h,
          Array.isArray(node.detail.importLines) ? node.detail.importLines : undefined,
          node.detail.fileType as string | undefined
        );
      },
      onChipClick: (node, chip) => this.onChipClick(node, chip),
      hasChildren,
      isExpanded: (node) => this.isExpanded(node),
      countRefs: (nodeId, kind) => this.refIds(nodeId, kind).size,
    });
  }

  /** Wires everything around the map: outline, toolbar, column widths, theme, shortcuts. */
  private setupShell(): void {
    const row = document.getElementById("content-row")!;
    const onClick = (id: string, handler: () => void): void =>
      document.getElementById(id)!.addEventListener("click", handler);

    this.sidebar = new Sidebar({
      store: this.store,
      isExpanded: (node) => this.isExpanded(node),
      onToggle: (node) => void this.onExpand(node),
      onSelect: (nodeId, rowEl) => {
        if (!this.isTerm(nodeId)) row.classList.remove("show-sidebar");
        this.selectNode(nodeId, rowEl);
      },
      onHighlight: (nodeId) => this.onNodeHighlight(nodeId),
      onShowResults: () => {
        row.classList.remove("show-sidebar");
        void this.showOnMap(this.onMap(this.results ?? []).map((r) => r.id));
      },
      countOnMap: (results) => this.onMap(results).length,
    });

    mountSplitter(row, { name: "sidebar", edge: "left", min: 220, max: 560 });
    mountSplitter(row, { name: "panel", edge: "right", min: 300, max: 760 });
    mountThemeToggle(document.getElementById("theme-toggle") as HTMLButtonElement);

    onClick("sidebar-toggle", () => row.classList.toggle("show-sidebar"));
    onClick("zoom-in", () => this.zoomBy(1.4));
    onClick("zoom-out", () => this.zoomBy(1 / 1.4));
    onClick("zoom-fit", () => {
      if (this.mode === "map") this.fitAll();
      else if (this.step !== null) this.goToStep(null);
      else this.graphView.fit();
    });
    onClick("mode-graph", () => this.setMode("graph"));
    onClick("mode-map", () => this.setMode("map"));
    onClick("collapse-all", () => {
      this.expanded.clear();
      this.layoutDirty = true;
      this.render();
      this.fitAll();
    });

    document.addEventListener("keydown", (e) => {
      const typing = e.target instanceof HTMLInputElement;
      if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        this.searchInput.focus();
      } else if (this.steps.length && !typing && (e.key === "n" || e.key === "p")) {
        const next = (this.step ?? -1) + (e.key === "n" ? 1 : -1);
        if (next >= 0 && next < this.steps.length) this.goToStep(next);
      } else if (e.key === "Escape" && !typing) {
        if (this.termCard.isOpen) this.termCard.close();
        else if (isCodeTooltipOpen()) hideCodeTooltip();
        else this.router.close();
      }
    });
  }

  /** The graph, and what sits on top of it: step buttons and the card for terms. */
  private setupGraphView(): void {
    const card = document.getElementById("canvas-card")!;
    this.graphView = new GraphView(card, {
      onSelect: (nodeId, at) => this.selectNode(nodeId, at),
      onHover: (nodeId, at) => this.onGraphHover(nodeId, at),
      room: () => this.viewport(),
    });
    this.stepBar = new StepBar(card, { onStep: (step) => this.goToStep(step) });
    this.termCard = new TermCard(() => this.graphView.hint(null));
    new ResizeObserver(() => {
      this.placeControls();
      if (this.viewport().width < COMPACT_WIDTH !== this.compact) this.followInGraph();
    }).observe(card);
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(MODE_KEY);
    } catch {
      /* storage is blocked: start with the graph */
    }
    this.setMode(saved === "map" ? "map" : "graph", false);
  }

  private setMode(mode: Mode, remember = true): void {
    this.mode = mode;
    document.getElementById("canvas-card")!.dataset.mode = mode;
    for (const name of ["graph", "map"] as const) {
      document.getElementById(`mode-${name}`)!.setAttribute("aria-pressed", String(name === mode));
    }
    (document.getElementById("collapse-all") as HTMLButtonElement).disabled = mode === "graph";
    if (!remember) return;
    try {
      window.localStorage.setItem(MODE_KEY, mode);
    } catch {
      /* not remembered, still applied */
    }
  }

  private zoomBy(factor: number): void {
    if (this.mode === "graph") this.graphView.zoomBy(factor);
    else this.svg.transition().duration(200).call(this.zoom.scaleBy, factor);
  }

  private setupSearch(): void {
    const input = document.getElementById("search-input") as HTMLInputElement;
    this.searchInput = input;
    this.searchClear = document.getElementById("search-clear") as HTMLButtonElement;

    this.searchWorker = new Worker(new URL("./workers/search.worker.ts", import.meta.url), {
      type: "module",
    });
    this.searchWorker.postMessage({
      type: "init",
      url: new URL("./chunks/search-index.json", document.baseURI).href,
    });
    this.searchWorker.addEventListener("message", (e: MessageEvent<OutMessage>) => {
      const msg = e.data;
      // Ignore an answer to a query that has been typed over.
      if (msg.type !== "results" || msg.query !== this.query) return;
      this.results = msg.results;
      this.framedIds = null;
      this.sidebar.setResults(msg.results);
      this.graphView.setLit(msg.results.length ? msg.results.map((r) => r.id) : null);
      this.render();
      if (this.openFirstResult) {
        this.openFirstResult = false;
        this.sidebar.openActive();
      }
    });

    input.addEventListener("input", () => {
      clearTimeout(this.searchTimer);
      this.searchTimer = window.setTimeout(() => this.runSearch(input.value), SEARCH_DEBOUNCE_MS);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        this.sidebar.moveActive(e.key === "ArrowDown" ? 1 : -1);
      } else if (e.key === "Enter") {
        if (this.results && this.query === input.value.trim()) this.sidebar.openActive();
        else {
          this.openFirstResult = true;
          this.runSearch(input.value);
        }
      } else if (e.key === "Escape") {
        if (input.value) this.clearSearch();
        else input.blur();
      }
    });
    this.searchClear.addEventListener("click", () => {
      this.clearSearch();
      input.focus();
    });
  }

  /**
   * Sends the query to the worker and mirrors it into the URL's `q` param so a
   * reload lands on the same result set. The worker holds the query until its
   * index is loaded, so this is safe to call early. Searching never changes what
   * is expanded: the results are a list, and the map only dims around them.
   */
  private runSearch(text: string): void {
    clearTimeout(this.searchTimer);
    const query = text.trim();
    if (!query) {
      this.clearSearch();
      return;
    }
    if (query === this.query && this.results) return;
    this.query = query;
    this.results = null;
    this.searchClear.hidden = false;
    document.getElementById("content-row")!.classList.add("show-sidebar");
    this.searchWorker?.postMessage({ type: "search", query });
    this.syncSearchUrl(query);
  }

  /** Re-runs the search a reloaded (or shared) URL carries in `?q=`. */
  private restoreSearchFromUrl(): void {
    const query = readSearchQuery(window.location.search);
    if (!query) return;
    this.searchInput.value = query;
    this.runSearch(query);
  }

  /**
   * Writes `q` into the URL without touching the panel router's hash or the
   * history stack — back/forward stay about panel views, not past searches.
   */
  private syncSearchUrl(query: string | null): void {
    const next = withSearchQuery(window.location.href, query);
    if (next !== window.location.href) window.history.replaceState(window.history.state, "", next);
  }

  private clearSearch(): void {
    clearTimeout(this.searchTimer);
    this.searchInput.value = "";
    this.searchClear.hidden = true;
    this.query = "";
    this.results = null;
    this.openFirstResult = false;
    this.framedIds = null;
    this.syncSearchUrl(null);
    this.sidebar.setResults(null);
    this.graphView.setLit(null);
    this.render();
  }

  private buildLinkMap(meta: MetaChunk): void {
    this.linksOf.clear();
    const add = (id: string, edge: ExplorerLink): void => {
      const list = this.linksOf.get(id);
      if (list) list.push(edge);
      else this.linksOf.set(id, [edge]);
    };
    for (const edge of meta.crossEdges) {
      add(edge.source, edge);
      if (edge.target !== edge.source) add(edge.target, edge);
    }
  }

  private async loadInitialData(): Promise<void> {
    showGlobalSpinner();
    try {
      const meta = await this.loader.load("meta");
      this.buildLinkMap(meta); // before render() fires
      this.store.loadMeta(meta);
      this.graph = buildGraph(meta);
      this.graphView.setGraph(this.graph);
      const projectName = meta.metadata?.projectName;
      if (projectName) {
        const el = document.getElementById("project-name");
        if (el) el.textContent = projectName;
        document.title = `${projectName} · TSKB Explorer`;
      }
      // If the page loaded with a deep-link hash, the active view first
      // rendered with placeholder data — refresh now that meta is loaded.
      this.router.refresh();
      this.followInGraph();
      this.renderStats(meta);
      await this.openTopFolders(meta);
      if (this.selectedId) await this.reveal(this.selectedId);
      else this.fitAll(0.6);
    } catch (e) {
      log.error("Failed to load meta chunk: %o", e);
      hideGlobalSpinner();
      showToast(
        "The graph could not be loaded. Check that the explorer is still running.",
        "error"
      );
      return;
    }
    hideGlobalSpinner();
  }

  /** Opens the first level, so the first screen shows what the repo is made of. */
  private async openTopFolders(meta: MetaChunk): Promise<void> {
    const folders = meta.topFolders.filter(hasChildren);
    if (folders.length > MAX_AUTO_EXPAND) return;
    await this.fetchAndStoreFolders(new Set(folders.map((f) => f.id)));
    for (const folder of folders) this.expanded.add(ExplorerApp.expandKey(folder));
    this.layoutDirty = true;
    this.render();
  }

  private renderStats(meta: MetaChunk): void {
    const { stats } = meta.metadata;
    const labels: Array<[string, string]> = [
      ["folderCount", "folder"],
      ["moduleCount", "module"],
      ["fileCount", "file"],
      ["exportCount", "export"],
      ["termCount", "term"],
      ["externalCount", "external"],
      ["flowCount", "flow"],
      ["docCount", "doc"],
    ];
    document.getElementById("stats")!.textContent = labels
      .filter(([key]) => stats[key])
      .map(([key, name]) => `${stats[key]} ${name}${stats[key] === 1 ? "" : "s"}`)
      .join(" · ");
  }

  // ── Render loop ──────────────────────────────────────────────────────────────

  private render(): void {
    if (!this.store.meta) return;
    const t0 = performance.now();
    log.debug("start");

    if (this.layoutDirty || !this.cachedLayout) {
      const t = performance.now();
      this.cachedLayout = computeLayout(
        this.store,
        (node) => this.isExpanded(node),
        (id) => this.refIds(id, "docs").size + this.refIds(id, "flows").size > 0
      );
      this.sidebar.render();
      this.layoutDirty = false;
      log.debug(`computeLayout (${(performance.now() - t).toFixed(1)}ms)`);
    }

    let t = performance.now();
    const { allNodes, structureLinks, relationLinks, litIds } = computeRenderState(
      this.store,
      this.cachedLayout,
      this.framedIds ?? (this.results ? this.onMap(this.results).map((r) => r.id) : null)
    );
    log.debug(
      `computeRenderState — ${allNodes.length} nodes, ${structureLinks.length} struct, ${relationLinks.length} relation (${(performance.now() - t).toFixed(1)}ms)`
    );

    t = performance.now();
    renderLanes(this.laneLayer, this.cachedLayout);
    log.debug(`renderLanes (${(performance.now() - t).toFixed(1)}ms)`);

    t = performance.now();
    renderBoundaryGroups(this.boundaryLayer, this.cachedLayout.boundaries, this.zoomK);
    log.debug(`renderBoundaryGroups (${(performance.now() - t).toFixed(1)}ms)`);

    t = performance.now();
    renderStructureEdges(this.edgeLayer, structureLinks);
    log.debug(`renderStructureEdges (${(performance.now() - t).toFixed(1)}ms)`);

    t = performance.now();
    renderRelationEdges(this.relationEdgeLayer, relationLinks);
    log.debug(`renderRelationEdges (${(performance.now() - t).toFixed(1)}ms)`);

    t = performance.now();
    renderRelationEndpoints(this.relationEndLayer, relationLinks);
    log.debug(`renderRelationEndpoints (${(performance.now() - t).toFixed(1)}ms)`);

    t = performance.now();
    log.debug(`D3 nodes… (${(performance.now() - t0).toFixed(1)}ms total so far)`);

    // Node enter / update / exit
    const groups = this.nodeLayer
      .selectAll<SVGGElement, PositionedNode>("g.node")
      .data(allNodes, (d) => ExplorerApp.expandKey(d));

    (groups.exit() as d3.Selection<SVGGElement, PositionedNode, SVGGElement, unknown>)
      .transition()
      .duration(140)
      .ease(d3.easeQuadIn)
      .style("opacity", "0")
      .attr("transform", (d) => `translate(${d.x},${d.y + 8})`)
      .remove();

    const entered = groups
      .enter()
      .append("g")
      .attr("transform", (d) => `translate(${d.x},${d.y - 10})`)
      .style("opacity", "0");
    this.renderer.enter(entered);

    const merged = entered.merge(groups);
    this.renderer.update(merged);
    this.markNodes();

    merged
      .transition()
      .duration(220)
      .ease(d3.easeCubicOut)
      .attr("transform", (d) => `translate(${d.x},${d.y})`)
      .style("opacity", (d) => (litIds && !litIds.has(d.id) ? "0.25" : "1"));

    // Dimming, around search matches or framed nodes
    this.edgeLayer
      .selectAll<SVGPathElement, StructureLink>("path.struct-link")
      .transition("dim")
      .duration(220)
      .style("opacity", (d) =>
        litIds && !(litIds.has(d.sourceId) && litIds.has(d.targetId)) ? "0.12" : "1"
      );
    this.relationEdgeLayer
      .selectAll<SVGGElement, RelationLink>("g.relation-link")
      .transition("dim")
      .duration(220)
      .style("opacity", (d) =>
        litIds && !(litIds.has(d.source.id) && litIds.has(d.target.id)) ? "0.12" : "1"
      );
    this.relationEndLayer
      .selectAll<SVGGElement, RelationLink>("g.relation-endpoint")
      .transition("dim")
      .duration(220)
      .style("opacity", (d) =>
        litIds && !(litIds.has(d.source.id) && litIds.has(d.target.id)) ? "0.12" : "1"
      );
  }

  /** Marks the selected, connected and hovered nodes without touching the layout. */
  private markNodes(): void {
    this.nodeLayer
      .selectAll<SVGGElement, PositionedNode>("g.node")
      .classed("selected", (d) => d.id === this.selectedId)
      .classed("pointed", (d) => d.id === this.pointedId)
      .classed("linked", (d) => this.linkedIds.has(d.id))
      .classed("hinted", (d) => d.id === this.hintedId);
  }

  // ── Selection ────────────────────────────────────────────────────────────────

  private isTerm(nodeId: string): boolean {
    return this.store.meta?.terms.some((t) => t.id === nodeId) ?? false;
  }

  /**
   * Opens a node's details. The graph, the map and the outline follow through
   * onRouteChange. A term is only explained, next to where it was picked.
   */
  private selectNode(nodeId: string, at?: HTMLElement | DOMRect): void {
    if (at && this.isTerm(nodeId)) {
      hideDomTooltip();
      this.termCard.show(this.findNode(nodeId)!, at, this.nodeRefHelperHooks);
      this.graphView.hint(nodeId);
      return;
    }
    const reselected = nodeId === this.selectedId;
    this.router.push(new NodeView(nodeId, this.nodeRefHelperHooks));
    // Picking the selected node again means "take me to it".
    if (reselected) void this.reveal(nodeId);
  }

  private onSelect(node: PositionedNode): void {
    this.selectingOnMap = true;
    this.selectNode(node.id);
    this.selectingOnMap = false;
  }

  private onChipClick(node: PositionedNode, chip: "docs" | "flows"): void {
    this.selectingOnMap = true;
    this.router.push(new RefsView(node.id, chip, this.nodeRefHelperHooks));
    this.selectingOnMap = false;
  }

  /**
   * Shows a node in the graph and on the map without leaving the open doc or flow.
   * Returns false when that is not possible: there is no place for the node, or the
   * panel covers it.
   */
  private pointAt(nodeId: string): boolean {
    if (!this.isOnMap(nodeId) || !this.uncovered()) return false;
    if (this.mode === "graph" && !this.graphView.has(nodeId)) return false;
    this.pointedId = nodeId;
    this.graphView.point(nodeId);
    this.applyMarks();
    void this.goTo(nodeId);
    return true;
  }

  private onRouteChange(view: View | null): void {
    const route = view?.route ?? null;
    const nodeId = view?.nodeId ?? null;
    if (route !== this.route) {
      this.route = route;
      this.termCard.close();
      hideDomTooltip(); // the link it belongs to is gone
      this.followInGraph();
      const wasPointing = this.pointedId !== null;
      this.pointedId = null;
      if (wasPointing && nodeId === this.selectedId) this.applyMarks();
    }
    if (nodeId === this.selectedId) return;
    this.selectedId = nodeId;
    if (!this.store.meta) return; // loadInitialData() catches up
    this.applySelection();
    if (nodeId && !this.selectingOnMap) void this.reveal(nodeId);
  }

  /** Draws the graph around what the panel shows: one node, a flow's path, or everything. */
  private followInGraph(): void {
    if (!this.graph) return;
    const view = this.router.active();
    const id = view?.readingId ?? view?.nodeId;
    const node = id ? this.findNode(id) : undefined;
    this.steps = node?.type === "flow" && !view?.readingId ? flowSteps(node) : [];
    this.step = null;
    this.stepBar.show(this.steps.length);
    this.compact = this.viewport().width < COMPACT_WIDTH;
    this.placeControls();
    const scene = !id
      ? null
      : (flowScene(this.graph, id, this.steps, this.compact) ??
        nodeScene(this.graph, id, this.compact));
    this.graphView.show(scene);
    if (view?.readingId && view.nodeId) this.graphView.point(view.nodeId);
  }

  /** Looks at one step of the open flow everywhere at once; null for the whole path. */
  private goToStep(step: number | null): void {
    this.step = step;
    this.stepBar.set(step);
    this.graphView.setStep(step);
    this.pointedId = step === null ? null : this.steps[step].nodeId;
    this.applyMarks();
    if (this.pointedId) void this.goTo(this.pointedId);
    else if (this.mode === "map") void this.showOnMap(this.steps.map((s) => s.nodeId));
    document
      .querySelectorAll<HTMLElement>("#doc-panel-body > .flow-steps > li")
      .forEach((li, i) => {
        li.classList.toggle("current", i === step);
        if (i === step) li.scrollIntoView({ block: "nearest" });
      });
  }

  private onGraphHover(nodeId: string | null, at: DOMRect | null): void {
    document
      .querySelectorAll("#doc-panel-body a.tskb-ref")
      .forEach((a) => a.classList.toggle("hinted", a.getAttribute("data-node-id") === nodeId));
    if (!nodeId || !at) {
      hideDomTooltip();
      return;
    }
    const node = this.findNode(nodeId);
    const known = this.graph!.nodes.get(nodeId);
    const type = node?.type ?? known?.type ?? null;
    if (!type) return;
    showDomTooltip(
      {
        title: node ? nodeTitle(node) : (known?.title ?? nodeId),
        type,
        path: node?.path,
        description: node?.description,
      },
      at
    );
  }

  private applySelection(): void {
    const id = this.selectedId;
    this.linkedIds = new Set(
      (id ? (this.linksOf.get(id) ?? []) : []).map((l) => (l.source === id ? l.target : l.source))
    );
    const wasFramed = this.framedIds !== null;
    this.framedIds = null;
    if (wasFramed) this.render();
    this.applyMarks();
  }

  /** Puts the selected and pointed-at marks on the map and in the outline. */
  private applyMarks(): void {
    setRelationFocus(this.relationEdgeLayer, this.pointedId ?? this.selectedId);
    this.sidebar.setSelected(this.selectedId, this.pointedId);
    this.markNodes();
  }

  /** Opens the folders around a node and brings it into view. Docs, flows and terms have no place on the map. */
  private async reveal(nodeId: string): Promise<void> {
    if (this.linkedIds.size === 0) this.applySelection();
    await this.goTo(nodeId);
  }

  private async goTo(nodeId: string): Promise<void> {
    if (!this.isOnMap(nodeId)) return;
    await this.expandToReveal([nodeId]);
    if ((this.pointedId ?? this.selectedId) !== nodeId) return; // moved on while loading
    const node = this.visibleNodes().find((n) => n.id === nodeId);
    if (!node) return;
    this.frame(boxOf([node]), { minK: Math.max(this.zoomK, READABLE_ZOOM), maxK: 1.2 });
  }

  /** Opens the map down to these nodes, frames them, and dims the rest. */
  private async showOnMap(nodeIds: string[]): Promise<void> {
    const ids = nodeIds.filter((id) => this.isOnMap(id));
    if (!ids.length) return;
    this.setMode("map");
    const selectedId = this.selectedId;
    await this.expandToReveal(ids);
    if (this.selectedId !== selectedId) return;
    this.framedIds = ids;
    this.render();
    const wanted = new Set(ids);
    const nodes = this.visibleNodes().filter((n) => wanted.has(n.id));
    if (nodes.length) this.frame(boxOf(nodes), { minK: 0.2, maxK: 1.2 });
  }

  // ── Expansion ────────────────────────────────────────────────────────────────

  private isExpanded(node: ExplorerNode): boolean {
    return this.expanded.has(ExplorerApp.expandKey(node));
  }

  private async onExpand(node: ExplorerNode): Promise<void> {
    const key = ExplorerApp.expandKey(node);
    if (this.expanded.has(key)) {
      this.expanded.delete(key);
      if (node.type === "folder") this.collapseDescendants(node.id);
    } else {
      if (node.type === "folder" && !this.store.folderChunks.has(node.id)) {
        const at = this.visibleNodes().find((n) => ExplorerApp.expandKey(n) === key);
        const spinnerEl =
          at && showNodeSpinner(this.nodeLayer.node()!, at.x + at.w + 24, at.y + 16);
        try {
          const chunk = await this.loader.load("folder", node.id);
          this.store.loadFolderChunk(chunk); // triggers subscriber → layoutDirty + render
        } catch (e) {
          log.error("Failed to load chunk for %s %o", node.id, e);
          showToast(`${nodeTitle(node)} could not be loaded`, "error");
          return;
        } finally {
          if (spinnerEl) removeNodeSpinner(spinnerEl);
        }
      }
      this.expanded.add(key);
    }
    this.layoutDirty = true;
    this.render();

    const around = this.visibleNodes().filter(
      (n) => ExplorerApp.expandKey(n) === key || n.parentId === node.id
    );
    if (around.length) this.bringIntoView(boxOf(around));
  }

  /**
   * Expands every ancestor folder and module of the given nodes, loading folder
   * chunks on demand. Only ever opens things, so the user's place is kept.
   */
  private async expandToReveal(nodeIds: string[]): Promise<void> {
    if (!this.store.meta) return;
    const { parentOf, folderIds } = this.store.meta;
    const folderSet = new Set(folderIds);

    const toExpand = new Set<string>();
    for (const nodeId of nodeIds) {
      let current: string | undefined = parentOf[nodeId];
      while (current && !toExpand.has(current)) {
        toExpand.add(current);
        current = parentOf[current];
      }
    }
    await this.fetchAndStoreFolders(new Set([...toExpand].filter((id) => folderSet.has(id))));

    const before = this.expanded.size;
    for (const id of toExpand)
      this.expanded.add(`${id}:${folderSet.has(id) ? "folder" : "module"}`);
    if (this.expanded.size === before) return;
    this.layoutDirty = true;
    this.render();
  }

  /**
   * Silently loads the folder chunks needed to resolve a node by id.
   * Does NOT expand folders on the canvas or trigger a layout re-render.
   * Used by the panel: on link hover, and for a node restored from the URL.
   */
  private async prefetchNodeChunk(nodeId: string): Promise<void> {
    const { parentOf, folderIds } = this.store.meta ?? (await this.loader.load("meta"));
    const folderSet = new Set(folderIds);
    const toLoad = new Set<string>();
    const visited = new Set<string>();
    // Starts at the node itself: a folder's details list its contents.
    let current: string | undefined = nodeId;
    while (current && !visited.has(current)) {
      visited.add(current);
      if (folderSet.has(current) && !this.store.folderChunks.has(current)) toLoad.add(current);
      current = parentOf[current];
    }
    if (!toLoad.size) return;
    const results = await Promise.all(
      [...toLoad].map((id) => this.loader.load("folder", id).catch(() => null))
    );
    const chunks = results.filter((c) => c !== null);
    const failed = results.length - chunks.length;
    if (failed > 0) {
      showToast(`${failed} folder${failed === 1 ? "" : "s"} could not be loaded`, "error");
    }
    // Write directly to avoid triggering a canvas re-render
    for (const chunk of chunks) this.store.folderChunks.set(chunk.folderId, chunk);
  }

  /** Fetches all folder IDs not yet in the store in parallel, then batch-writes them. */
  private async fetchAndStoreFolders(folderIds: Set<string>): Promise<void> {
    const toFetch = [...folderIds].filter((id) => !this.store.folderChunks.has(id));
    if (!toFetch.length) return;
    const results = await Promise.all(
      toFetch.map(async (id) => {
        try {
          return await this.loader.load("folder", id);
        } catch (e) {
          log.error("Failed to load chunk for %s %o", id, e);
          return null;
        }
      })
    );
    const chunks = results.filter((c) => c !== null);
    const failed = results.length - chunks.length;
    if (failed > 0) {
      showToast(`${failed} folder${failed === 1 ? "" : "s"} could not be loaded`, "error");
    }
    if (chunks.length) this.store.loadFolderChunks(chunks);
  }

  // ── Viewport ─────────────────────────────────────────────────────────────────

  private visibleNodes(): PositionedNode[] {
    if (!this.cachedLayout) return [];
    return [...this.cachedLayout.structureNodes, ...this.cachedLayout.externalNodes];
  }

  /**
   * The part of the map the panel leaves free, or null when it covers everything. In
   * small windows the panel floats over the map: at its side, or on phones below it.
   */
  private uncovered(): { width: number; height: number } | null {
    const { left, top, width, height } = this.svgEl.getBoundingClientRect();
    const panelEl = document.getElementById("doc-panel")!;
    if (!panelEl.classList.contains("open")) return { width, height };
    const panel = panelEl.getBoundingClientRect();
    const besideIt = Math.min(width, panel.left - left);
    if (besideIt > MIN_FREE) return { width: besideIt, height };
    const aboveIt = Math.min(height, panel.top - top);
    return aboveIt > MIN_FREE ? { width, height: aboveIt } : null;
  }

  /** The part of the map to frame things in. */
  private viewport(): { width: number; height: number } {
    return this.uncovered() ?? this.svgEl.getBoundingClientRect();
  }

  /** Tells the stylesheet what is free, for the buttons that float over the map. */
  private placeControls(): void {
    const { width, height } = this.viewport();
    const card = document.getElementById("canvas-card")!;
    card.style.setProperty("--free-w", `${width}px`);
    card.style.setProperty("--free-h", `${height}px`);
  }

  private fitAll(minK = 0.05): void {
    const nodes = this.visibleNodes();
    // From the very top, so the first lane's name is in the picture.
    if (nodes.length) this.frame({ ...boxOf(nodes), y0: 0 }, { minK, maxK: 1 });
  }

  /**
   * Zooms and pans so the box fills the map, within the given zoom range. What
   * still doesn't fit is shown from its top-left, where the tree starts.
   */
  private frame({ x0, y0, x1, y1 }: Box, range: { minK: number; maxK: number }): void {
    const { width, height } = this.viewport();
    const w = x1 - x0;
    const h = y1 - y0;
    const roomX = Math.max(width - FRAME_MARGIN * 2, 1);
    const roomY = Math.max(height - FRAME_MARGIN * 2, 1);
    const k = Math.max(range.minK, Math.min(range.maxK, roomX / w, roomY / h));
    const tx = w * k <= roomX ? (width - (x0 + x1) * k) / 2 : FRAME_MARGIN - x0 * k;
    const ty = h * k <= roomY ? (height - (y0 + y1) * k) / 2 : FRAME_MARGIN - y0 * k;
    this.svg
      .transition()
      .duration(350)
      .call(this.zoom.transform, d3.zoomIdentity.translate(tx, ty).scale(k));
  }

  /** Pans just enough to show the box; does nothing when it is already in view. */
  private bringIntoView(box: Box): void {
    const { width, height } = this.viewport();
    const t = d3.zoomTransform(this.svgEl);
    // The near edge is checked last so it wins when the box is larger than the map.
    const shift = (near: number, far: number, size: number): number => {
      const beyond = Math.min(0, size - FRAME_MARGIN - far);
      return near + beyond < FRAME_MARGIN ? FRAME_MARGIN - near : beyond;
    };
    const dx = shift(t.applyX(box.x0), t.applyX(box.x1), width);
    const dy = shift(t.applyY(box.y0), t.applyY(box.y1), height);
    if (!dx && !dy) return;
    this.svg
      .transition()
      .duration(300)
      .call(this.zoom.transform, d3.zoomIdentity.translate(t.x + dx, t.y + dy).scale(t.k));
  }

  /** Recursively removes all descendants of folderId from the expanded set. */
  private collapseDescendants(folderId: string): void {
    const chunk = this.store.folderChunks.get(folderId);
    if (!chunk) return;
    for (const sf of chunk.subfolders ?? []) {
      this.expanded.delete(ExplorerApp.expandKey(sf));
      this.collapseDescendants(sf.id);
    }
    for (const mod of chunk.modules) {
      this.expanded.delete(ExplorerApp.expandKey(mod));
    }
  }

  // ── Lookups ──────────────────────────────────────────────────────────────────

  /** Whether the map has a place for this node, visible right now or not. */
  private isOnMap(nodeId: string): boolean {
    const meta = this.store.meta;
    if (!meta) return false;
    if (meta.parentOf[nodeId]) return true;
    return [...meta.topFolders, ...meta.topModules, ...meta.topFiles, ...meta.externals].some(
      (n) => n.id === nodeId
    );
  }

  private onMap(results: SearchResult[]): SearchResult[] {
    return results.filter((r) => !OFF_MAP_TYPES.has(r.type) && this.isOnMap(r.id));
  }

  /** Ids of the docs that mention a node, or of the flows it is a step of. */
  private refIds(nodeId: string, kind: "docs" | "flows"): Set<string> {
    const type = kind === "docs" ? "references" : "flow-step";
    const ids = new Set<string>();
    for (const l of this.linksOf.get(nodeId) ?? []) {
      if (l.type === type && l.target === nodeId) ids.add(l.source);
    }
    return ids;
  }

  /** Search all loaded data for a node by id. */
  private findNode(nodeId: string): ExplorerNode | undefined {
    if (this.cachedLayout) {
      const found = [...this.cachedLayout.structureNodes, ...this.cachedLayout.externalNodes].find(
        (n) => n.id === nodeId
      );
      if (found) return found;
    }
    const meta = this.store.meta;
    if (meta) {
      const inMeta =
        meta.docs.find((n) => n.id === nodeId) ??
        meta.flows.find((n) => n.id === nodeId) ??
        meta.terms.find((n) => n.id === nodeId) ??
        meta.externals.find((n) => n.id === nodeId) ??
        meta.topFolders.find((n) => n.id === nodeId) ??
        (meta.root.id === nodeId ? meta.root : undefined);
      if (inMeta) return inMeta;
    }
    for (const chunk of this.store.folderChunks.values()) {
      const found =
        chunk.modules.find((n) => n.id === nodeId) ??
        chunk.exports.find((n) => n.id === nodeId) ??
        chunk.subfolders.find((n) => n.id === nodeId) ??
        chunk.files.find((n) => n.id === nodeId);
      if (found) return found;
    }
    return undefined;
  }

  /**
   * Glows the node on the map, or the closed folder it is inside, so a link in the
   * panel or a row in the outline always points somewhere. Pass null to clear.
   */
  private onNodeHighlight(nodeId: string | null): void {
    const visible = new Set(this.visibleNodes().map((n) => n.id));
    let target = nodeId ?? undefined;
    while (target && !visible.has(target)) target = this.store.meta?.parentOf[target];
    if ((target ?? null) === this.hintedId) return;
    this.hintedId = target ?? null;
    this.markNodes();
  }

  /** Resolves the docs or flows that reference a given node id from the meta chunk. */
  private getRefsFor(nodeId: string, kind: "docs" | "flows"): ExplorerNode[] {
    const meta = this.store.meta;
    if (!meta) return [];
    const ids = this.refIds(nodeId, kind);
    return (kind === "docs" ? meta.docs : meta.flows).filter((n) => ids.has(n.id));
  }
}

new ExplorerApp().mount();
