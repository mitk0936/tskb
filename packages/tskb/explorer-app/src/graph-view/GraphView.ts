import * as d3 from "d3";
import type { NodeType } from "../types";
import { layoutConstellation, radiusOf, type Point } from "./constellation";
import type { GraphNode, KnowledgeGraph } from "./model";
import { LABEL_W, type Scene, type SceneItem } from "./scene";

export interface GraphViewHooks {
  /** `at` is the node on screen, for anything that has to sit next to it. */
  onSelect: (nodeId: string, at: DOMRect) => void;
  onHover: (nodeId: string | null, at: DOMRect | null) => void;
  /** The part of the graph the panel leaves free, from the top left. */
  room: () => { width: number; height: number };
}

/** Something on its way from one place to another. */
interface Sprite {
  item: SceneItem;
  from: Point & { a: number };
  to: Point & { a: number };
  now: Point & { a: number };
}

interface Pulse {
  from: string;
  to: string;
  start: number;
  ms: number;
}

const MOVE_MS = 620;
const PULSE_MS = 900;
const STEP_PULSE_MS = 650;
/** How visible the rest of the graph stays behind an open node. */
const BACKDROP = 0.13;
const FOCUS_R = 17;
const ITEM_R = 6;
const STEP_R = 14;
const HIT_PAD = 7;
/** In the overview a node is named once its dot is at least this large on screen. */
const NAMED_R = 5;
const STEP_ZOOM = 1.25;
const MARGIN = 24;
const SANS = `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
/** Docs, flows and terms are written; everything else is code. Their dots differ. */
const ROUND = new Set<NodeType>(["doc", "flow", "term"]);

const easeMove = d3.easeCubicInOut;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * The graph, drawn on a canvas. With nothing open it is a constellation of the whole
 * repo. Opening a node flies to it and fans its connections out around it; a flow
 * becomes a path with numbered stops. Nodes keep their identity through every change,
 * so a connection that is opened glides into the middle.
 */
export class GraphView {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly zoom: d3.ZoomBehavior<HTMLCanvasElement, unknown>;
  private readonly motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  private colors = {} as Record<NodeType | "bg" | "text" | "text2" | "text3" | "line", string>;

  private graph: KnowledgeGraph | null = null;
  private places = new Map<string, Point>();
  private scene: Scene | null = null;
  private sprites = new Map<string, Sprite>();
  private origin: Point = { x: 0, y: 0 };

  private moveStart = -Infinity;
  private backdrop = { from: 0, to: 1, now: 0 };
  private pulses: Pulse[] = [];
  private transform = d3.zoomIdentity;
  private frame = 0;
  /** The reader moved the view; don't undo that when the window changes size. */
  private moved = false;
  private size = { w: 0, h: 0 };
  private wrapCache = new Map<string, string[]>();

  private hoverKey: string | null = null;
  private hintedId: string | null = null;
  private pointedId: string | null = null;
  private litIds: Set<string> | null = null;
  private passage: Set<string> | null = null;
  private step: number | null = null;

  constructor(
    host: HTMLElement,
    private readonly hooks: GraphViewHooks
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.id = "graph";
    this.canvas.setAttribute("role", "img");
    this.canvas.setAttribute("aria-label", "Graph of the docs and the code they describe");
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext("2d")!;

    this.zoom = d3
      .zoom<HTMLCanvasElement, unknown>()
      .scaleExtent([0.1, 4])
      .on("zoom", (event: d3.D3ZoomEvent<HTMLCanvasElement, unknown>) => {
        this.transform = event.transform;
        if (event.sourceEvent) {
          this.moved = true;
          this.setHover(null);
        }
        this.draw();
      });
    d3.select(this.canvas).call(this.zoom).on("dblclick.zoom", null);

    this.canvas.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "touch" && !e.buttons) this.setHover(this.hit(e.offsetX, e.offsetY));
    });
    this.canvas.addEventListener("pointerleave", () => this.setHover(null));
    this.canvas.addEventListener("click", (e) => {
      const key = this.hit(e.offsetX, e.offsetY);
      if (!key) return;
      const at = this.rectOf(key);
      this.setHover(null);
      this.hooks.onSelect(this.idOf(key), at);
    });

    new ResizeObserver(() => this.resize()).observe(host);
    this.readColors();
    new MutationObserver(() => {
      this.readColors();
      this.draw();
    }).observe(document.documentElement, { attributeFilter: ["data-theme"] });
  }

  setGraph(graph: KnowledgeGraph): void {
    this.graph = graph;
    this.places = layoutConstellation(graph);
    this.resize();
    this.moveStart = performance.now();
    this.frameScene(0);
    this.draw();
  }

  has(nodeId: string): boolean {
    return this.scene
      ? this.scene.items.some((i) => i.id === nodeId)
      : (this.graph?.nodes.has(nodeId) ?? false);
  }

  /** Opens a scene, or the whole graph for null. */
  show(scene: Scene | null): void {
    if (!this.graph) return;
    const t = this.progress();
    this.settle(t);
    const place = scene ? this.places.get(scene.focusId) : undefined;
    this.origin = place ?? { x: 0, y: 0 };
    this.scene = scene;
    this.step = null;
    this.pointedId = null;
    this.passage = null;
    this.hoverKey = null;
    this.moved = false;

    const next = new Map<string, Sprite>();
    for (const item of scene?.items ?? []) {
      const was = this.sprites.get(item.key);
      const home = this.places.get(item.id) ?? this.origin;
      const from = was ? { ...was.now } : { ...home, a: this.backdrop.now };
      const to = { x: this.origin.x + item.x, y: this.origin.y + item.y, a: 1 };
      next.set(item.key, { item, from, to, now: { ...from } });
    }
    // What is no longer shown goes back to its place in the constellation.
    for (const [key, sprite] of this.sprites) {
      if (next.has(key)) continue;
      const home = this.places.get(sprite.item.id) ?? this.origin;
      next.set(key, { ...sprite, from: { ...sprite.now }, to: { ...home, a: 0 } });
    }
    this.sprites = next;
    this.backdrop = { from: this.backdrop.now, to: scene ? BACKDROP : 1, now: this.backdrop.now };

    const now = performance.now();
    this.moveStart = this.motion.matches ? -Infinity : now;
    this.pulses = this.motion.matches
      ? []
      : (scene?.edges ?? []).map((e, i) => ({
          ...e,
          start: now + MOVE_MS + (scene!.kind === "flow" ? i * STEP_PULSE_MS : i * 12),
          ms: scene!.kind === "flow" ? STEP_PULSE_MS : PULSE_MS,
        }));
    this.frameScene(MOVE_MS);
    this.draw();
  }

  /** Looks at one step of the open flow, or at the whole path for null. */
  setStep(step: number | null): void {
    if (this.scene?.kind !== "flow" || step === this.step) return;
    const came = step !== null && this.step === step - 1;
    this.step = step;
    this.pulses = [];
    if (step === null) {
      this.frameScene(450);
    } else {
      const { items } = this.scene;
      const at = items[step];
      if (came && !this.motion.matches) {
        const [from, to] = [items[step - 1].key, at.key];
        this.pulses = [{ from, to, start: performance.now(), ms: STEP_PULSE_MS }];
      }
      const { w, h } = this.room();
      // Centred on the stop together with its text, which is on its outer side.
      const middle = at.x ? at.x * 2 : LABEL_W / 2;
      const x = w / 2 - (this.origin.x + middle) * STEP_ZOOM;
      const y = h / 2 - (this.origin.y + at.y) * STEP_ZOOM;
      this.moveTo(d3.zoomIdentity.translate(x, y).scale(STEP_ZOOM), 450);
    }
    this.draw();
  }

  /** Lights these nodes and dims the rest, for search results. */
  setLit(nodeIds: string[] | null): void {
    this.litIds = nodeIds && new Set(nodeIds);
    this.draw();
  }

  /** Lights the nodes the passage under the pointer mentions. */
  setPassage(nodeIds: string[]): void {
    const shown = nodeIds.filter((id) => this.scene && this.has(id));
    this.passage = shown.length ? new Set(shown) : null;
    this.draw();
  }

  hint(nodeId: string | null): void {
    if (this.hintedId === nodeId) return;
    this.hintedId = nodeId;
    this.draw();
  }

  /** Keeps a mark on a node the reader pointed at from a doc. */
  point(nodeId: string | null): void {
    this.pointedId = nodeId;
    if (nodeId && this.scene && !this.motion.matches) {
      const key = this.scene.items.find((i) => i.id === nodeId)?.key;
      if (key && key !== this.scene.focusId) {
        this.pulses = [
          { from: this.scene.focusId, to: key, start: performance.now(), ms: PULSE_MS },
        ];
      }
    }
    this.draw();
  }

  zoomBy(factor: number): void {
    this.moved = true;
    d3.select(this.canvas).transition().duration(200).call(this.zoom.scaleBy, factor);
  }

  fit(): void {
    this.moved = false;
    this.step = null;
    this.frameScene(350);
    this.draw();
  }

  // ── Viewport ───────────────────────────────────────────────────────────────

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.size = { w, h };
    if (!this.moved) this.frameScene(0);
    this.paint(performance.now());
  }

  private room(): { w: number; h: number } {
    const { width, height } = this.hooks.room();
    return { w: width, h: height };
  }

  /** Brings the open scene, or the whole constellation, into view. */
  private frameScene(ms: number): void {
    if (!this.size.w) return;
    const { w, h } = this.room();
    let box: Scene["bounds"];
    let [minK, maxK] = [0.15, 1.1];
    if (this.scene) {
      const { x0, y0, x1, y1 } = this.scene.bounds;
      const { x, y } = this.origin;
      box = { x0: x0 + x, x1: x1 + x, y0: y0 + y, y1: y1 + y };
      [minK, maxK] = [this.scene.compact ? 0.8 : 0.5, 1.15];
    } else {
      // Leave out the few nodes that drifted furthest; they would shrink all the others.
      const xs = [...this.places.values()].map((p) => p.x).sort(d3.ascending);
      const ys = [...this.places.values()].map((p) => p.y).sort(d3.ascending);
      const edge = (v: number[], q: number): number => d3.quantileSorted(v, q) ?? 0;
      box = { x0: edge(xs, 0.01), x1: edge(xs, 0.99), y0: edge(ys, 0.01), y1: edge(ys, 0.99) };
    }
    const { x0, y0, x1, y1 } = box;
    const fit = Math.min((w - MARGIN * 2) / (x1 - x0 || 1), (h - MARGIN * 4) / (y1 - y0 || 1));
    const k = Math.max(minK, Math.min(maxK, fit));
    // What does not fit at a readable size stays centred on the node itself.
    const cx = (x1 - x0) * k > w + 1 && this.scene ? this.origin.x : (x0 + x1) / 2;
    const top = (y1 - y0) * k > h - MARGIN * 4 && this.scene?.kind === "flow";
    const ty = top ? MARGIN * 2 - y0 * k : h / 2 - ((y0 + y1) / 2) * k;
    this.moveTo(d3.zoomIdentity.translate(w / 2 - cx * k, ty).scale(k), ms);
  }

  private moveTo(transform: d3.ZoomTransform, ms: number): void {
    const canvas = d3.select(this.canvas);
    canvas.interrupt();
    if (!ms || this.motion.matches) canvas.call(this.zoom.transform, transform);
    else canvas.transition().duration(ms).ease(easeMove).call(this.zoom.transform, transform);
  }

  // ── Pointer ────────────────────────────────────────────────────────────────

  private setHover(key: string | null): void {
    if (key === this.hoverKey) return;
    this.hoverKey = key;
    this.canvas.style.cursor = key ? "pointer" : "";
    this.hooks.onHover(key && this.idOf(key), key ? this.rectOf(key) : null);
    this.draw();
  }

  private idOf(key: string): string {
    return this.sprites.get(key)?.item.id ?? key;
  }

  /** The node at a point of the canvas: its dot, or in a scene also its text. */
  private hit(px: number, py: number): string | null {
    const [x, y] = this.transform.invert([px, py]);
    const pad = HIT_PAD / this.transform.k;
    if (!this.scene) {
      let best: string | null = null;
      let bestD = Infinity;
      for (const [id, p] of this.places) {
        const d = Math.hypot(p.x - x, p.y - y) - radiusOf(this.graph!.nodes.get(id)!.degree);
        if (d < pad && d < bestD) [best, bestD] = [id, d];
      }
      return best;
    }
    for (const item of this.scene.items) {
      const b = this.boxOf(item);
      if (x >= b.x0 - pad && x <= b.x1 + pad && y >= b.y0 - 3 && y <= b.y1 + 3) return item.key;
    }
    return null;
  }

  private boxOf(item: SceneItem): Scene["bounds"] {
    const x = this.origin.x + item.x;
    const y = this.origin.y + item.y;
    const r = this.radius(item);
    if (item.side === "below") return { x0: x - r, x1: x + r, y0: y - r, y1: y + r };
    const reach = r + 8 + LABEL_W;
    const half = Math.max(r, ((item.lines + (item.note ? 1 : 0)) * 16) / 2);
    return item.side === "left"
      ? { x0: x - reach, x1: x + r, y0: y - half, y1: y + half }
      : { x0: x - r, x1: x + reach, y0: y - half, y1: y + half };
  }

  private rectOf(key: string): DOMRect {
    const sprite = this.sprites.get(key);
    const at = this.scene && sprite ? sprite.to : (this.places.get(key) ?? this.origin);
    const r = this.scene && sprite ? this.radius(sprite.item) : 8;
    const host = this.canvas.getBoundingClientRect();
    const { k } = this.transform;
    const [x, y] = this.transform.apply([at.x, at.y]);
    return new DOMRect(host.left + x - r * k, host.top + y - r * k, r * 2 * k, r * 2 * k);
  }

  // ── Painting ───────────────────────────────────────────────────────────────

  private readColors(): void {
    const css = getComputedStyle(document.documentElement);
    const read = (name: string): string => css.getPropertyValue(name).trim();
    for (const type of [
      "folder",
      "module",
      "export",
      "doc",
      "flow",
      "term",
      "external",
      "file",
    ] as const) {
      this.colors[type] = read(`--n-${type}`);
    }
    Object.assign(this.colors, {
      bg: read("--canvas"),
      text: read("--text"),
      text2: read("--text-2"),
      text3: read("--text-3"),
      line: read("--line"),
    });
  }

  /** Paints on the next frame; keeps painting for as long as something moves. */
  private draw(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame((now) => {
      this.frame = 0;
      this.paint(now);
      this.pulses = this.pulses.filter((p) => now < p.start + p.ms);
      if (this.progress() < 1 || this.pulses.length) this.draw();
    });
  }

  private progress(): number {
    return Math.min(1, Math.max(0, (performance.now() - this.moveStart) / MOVE_MS));
  }

  private settle(progress: number): void {
    const t = easeMove(progress);
    for (const [key, s] of this.sprites) {
      s.now = {
        x: lerp(s.from.x, s.to.x, t),
        y: lerp(s.from.y, s.to.y, t),
        a: lerp(s.from.a, s.to.a, t),
      };
      if (progress === 1 && s.to.a === 0) this.sprites.delete(key);
    }
    this.backdrop.now = lerp(this.backdrop.from, this.backdrop.to, t);
  }

  private paint(now: number): void {
    if (!this.graph || !this.size.w) return;
    this.settle(this.progress());
    const { ctx, transform: t } = this;
    const dpr = this.canvas.width / this.size.w;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(dpr * t.k, 0, 0, dpr * t.k, dpr * t.x, dpr * t.y);
    ctx.textBaseline = "middle";
    this.paintConstellation();
    if (this.sprites.size) this.paintScene(now);
    ctx.globalAlpha = 1;
  }

  private paintConstellation(): void {
    const { ctx, places, backdrop } = this;
    const graph = this.graph!;
    const k = this.transform.k;
    const overview = !this.scene;
    const centre = overview ? (this.hoverKey ?? this.hintedId) : null;
    const near = centre && graph.nodes.has(centre) ? this.around(centre) : this.litIds;

    if (backdrop.now > BACKDROP + 0.01) {
      const strength = (backdrop.now - BACKDROP) / (1 - BACKDROP);
      ctx.lineWidth = 1 / Math.max(k, 0.5);
      for (const e of graph.edges) {
        const a = places.get(e.source)!;
        const b = places.get(e.target)!;
        const own = centre !== null && (e.source === centre || e.target === centre);
        ctx.globalAlpha = strength * (own ? 0.9 : near ? 0.05 : e.type === "contains" ? 0.16 : 0.3);
        ctx.strokeStyle =
          e.type === "contains" ? this.colors.text3 : this.colors[graph.nodes.get(e.source)!.type];
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    for (const n of graph.nodes.values()) {
      if (this.sprites.has(n.id)) continue;
      const p = places.get(n.id)!;
      // Behind an open node, keep the space its connections are written in clear.
      const clear = overview ? 1 : this.distanceTo(p);
      ctx.globalAlpha = backdrop.now * clear * (overview && near && !near.has(n.id) ? 0.15 : 1);
      this.dot(p.x, p.y, radiusOf(n.degree), n.type);
    }
    if (overview && backdrop.now > 0.5) this.paintNames(near, centre);
  }

  /** 0 inside the open scene, rising to 1 a little way outside it. */
  private distanceTo(p: Point): number {
    const { x0, y0, x1, y1 } = this.scene!.bounds;
    const dx = Math.max(this.origin.x + x0 - p.x, p.x - this.origin.x - x1, 0);
    const dy = Math.max(this.origin.y + y0 - p.y, p.y - this.origin.y - y1, 0);
    return lerp(1, Math.min(1, Math.hypot(dx, dy) / 120), easeMove(this.progress()));
  }

  private around(id: string): Set<string> {
    const ids = new Set([id]);
    for (const e of this.graph!.edgesOf.get(id) ?? []) ids.add(e.source).add(e.target);
    return ids;
  }

  /** Names as many nodes as fit without touching, the best connected first. */
  private paintNames(near: Set<string> | null, centre: string | null): void {
    const { ctx } = this;
    const k = this.transform.k;
    const { w, h } = this.size;
    const taken: Array<[number, number, number, number]> = [];
    const rank = (n: GraphNode): number => (n.id === centre ? 1e6 : n.degree);
    const named = [...this.graph!.nodes.values()]
      .filter((n) => (near ? near.has(n.id) : radiusOf(n.degree) * k >= NAMED_R))
      .sort((a, b) => rank(b) - rank(a))
      .slice(0, 240);
    for (const n of named) {
      const p = this.places.get(n.id)!;
      const r = radiusOf(n.degree);
      const [sx, sy] = this.transform.apply([p.x, p.y + r]);
      if (sx < 0 || sy < 0 || sx > w || sy > h) continue;
      const lines = this.wrap(n.title, 140, ROUND.has(n.type) ? 2 : 1, "12px");
      const half = Math.max(...lines.map((l) => this.width(l, "12px"))) / 2 + 4;
      const bottom = sy + 4 + lines.length * 15;
      const box: [number, number, number, number] = [sx - half, sy + 2, sx + half, bottom];
      const clash = taken.some(
        (o) => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1]
      );
      if (clash) continue;
      taken.push(box);
      ctx.globalAlpha = this.backdrop.now;
      const strong = n.id === centre || ROUND.has(n.type);
      const color = strong ? this.colors.text : this.colors.text3;
      lines.forEach((line, i) =>
        this.text(line, p.x, p.y + r + (10 + i * 15) / k, "center", color, `${12 / k}px`, 4 / k)
      );
    }
  }

  private paintScene(now: number): void {
    const { ctx, sprites } = this;
    const scene = this.scene;
    const focus = scene?.focusId;
    const calm = this.passage ?? this.litIds;
    const active = this.hoverKey ? this.idOf(this.hoverKey) : (this.hintedId ?? this.pointedId);
    const strength = (s: Sprite): number => {
      if (s.item.id === active || s.item.id === focus) return 1;
      if (this.step !== null) return s.item.step === this.step + 1 ? 1 : 0.3;
      return calm && !calm.has(s.item.id) ? 0.22 : 1;
    };

    for (const e of scene?.edges ?? []) {
      const [a, b] = [sprites.get(e.from), sprites.get(e.to)];
      if (!a || !b) continue;
      const on = b.item.id === active || this.passage?.has(b.item.id);
      ctx.globalAlpha = Math.min(a.now.a, b.now.a) * strength(b) * (on ? 1 : 0.5);
      ctx.strokeStyle = this.colors[e.type];
      ctx.lineWidth = scene!.kind === "flow" ? 2.5 : on ? 2 : 1.25;
      this.curve(a.now, b.now);
      ctx.stroke();
    }
    for (const p of this.pulses) this.paintPulse(p, now);

    const arrived = easeMove(this.progress());
    for (const head of scene?.headings ?? []) {
      ctx.globalAlpha = arrived * (calm || this.step !== null ? 0.4 : 1);
      const align = head.side === "left" ? "right" : "left";
      const x = this.origin.x + head.x;
      this.text(head.text, x, this.origin.y + head.y, align, this.colors.text3, "600 12px", 4);
    }

    for (const s of sprites.values()) {
      const { item, now: p } = s;
      const visible = p.a * strength(s);
      if (visible < 0.01) continue;
      const r = this.radius(item);
      const marked = item.id === active || item.id === focus;
      if (marked) {
        ctx.globalAlpha = p.a * 0.22;
        ctx.fillStyle = this.colors[item.type];
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = visible;
      if (item.step) this.stop(item, p.x, p.y, r);
      else this.dot(p.x, p.y, r, item.type);
      ctx.globalAlpha = s.to.a ? visible * arrived : 0;
      this.paintLabel(item, p.x, p.y, r, marked);
    }
  }

  private paintLabel(item: SceneItem, x: number, y: number, r: number, marked: boolean): void {
    const main = item.side === "below";
    const size = main ? "600 14px" : item.step ? "600 13px" : "13px";
    if (!item.lines) return;
    const lines = this.wrap(item.title, main ? 230 : LABEL_W, item.lines, size);
    const color = marked || item.step ? this.colors.text : this.colors.text2;
    if (main) {
      lines.forEach((l, i) => this.text(l, x, y + r + 20 + i * 18, "center", color, size, 5));
      return;
    }
    const dir = item.side === "left" ? -1 : 1;
    const align = item.side === "left" ? "right" : "left";
    const tx = x + dir * (r + 8);
    const notes = item.note ? this.wrap(item.note, LABEL_W, item.step ? 2 : 1, "12px") : [];
    let ly = y - ((lines.length + notes.length - 1) * 16) / 2;
    for (const line of lines) {
      this.text(line, tx, ly, align, color, size, 4);
      ly += 16;
    }
    for (const line of notes) {
      this.text(line, tx, ly, align, this.colors.text3, "12px", 4);
      ly += 16;
    }
  }

  /** A light running along an edge, to show which way to read it. */
  private paintPulse(pulse: Pulse, now: number): void {
    const t = (now - pulse.start) / pulse.ms;
    const a = this.sprites.get(pulse.from);
    const b = this.sprites.get(pulse.to);
    if (t < 0 || t > 1 || !a || !b) return;
    const at = this.along(a.now, b.now, d3.easeCubicInOut(t));
    const { ctx } = this;
    ctx.fillStyle = this.colors[b.item.type];
    for (const [r, alpha] of [
      [7, 0.25],
      [3.2, 1],
    ]) {
      ctx.globalAlpha = alpha * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1));
      ctx.beginPath();
      ctx.arc(at.x, at.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ── Shapes ─────────────────────────────────────────────────────────────────

  private radius(item: SceneItem): number {
    return item.side === "below" ? FOCUS_R : item.step ? STEP_R : ITEM_R;
  }

  private dot(x: number, y: number, r: number, type: NodeType): void {
    const { ctx } = this;
    ctx.fillStyle = this.colors[type];
    ctx.beginPath();
    if (ROUND.has(type)) ctx.arc(x, y, r, 0, Math.PI * 2);
    else ctx.roundRect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8, r * 0.45);
    ctx.fill();
  }

  /** A numbered stop of a flow, in the colour of the node it stands for. */
  private stop(item: SceneItem, x: number, y: number, r: number): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = this.colors.bg;
    ctx.fill();
    ctx.strokeStyle = this.colors[item.type];
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.font = `600 13px ${SANS}`;
    ctx.textAlign = "center";
    ctx.fillStyle = this.colors.text;
    ctx.fillText(String(item.step), x, y + 0.5);
  }

  private controls(a: Point, b: Point): [Point, Point] {
    if (this.scene?.kind === "flow") {
      const y = (a.y + b.y) / 2;
      return [
        { x: a.x, y },
        { x: b.x, y },
      ];
    }
    const x = (a.x + b.x) / 2;
    return [
      { x, y: a.y },
      { x, y: b.y },
    ];
  }

  private curve(a: Point, b: Point): void {
    const [c, d] = this.controls(a, b);
    this.ctx.beginPath();
    this.ctx.moveTo(a.x, a.y);
    this.ctx.bezierCurveTo(c.x, c.y, d.x, d.y, b.x, b.y);
  }

  private along(a: Point, b: Point, t: number): Point {
    const [c, d] = this.controls(a, b);
    const u = 1 - t;
    const at = (p: "x" | "y"): number =>
      u ** 3 * a[p] + 3 * u * u * t * c[p] + 3 * u * t * t * d[p] + t ** 3 * b[p];
    return { x: at("x"), y: at("y") };
  }

  // ── Text ───────────────────────────────────────────────────────────────────

  /** Text with a rim in the background colour, so lines behind it don't cut through. */
  private text(
    text: string,
    x: number,
    y: number,
    align: CanvasTextAlign,
    color: string,
    size: string,
    rim: number
  ): void {
    const { ctx } = this;
    ctx.font = `${size} ${SANS}`;
    ctx.textAlign = align;
    ctx.lineJoin = "round";
    ctx.lineWidth = rim;
    ctx.strokeStyle = this.colors.bg;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  private width(text: string, size: string): number {
    this.ctx.font = `${size} ${SANS}`;
    return this.ctx.measureText(text).width;
  }

  /** Breaks text into at most `max` lines, ending in "…" when it has to be cut. */
  private wrap(text: string, width: number, max: number, size: string): string[] {
    const key = `${size}|${width}|${max}|${text}`;
    const known = this.wrapCache.get(key);
    if (known) return known;
    const lines: string[] = [];
    let line = "";
    const words = text.split(/\s+/);
    for (const [i, word] of words.entries()) {
      const longer = line ? `${line} ${word}` : word;
      if (!line || this.width(longer, size) <= width) line = longer;
      else if (lines.length < max - 1) {
        lines.push(line);
        line = word;
      } else {
        line = [line, ...words.slice(i)].join(" ");
        break; // cut to size below
      }
    }
    if (this.width(line, size) > width) {
      while (line && this.width(`${line}…`, size) > width) line = line.slice(0, -1);
      line = `${line.trimEnd()}…`;
    }
    lines.push(line);
    this.wrapCache.set(key, lines);
    return lines;
  }
}
