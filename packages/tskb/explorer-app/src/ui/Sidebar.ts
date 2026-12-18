import { NODE_NAMES, nodeTitle } from "../components/nodes/title";
import { buildVisibleTree, type TreeItem } from "../layout/lane-engine";
import type { GraphStore } from "../store/graph-store";
import { childCount, hasChildren, isGhost, type ExplorerNode, type SearchResult } from "../types";
import { escapeHtml } from "./html";

type Tab = "structure" | "docs" | "flows" | "terms";

export interface SidebarDeps {
  store: GraphStore;
  isExpanded: (node: ExplorerNode) => boolean;
  onToggle: (node: ExplorerNode) => void;
  onSelect: (nodeId: string, row?: HTMLElement) => void;
  onHighlight: (nodeId: string | null) => void;
  /** Frames every search result the map can draw. */
  onShowResults: () => void;
  countOnMap: (results: SearchResult[]) => number;
}

const PRIORITY_GROUPS: Array<[ExplorerNode["priority"], string]> = [
  ["essential", "Essential"],
  ["constraint", "Constraints"],
  ["supplementary", "More"],
];

const CHEVRON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 4 8 8-8 8"/></svg>`;
const rowKey = (n: { id: string; type: string }): string => `${n.type}:${n.id}`;

/**
 * The outline on the left: the same tree the map draws, the docs, flows and terms
 * the map cannot draw, and the search results. Also the keyboard route through
 * the graph — every list is one tab stop, with arrow keys inside it.
 */
export class Sidebar {
  private readonly head = document.getElementById("sidebar-head")!;
  private readonly body = document.getElementById("sidebar-body")!;
  private tab: Tab = "structure";
  private selectedId: string | null = null;
  private pointedId: string | null = null;
  private results: SearchResult[] | null = null;
  /** Nodes behind the rendered tree rows, by row key. */
  private treeNodes = new Map<string, ExplorerNode>();
  private activeResult = 0;

  constructor(private readonly deps: SidebarDeps) {
    this.head.addEventListener("click", (e) => {
      const target = e.target as Element;
      const tab = target.closest<HTMLElement>("[data-tab]")?.dataset.tab as Tab | undefined;
      if (tab) this.setTab(tab);
      if (target.closest("[data-show-results]")) deps.onShowResults();
    });
    this.head.addEventListener("keydown", (e) => this.onTabKey(e));
    this.body.addEventListener("click", (e) => this.onClick(e));
    this.body.addEventListener("keydown", (e) => this.onKey(e));
    this.body.addEventListener("mouseover", (e) =>
      deps.onHighlight(this.rowOf(e)?.dataset.id ?? null)
    );
    this.body.addEventListener("mouseleave", () => deps.onHighlight(null));
  }

  setTab(tab: Tab): void {
    this.tab = tab;
    this.render();
    this.body.scrollTop = 0;
  }

  /** Marks the selected node, and the one a doc or flow points at, if any. */
  setSelected(nodeId: string | null, pointedId: string | null): void {
    if (this.selectedId === nodeId && this.pointedId === pointedId) return;
    this.selectedId = nodeId;
    this.pointedId = pointedId;
    this.render();
    const mark = pointedId ? "[data-pointed]" : '[aria-selected="true"]';
    this.body.querySelector(mark)?.scrollIntoView({ block: "nearest" });
  }

  /** Shows search results in place of the tabs; null brings the tabs back. */
  setResults(results: SearchResult[] | null): void {
    this.results = results;
    this.activeResult = 0;
    this.render();
    this.body.scrollTop = 0;
  }

  /** Moves the highlighted result while focus stays in the search box. */
  moveActive(step: 1 | -1): void {
    if (!this.results?.length) return;
    this.activeResult = Math.max(0, Math.min(this.results.length - 1, this.activeResult + step));
    this.rows().forEach((row, i) => {
      row.classList.toggle("active", i === this.activeResult);
      if (i === this.activeResult) row.scrollIntoView({ block: "nearest" });
    });
  }

  openActive(): void {
    const result = this.results?.[this.activeResult];
    if (result) this.deps.onSelect(result.id, this.rows()[this.activeResult]);
  }

  // ── Rendering ──────────────────────────────────────────────────────────────

