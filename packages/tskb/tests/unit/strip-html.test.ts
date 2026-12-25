import { describe, it, expect } from "vitest";
import { stripHtml } from "../../src/core/search/strip-html.js";

describe("stripHtml", () => {
  it("keeps the text and drops the tags with their attributes", () => {
    expect(stripHtml('<p class="note">Stale   prices</p><p>are dropped</p>')).toBe(
      "Stale prices are dropped"
    );
  });

  it("reads escaped code once, as the reader sees it", () => {
    expect(stripHtml("<code>Map&lt;string, A &amp; B&gt;</code>")).toBe("Map<string, A & B>");
    expect(stripHtml("say &quot;hi&quot;")).toBe('say "hi"');
    expect(stripHtml("&amp;lt;")).toBe("&lt;");
  });
});
