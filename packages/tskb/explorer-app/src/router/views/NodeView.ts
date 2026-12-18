import type { View, ViewContext } from "../types";
import type { ExplorerLink, ExplorerNode, NodeRefHooks } from "../../types";
import { childCount, isGhost } from "../../types";
import { NODE_NAMES, nodeTitle } from "../../components/nodes/title";
import { escapeHtml } from "../../ui/html";
import { PRIORITY_LABELS, renderFlowSteps } from "../components/Accordion";
import { COPY_ICON, nodeLink, section } from "../components/Details";
import { enhanceRelations } from "../components/Relations";
import { wireCopyButtons, wirePassages, wireRefs } from "../components/RefLinks";

/**
 * Everything the graph knows about one node of any kind: what it is, its content
 * (a doc's text, a flow's steps, a module's code) and what it is connected to.
 * Opened by selecting a node anywhere in the app.
 */
export class NodeView implements View {
  static readonly prefix = "node";
  /** One fetch per view: a node that is still missing after it is not in the graph. */
  private fetched = false;

  get route(): string {
    return `${NodeView.prefix}/${encodeURIComponent(this.nodeId)}`;
  }

  constructor(
    readonly nodeId: string,
    private readonly deps: NodeRefHooks
  ) {}

  static parse(rest: string, deps: NodeRefHooks): NodeView | null {
    if (!rest) return null;
    try {
      return new NodeView(decodeURIComponent(rest), deps);
    } catch {
      return null;
    }
  }

  renderHeader(headerEl: HTMLElement, _ctx: ViewContext): void {
    const node = this.deps.getNode(this.nodeId);
    const type = node?.type ?? this.deps.getRefMeta(this.nodeId)?.type;
    const priority = node?.priority ? ` · ${PRIORITY_LABELS[node.priority]}` : "";
    headerEl.innerHTML = type
      ? `<span class="kind-badge k-${type}">${NODE_NAMES[type]}${priority}</span>`
      : "";
  }

  renderBody(bodyEl: HTMLElement): void {
    const node = this.deps.getNode(this.nodeId);
    const loading = this.needsData(node);
    if (loading) {
      this.fetched = true;
      void this.deps
        .onNodePrefetch(this.nodeId)
        .catch(() => undefined)
        .then(() => this.deps.onViewReady());
    }
    if (!node) {
      const title = this.deps.getRefMeta(this.nodeId)?.display ?? this.nodeId;
      const note = loading ? "Loading…" : "This node is not in the graph.";
      bodyEl.innerHTML = `<h1>${escapeHtml(title)}</h1><p class="panel-empty">${note}</p>`;
      return;
    }

    bodyEl.innerHTML = this.introHtml(node) + this.contentHtml(node) + this.connectionsHtml(node);

    enhanceRelations(bodyEl, this.deps);
    // Docs and flows are for reading: their links point at the map instead of leaving.
    wireRefs(bodyEl, this.deps, { keepOpen: node.type === "doc" || node.type === "flow" });
    wireCopyButtons(bodyEl);
    if (node.type === "doc") wirePassages(bodyEl.querySelector(".doc-body") ?? bodyEl, this.deps);
    if (node.type === "flow") {
      bodyEl
        .querySelectorAll<HTMLElement>("[data-step]")
        .forEach((li) =>
          li.addEventListener("click", () => this.deps.onStep(Number(li.dataset.step)))
        );
    }
    bodyEl
      .querySelector("[data-show-on-map]")
      ?.addEventListener("click", () => this.deps.onShowOnMap(this.mapTargets(node)));
  }

  private needsData(node: ExplorerNode | undefined): boolean {
    if (this.fetched) return false;
    return !node || (childCount(node) > 0 && this.deps.getChildren(node.id).length === 0);
  }

  /** What "Show on map" frames: the node itself, or for a doc, flow or term, what it touches. */
  private mapTargets(node: ExplorerNode): string[] {
    if (node.type !== "doc" && node.type !== "flow" && node.type !== "term") return [node.id];
    const ids = this.deps
      .getLinks(node.id)
      .map((l) => (l.source === node.id ? l.target : l.source));
    return [...new Set(ids)].filter((id) => {
      const type = this.deps.getNode(id)?.type ?? this.deps.getRefMeta(id)?.type;
      return type !== undefined && type !== "doc" && type !== "flow" && type !== "term";
    });
  }

  // ── Sections ───────────────────────────────────────────────────────────────