  render(): void {
    const { meta } = this.deps.store;
    if (!meta) return;
    const focused = this.body.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.key
      : undefined;
    const scroll = this.body.scrollTop;

    if (this.results) this.renderResults(this.results);
    else {
      this.renderTabs();
      if (this.tab === "structure") this.renderTree();
      else if (this.tab === "terms") this.setList(meta.terms.map((n) => this.listRow(n)).join(""));
      else this.renderByPriority(meta[this.tab]);
    }

    this.body.scrollTop = scroll;
    const rows = this.rows();
    const keep = rows.find((r) => r.dataset.key === focused);
    const selected = rows.find((r) => r.getAttribute("aria-selected") === "true");
    (keep ?? selected ?? rows[0])?.setAttribute("tabindex", "0");
    keep?.focus({ preventScroll: true });
  }

  private renderTabs(): void {
    const meta = this.deps.store.meta!;
    const tabs: Array<[Tab, string, number | null]> = [
      ["structure", "Structure", null],
      ["docs", "Docs", meta.docs.length],
      ["flows", "Flows", meta.flows.length],
      ["terms", "Terms", meta.terms.length],
    ];
    const hadFocus = this.head.contains(document.activeElement);
    this.head.innerHTML =
      `<div class="tabs" role="tablist" aria-label="Outline">` +
      tabs
        .map(
          ([id, label, n]) =>
            `<button type="button" class="tab" role="tab" data-tab="${id}"` +
            ` aria-selected="${id === this.tab}" tabindex="${id === this.tab ? 0 : -1}">${label}` +
            (n === null ? "" : ` <span class="count">${n}</span>`) +
            `</button>`
        )
        .join("") +
      `</div>`;
    if (hadFocus) this.head.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
  }

  private renderTree(): void {
    this.treeNodes.clear();
    const { store, isExpanded } = this.deps;
    const externals = store.meta!.externals;
    const html = buildVisibleTree(store, isExpanded).map((item) => this.treeRows(item, 0));
    if (externals.length) {
      html.push(`<div class="s-group" role="presentation">Externals</div>`);
      html.push(...externals.map((node) => this.treeRows({ node, children: [] }, 0)));
    }
    this.body.innerHTML = `<div role="tree" aria-label="Structure">${html.join("")}</div>`;
  }

  private treeRows({ node, children }: TreeItem, depth: number): string {
    this.treeNodes.set(rowKey(node), node);
    const canOpen = hasChildren(node);
    const expanded = canOpen && this.deps.isExpanded(node);
    const count = childCount(node);
    const title = [node.path, node.description].filter(Boolean).join("\n");
    return (
      `<div class="s-row k-${node.type}${isGhost(node) ? " undocumented" : ""}" role="treeitem"` +
      ` aria-level="${depth + 1}" style="--depth:${depth}"` +
      (canOpen ? ` aria-expanded="${expanded}"` : "") +
      `${this.rowAttrs(node)} title="${escapeHtml(title)}">` +
      (canOpen
        ? `<button type="button" class="twist" tabindex="-1" aria-hidden="true">${CHEVRON}</button>`
        : `<span class="twist"></span>`) +
      `<span class="dot"></span><span class="name">${escapeHtml(nodeTitle(node))}</span>` +
      (canOpen && !expanded && count ? `<span class="n">${count}</span>` : "") +
      `</div>` +
      children.map((c) => this.treeRows(c, depth + 1)).join("")
    );
  }

  private renderByPriority(nodes: ExplorerNode[]): void {
    const groups = PRIORITY_GROUPS.map(([priority, label]) => {
      const members = nodes.filter((n) => (n.priority ?? "supplementary") === priority);
      if (!members.length) return "";
      const rows = members.map((n) => this.listRow(n)).join("");
      return `<div class="s-group" role="presentation">${label}</div>${rows}`;
    });
    this.setList(groups.join(""));
  }

  private setList(rows: string): void {
    this.body.innerHTML = rows
      ? `<div role="listbox" aria-label="${this.tab}">${rows}</div>`
      : `<div class="s-empty">No ${this.tab} in this graph yet.</div>`;
  }

  /** Docs and flows read best by the question or process they cover; terms by name. */
  private listRow(node: ExplorerNode): string {
    const name = node.type === "doc" ? (node.path ?? node.id) : node.id;
    if (node.type === "term") return this.tallRow(node, name, node.description);
    return this.tallRow(node, node.description || name, name);
  }

