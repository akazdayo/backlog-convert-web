import { describe, expect, it } from "vitest";
import { convert } from "../src/converter";

describe("headings", () => {
  it("converts # to * (level 1)", () => {
    expect(convert("# Title")).toBe("* Title");
  });
  it("converts ## to ** (level 2)", () => {
    expect(convert("## Sub")).toBe("** Sub");
  });
  it("converts up to level 6", () => {
    expect(convert("###### Deep")).toBe("****** Deep");
  });
});

describe("bold", () => {
  it("converts **bold** to ''bold''", () => {
    expect(convert("**bold**")).toBe("''bold''");
  });
  it("converts __bold__ to ''bold''", () => {
    expect(convert("__bold__")).toBe("''bold''");
  });
});

describe("italic", () => {
  it("converts *italic* to '''italic'''", () => {
    expect(convert("*italic*")).toBe("'''italic'''");
  });
  it("converts _italic_ to '''italic'''", () => {
    expect(convert("_italic_")).toBe("'''italic'''");
  });
});

describe("strikethrough", () => {
  it("converts ~~text~~ to %%text%%", () => {
    expect(convert("~~text~~")).toBe("%%text%%");
  });
});

describe("unordered lists", () => {
  it("top level item uses single dash", () => {
    expect(convert("- item")).toBe("- item");
  });
  it("normalizes * marker to dash", () => {
    expect(convert("* item")).toBe("- item");
  });
  it("normalizes + marker to dash", () => {
    expect(convert("+ item")).toBe("- item");
  });
  it("nested becomes -- prefix on next line", () => {
    expect(convert("- a\n  - b")).toBe("- a\n-- b");
  });
  it("deeply nested becomes --- prefix", () => {
    expect(convert("- a\n  - b\n    - c")).toBe("- a\n-- b\n--- c");
  });
});

describe("ordered lists", () => {
  it("converts 1. to + prefix", () => {
    expect(convert("1. first")).toBe("+ first");
  });
  it("converts all numbered items to + prefix", () => {
    expect(convert("1. a\n2. b\n3. c")).toBe("+ a\n+ b\n+ c");
  });
});

describe("task lists", () => {
  it("preserves unchecked box", () => {
    expect(convert("- [ ] todo")).toBe("- [ ] todo");
  });
  it("preserves checked box", () => {
    expect(convert("- [x] done")).toBe("- [x] done");
  });
  it("handles nested task items", () => {
    expect(convert("- [ ] parent\n  - [ ] child")).toBe(
      "- [ ] parent\n-- [ ] child",
    );
  });
});

describe("code blocks", () => {
  it("converts fenced with lang to {code:lang}", () => {
    expect(convert("```js\nconst x = 1;\n```")).toBe(
      "{code:js}\nconst x = 1;\n{/code}",
    );
  });
  it("converts fenced without lang to {code}", () => {
    expect(convert("```\nplain\n```")).toBe("{code}\nplain\n{/code}");
  });
});

describe("inline code", () => {
  it("strips backticks and outputs plain text", () => {
    expect(convert("use `git status` now")).toBe("use git status now");
  });
});

describe("links", () => {
  it("converts [text](url) to [[text>url]]", () => {
    expect(convert("[link](https://example.com)")).toBe(
      "[[link>https://example.com]]",
    );
  });
  it("converts bare url link to [[url]]", () => {
    expect(convert("[https://example.com](https://example.com)")).toBe(
      "[[https://example.com]]",
    );
  });
});

describe("tables", () => {
  it("converts header table adding h suffix to header row", () => {
    const input = "| A | B |\n|---|---|\n| 1 | 2 |";
    expect(convert(input)).toBe("| A | B |h\n| 1 | 2 |");
  });
  it("handles multi-row tables", () => {
    const input = "| A | B |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |";
    expect(convert(input)).toBe("| A | B |h\n| 1 | 2 |\n| 3 | 4 |");
  });
});

describe("blockquotes", () => {
  it("preserves > prefix", () => {
    expect(convert("> quoted")).toBe("> quoted");
  });
  it("preserves multi-line blockquote", () => {
    expect(convert("> line1\n> line2")).toBe("> line1\n> line2");
  });
});

describe("line breaks", () => {
  it("converts trailing two spaces to &br;", () => {
    expect(convert("line1  \nline2")).toBe("line1&br;\nline2");
  });
  it("converts trailing backslash to &br;", () => {
    expect(convert("line1\\\nline2")).toBe("line1&br;\nline2");
  });
});

describe("paragraphs", () => {
  it("separates paragraphs with blank lines", () => {
    expect(convert("first\n\nsecond")).toBe("first\n\nsecond");
  });
  it("preserves soft newlines within paragraph", () => {
    expect(convert("line1\nline2")).toBe("line1\nline2");
  });
});

describe("ignored / preserved constructs", () => {
  it("preserves horizontal rule as literal text", () => {
    expect(convert("---")).toBe("---");
  });
  it("preserves image markdown as literal text", () => {
    expect(convert("![alt](https://example.com/x.png)")).toBe(
      "![alt](https://example.com/x.png)",
    );
  });
  it("preserves mentions as literal text", () => {
    expect(convert("@user hello")).toBe("@user hello");
  });
  it("strips HTML comments", () => {
    expect(convert("<!-- hidden -->\nvisible")).toBe("visible");
  });
  it("treats GitHub alert as blockquote", () => {
    expect(convert("> [!NOTE]\n> useful info")).toBe(
      "> [!NOTE]\n> useful info",
    );
  });
  it("preserves footnote refs as literal text", () => {
    expect(convert("text[^1]")).toBe("text[^1]");
  });
  it("preserves HTML sub/sup as literal text", () => {
    expect(convert("H<sub>2</sub>O")).toBe("H<sub>2</sub>O");
  });
});

describe("escaping", () => {
  it("converts escaped asterisk to Backlog escape form", () => {
    expect(convert("\\*not bold\\*")).toBe("\\\\*not bold\\\\*");
  });
  it("preserves escaped chars inside code fences unchanged", () => {
    expect(convert("```\n\\*literal\\*\n```")).toBe(
      "{code}\n\\*literal\\*\n{/code}",
    );
  });
});