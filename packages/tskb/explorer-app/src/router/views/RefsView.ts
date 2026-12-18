import type { View, ViewContext } from "../types";
import type { ExplorerNode, NodeRefHooks } from "../../types";
import { byPriority, renderAccordion } from "../components/Accordion";
import { enhanceRelations } from "../components/Relations";
import { wireRefs, wireCopyButtons, wirePassages } from "../components/RefLinks";
import { shortNodeLabel } from "../components/NodeLabel";
import { exportDisplayLabel } from "../../components/nodes/title";
import { escapeHtml } from "../../ui/html";

export type RefsKind = "docs" | "flows";

/**
 * "Docs/Flows related to <node>" — accordion list of every doc or flow that
 * cross-references the given node. The one being read is part of the address, so
 * coming back to the list reopens that one and not the first. Instantiated per
 * navigation with its own deps; call the static parse() factory for hash restoration.
 */
export class RefsView implements View {
  static readonly prefix = "refs";

  get route(): string {
    const list = `${RefsView.prefix}/${encodeURIComponent(this.nodeId)}/${this.kind}`;
    return this.openId === undefined ? list : `${list}/${encodeURIComponent(this.openId)}`;
  }

  get readingId(): string | undefined {
    return this.currentId() || undefined;
  }

  constructor(
    readonly nodeId: string,
    private readonly kind: RefsKind,
    private readonly deps: NodeRefHooks,
    /** The entry being read; "" when the reader closed them all, undefined for the first one. */
    private openId?: string
  ) {}

  static parse(rest: string, deps: NodeRefHooks): RefsView | null {
    const [rawId, kind, openId] = rest.split("/");
    if (!rawId || (kind !== "docs" && kind !== "flows")) return null;
    try {
      const open = openId === undefined ? undefined : decodeURIComponent(openId);
      return new RefsView(decodeURIComponent(rawId), kind, deps, open);
    } catch {
      return null;
    }
  }

  renderHeader(headerEl: HTMLElement, _ctx: ViewContext): void {
    const node = this.deps.getNode(this.nodeId);
    const target = node?.path ?? node?.label ?? this.nodeId;
    const display = node
      ? node.type === "export"
        ? exportDisplayLabel(node.label, node.detail.morphology as string | undefined)
        : shortNodeLabel(node.type, target)
      : this.nodeId;
    const kindLabel = this.kind === "docs" ? "Docs" : "Flows";
    const targetLink =
      `<a class="tskb-ref title-refs-target-link" data-node-id="${escapeHtml(this.nodeId)}"` +
      ` data-node-display="${escapeHtml(target)}"` +
      ` data-no-rewrite>${escapeHtml(display)}</a>`;
    headerEl.dataset.refs = "true";
    headerEl.dataset.refsRoute = this.route;
    headerEl.innerHTML =
      `<span class="kind-badge k-${this.kind === "docs" ? "doc" : "flow"}">${kindLabel}</span>` +
      `<span class="title-refs-target">that mention ${targetLink}</span>`;
    wireRefs(headerEl, this.deps);

    // A hash-restored view can render before the target's folder chunk is loaded,
    // leaving only the registry key to show. Fetch the chunk and repaint — but
    // only while this view still owns the header (the panel strips data-* attrs
    // when the active view changes).
    if (!node) {
      this.deps
        .onNodePrefetch(this.nodeId)
        .then(() => {
          if (headerEl.dataset.refsRoute !== this.route) return;
          if (this.deps.getNode(this.nodeId)) this.renderHeader(headerEl, _ctx);
        })
        .catch(() => {
          /* ignore prefetch errors — the registry key stays as the label */
        });
    }
  }

  renderBody(bodyEl: HTMLElement): void {
    bodyEl.innerHTML = renderAccordion(this.items(), this.kind, this.deps, this.currentId());
    enhanceRelations(bodyEl, this.deps);
    wireRefs(bodyEl, this.deps, { keepOpen: true });
    wireCopyButtons(bodyEl);
    wirePassages(bodyEl, this.deps);
    bodyEl.querySelectorAll<HTMLDetailsElement>("details[data-item-id]").forEach((item) =>
      item.querySelector("summary")!.addEventListener("click", () => {
        // Runs before the browser toggles it.
        const opening = !item.open;
        this.openId = opening ? item.dataset.itemId! : "";
        this.deps.onAddressChange();
        // The one above closes at the same time, which would pull this one out of sight.
        if (opening) requestAnimationFrame(() => item.scrollIntoView({ block: "nearest" }));
      })
    );
  }

  private items(): ExplorerNode[] {
    return byPriority(this.deps.getRefsFor(this.nodeId, this.kind));
  }

  private currentId(): string | null {
    return this.openId ?? this.items()[0]?.id ?? null;
  }
}