  private renderResults(results: SearchResult[]): void {
    const onMap = this.deps.countOnMap(results);
    const count = results.length === 1 ? "1 result" : `${results.length} results`;
    this.head.innerHTML =
      `<div class="results-head"><span role="status">${count}</span>` +
      (onMap
        ? `<button type="button" class="btn solo" data-show-results>Show ${onMap} on map</button>`
        : "") +
      `</div>`;
    if (!results.length) {
      this.body.innerHTML = `<div class="s-empty">Nothing matches. Try a file name, or a word from a doc.</div>`;
      return;
    }
    const rows = results.map((r, i) => {
      const kind = `<span class="kind">${NODE_NAMES[r.type]}</span>`;
      const active = i === this.activeResult;
      if (r.type === "doc" || r.type === "flow") {
        return this.tallRow(r, r.desc || r.label, r.path ?? r.id, kind, active);
      }
      const named = r.type === "term" || r.type === "external" || r.type === "export";
      const title = named ? r.label : r.path?.split("/").pop() || r.label;
      return this.tallRow(r, title, r.desc || r.path || r.id, kind, active);
    });
    this.body.innerHTML = `<div role="listbox" aria-label="Search results">${rows.join("")}</div>`;
  }

  private tallRow(
    node: { id: string; type: string },
    title: string,
    sub: string,
    kind = "",
    active = false
  ): string {
    const cls = `s-row tall k-${node.type}${active ? " active" : ""}`;
    return (
      `<div class="${cls}" role="option"${this.rowAttrs(node)}>` +
      `<span class="dot round"></span><div class="lines"><div class="l1">` +
      `<span class="title">${escapeHtml(title)}</span>${kind}</div>` +
      (sub ? `<div class="l2" title="${escapeHtml(sub)}">${escapeHtml(sub)}</div>` : "") +
      `</div></div>`
    );
  }

  private rowAttrs(node: { id: string; type: string }): string {
    return (
      ` data-id="${escapeHtml(node.id)}" data-key="${escapeHtml(rowKey(node))}" tabindex="-1"` +
      ` aria-selected="${node.id === this.selectedId}"` +
      (node.id === this.pointedId ? " data-pointed" : "")
    );
  }

  // ── Interaction ────────────────────────────────────────────────────────────

  private rows(): HTMLElement[] {
    return [...this.body.querySelectorAll<HTMLElement>(".s-row")];
  }

  private rowOf(e: Event): HTMLElement | null {
    return (e.target as Element).closest<HTMLElement>(".s-row");
  }

  private onClick(e: MouseEvent): void {
    const row = this.rowOf(e);
    if (!row) return;
    const node = this.treeNodes.get(row.dataset.key!);
    if (node && (e.target as Element).closest("button.twist")) this.deps.onToggle(node);
    else this.deps.onSelect(row.dataset.id!, row);
  }

  private onTabKey(e: KeyboardEvent): void {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const tabs = [...this.head.querySelectorAll<HTMLElement>("[data-tab]")];
    const at = tabs.indexOf(e.target as HTMLElement);
    if (at < 0) return;
    const step = e.key === "ArrowRight" ? 1 : -1;
    this.setTab(tabs[(at + step + tabs.length) % tabs.length].dataset.tab as Tab);
  }

  private onKey(e: KeyboardEvent): void {
    const row = this.rowOf(e);
    if (!row) return;
    const rows = this.rows();
    const at = rows.indexOf(row);
    const node = this.treeNodes.get(row.dataset.key!);
    const focus = (next: HTMLElement | undefined): void => {
      if (!next) return;
      row.setAttribute("tabindex", "-1");
      next.setAttribute("tabindex", "0");
      next.focus();
    };
    const level = (r: HTMLElement): number => Number(r.getAttribute("aria-level") ?? 0);
    const expanded = row.getAttribute("aria-expanded");

    switch (e.key) {
      case "ArrowDown":
        focus(rows[at + 1]);
        break;
      case "ArrowUp":
        focus(rows[at - 1]);
        break;
      case "Home":
        focus(rows[0]);
        break;
      case "End":
        focus(rows[rows.length - 1]);
        break;
      case "ArrowRight":
        if (expanded === "false" && node) this.deps.onToggle(node);
        else if (expanded === "true") focus(rows[at + 1]);
        break;
      case "ArrowLeft": {
        if (expanded === "true" && node) this.deps.onToggle(node);
        else {
          const above = rows.slice(0, at).reverse();
          focus(above.find((r) => level(r) < level(row)));
        }
        break;
      }
      case "Enter":
      case " ":
        this.deps.onSelect(row.dataset.id!, row);
        break;
      default:
        return;
    }
    e.preventDefault();
  }
}