  private introHtml(node: ExplorerNode): string {
    const path = node.path ?? (node.type === "external" ? undefined : node.id);
    const copy = path
      ? `<div class="node-path"><code>${escapeHtml(path)}</code>` +
        `<button type="button" class="icon-btn" data-copy-path="${escapeHtml(path)}"` +
        ` title="Copy" aria-label="Copy ${escapeHtml(path)}">${COPY_ICON}</button></div>`
      : "";
    const title = node.type === "flow" ? node.description || node.id : nodeTitle(node);
    const lead =
      node.description && node.description !== title
        ? `<p class="node-lead">${escapeHtml(node.description)}</p>`
        : isGhost(node)
          ? `<p class="node-lead">This ${NODE_NAMES[node.type].toLowerCase()} is on disk, but no doc describes it yet.</p>`
          : "";
    const targets = this.mapTargets(node);
    const several = targets.length > 1 || targets[0] !== node.id;
    const show = targets.length
      ? `<button type="button" class="btn solo" data-show-on-map>Show ${several ? `${targets.length} on map` : "on map"}</button>`
      : "";
    return `<h1 class="node-title">${escapeHtml(title)}</h1>${copy}${lead}${this.factsHtml(node)}${show ? `<div class="node-actions">${show}</div>` : ""}`;
  }

  private factsHtml(node: ExplorerNode): string {
    const facts: Array<[string, string]> = [];
    const { detail } = node;
    const text = (key: string): string | undefined =>
      typeof detail[key] === "string" && detail[key] ? (detail[key] as string) : undefined;

    if (node.type === "external") {
      for (const key of Object.keys(detail)) {
        const value = text(key);
        if (value && key !== "desc" && !key.startsWith("_")) facts.push([key, value]);
      }
    } else {
      const boundary = text("boundary");
      const packageName = text("packageName");
      const signature = text("signature");
      if (boundary) facts.push(["Boundary", boundary]);
      if (packageName) facts.push(["Package", packageName]);
      if (signature) facts.push(["Type", signature]);
    }
    if (!facts.length) return "";
    const rows = facts.map(([name, value]) => {
      const isUrl = /^https?:\/\//.test(value);
      const shown = isUrl
        ? `<a href="${escapeHtml(value)}" target="_blank" rel="noopener noreferrer">${escapeHtml(value)}</a>`
        : name === "Type"
          ? `<code>${escapeHtml(value)}</code>`
          : escapeHtml(value);
      return `<dt>${escapeHtml(name)}</dt><dd>${shown}</dd>`;
    });
    return `<dl class="node-facts">${rows.join("")}</dl>`;
  }

  private contentHtml(node: ExplorerNode): string {
    if (node.type === "doc") {
      const html = node.detail.html;
      return typeof html === "string" ? `<article class="doc-body">${html}</article>` : "";
    }
    if (node.type === "flow") return renderFlowSteps(node, this.deps);

    const children = this.deps.getChildren(node.id);
    const childName = node.type === "module" ? "Exports" : "Contents";
    const contents = section(
      childName,
      children.map((c) => nodeLink(c.id, this.deps)),
      children.length <= 12
    );

    const code = node.detail.code;
    if (!Array.isArray(code) || !code.length) return contents;
    const lang = typeof node.detail.fileType === "string" ? node.detail.fileType : "typescript";
    const block =
      `<pre class="tskb-snippet"><code data-lang="${escapeHtml(lang)}">` +
      `${escapeHtml(code.join("\n"))}</code></pre>`;
    const title = node.type === "file" ? "Content" : "Outline of the code";
    return (
      contents +
      `<details class="section"><summary><span>${title}</span></summary>${block}</details>`
    );
  }

  private connectionsHtml(node: ExplorerNode): string {
    const links = this.deps.getLinks(node.id);
    const other = (l: ExplorerLink): string => (l.source === node.id ? l.target : l.source);
    const rows = (picked: ExplorerLink[], note?: (l: ExplorerLink) => string): string[] => {
      const seen = new Set<string>();
      return picked.flatMap((l) => {
        const text = note?.(l) ?? "";
        const key = `${other(l)}|${text}`;
        if (seen.has(key)) return [];
        seen.add(key);
        return [nodeLink(other(l), this.deps, text)];
      });
    };
    const out = (type: ExplorerLink["type"]): ExplorerLink[] =>
      links.filter((l) => l.type === type && l.source === node.id);
    const into = (type: ExplorerLink["type"]): ExplorerLink[] =>
      links.filter((l) => l.type === type && l.target === node.id);

    const name = escapeHtml(nodeTitle(node));
    const relations = [
      ...rows(out("related-to"), (l) => l.label ?? "related"),
      ...rows(into("related-to"), (l) => `${l.label ?? "related"} ${name}`),
    ];
    const typeOnly = (l: ExplorerLink): string => (l.type === "imports-type" ? "types only" : "");

    return (
      section("Docs", rows(into("references")), true) +
      section("Flows", rows(into("flow-step")), true) +
      section("Relations", relations, true) +
      (node.type === "doc" ? section("Mentions", rows(out("references"))) : "") +
      section("Imports", rows([...out("imports"), ...out("imports-type")], typeOnly)) +
      section("Imported by", rows([...into("imports"), ...into("imports-type")], typeOnly))
    );
  }
}
