import { describe, expect, test, vi } from "vitest";
import { render } from "ink-testing-library";
import { Text } from "ink";
import { SearchableList } from "../../../../src/cli/ui/views/SearchableList.tsx";

const items = Array.from({ length: 20 }, (_, i) => ({ id: `item-${i}` }));

const renderList = (onSelect: (x: { id: string }) => void = () => {}) =>
  render(
    <SearchableList
      items={items}
      getKey={(x) => x.id}
      getSearchText={(x) => x.id}
      onSelect={onSelect}
      rows={10}
      placeholder="filter"
      renderRow={(x, sel) => (
        <Text>
          {sel ? "> " : "  "}
          {x.id}
        </Text>
      )}
    />
  );

const DOWN = "\u001b[B";
const tick = () => new Promise((r) => setTimeout(r, 20));
const height = (frame: string | undefined) => (frame ?? "").split("\n").length;

describe("SearchableList", () => {
  test("windows to its rows, and the field says where the highlight is", () => {
    const { lastFrame } = renderList();
    expect(lastFrame()).toContain("item-0");
    expect(lastFrame()).toContain("item-9");
    expect(lastFrame()).not.toContain("item-10");
    expect(lastFrame()).toContain("1/20");
    expect(lastFrame()).toContain("filter"); // the placeholder, while nothing is typed
  });

  test("typing filters the list, and the list keeps its height", async () => {
    const { lastFrame, stdin } = renderList();
    const before = height(lastFrame());
    await tick();
    stdin.write("item-1"); // item-1, item-10 … item-19 → 11 matches
    await tick();
    expect(lastFrame()).toContain("› item-1");
    expect(lastFrame()).not.toContain("item-2");
    expect(lastFrame()).toContain("1/11");
    expect(height(lastFrame())).toBe(before);

    stdin.write("9"); // one match: the rest of the rows stay, blank
    await tick();
    expect(lastFrame()).toContain("item-19");
    expect(height(lastFrame())).toBe(before);

    stdin.write("zzz"); // none
    await tick();
    expect(lastFrame()).toContain("no matches");
    expect(height(lastFrame())).toBe(before);
  });

  test("Enter selects the highlighted filtered item", async () => {
    const onSelect = vi.fn();
    const { stdin } = renderList(onSelect);
    await tick();
    stdin.write("item-7");
    stdin.write("\r");
    await tick();
    expect(onSelect).toHaveBeenCalledWith({ id: "item-7" });
  });

  test("arrow-down scrolls the viewport past the first screen", async () => {
    const { lastFrame, stdin } = renderList();
    await tick();
    for (let i = 0; i < 12; i++) stdin.write(DOWN);
    await tick();
    expect(lastFrame()).toContain("> item-12"); // now within the viewport, highlighted
    expect(lastFrame()).toContain("13/20");
    expect(lastFrame()).not.toContain("item-0");
  });
});
