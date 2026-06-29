import MarkdownIt from "markdown-it";

const md = new MarkdownIt({
  html: false,
  breaks: false,
  linkify: false,
  typographer: false,
});

const TASK_RE = /^\[([ xX])\]\s+/;

// Private-use area sentinels for escaped Backlog-special chars.
// We replace markdown's `\<char>` with a sentinel BEFORE parsing so
// markdown-it does not consume the backslash, then restore as Backlog's
// escape form `\\<char>` in the final output.
const ESCAPE_MAP: Record<string, string> = {
  "*": "\uE001",
  "-": "\uE002",
  "+": "\uE003",
  "|": "\uE004",
  ">": "\uE005",
  "&": "\uE006",
  "%": "\uE007",
  "[": "\uE008",
  "]": "\uE009",
  "\\": "\uE00A",
  "{": "\uE00B",
  "}": "\uE00C",
};
const SENTINEL_TO_BACKLOG: Record<string, string> = {};
for (const [ch, sent] of Object.entries(ESCAPE_MAP)) {
  SENTINEL_TO_BACKLOG[sent] = "\\\\" + ch;
}
const ESCAPE_RE = /\\([*\-+|>&%[\]\\{}])/g;

function preprocessEscapes(input: string): string {
  const lines = input.split("\n");
  let inFence = false;
  let fenceMarker = "";
  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceMarker = marker;
      } else if (marker === fenceMarker) {
        inFence = false;
      }
      continue;
    }
    if (inFence) continue;
    lines[idx] = line.replace(ESCAPE_RE, (_m, ch: string) => {
      const sent = ESCAPE_MAP[ch];
      return sent ?? ch;
    });
  }
  return lines.join("\n");
}

function restoreEscapes(output: string): string {
  return output.replace(/[\uE001-\uE00C]/g, (s) => SENTINEL_TO_BACKLOG[s] ?? s);
}

function stripHtmlComments(s: string): string {
  return s.replace(/<!--[\s\S]*?-->/g, "");
}

function renderInline(tokens: any[]): string {
  let out = "";
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    switch (t.type) {
      case "text":
        out += t.content;
        i++;
        break;
      case "softbreak":
        out += "\n";
        i++;
        break;
      case "hardbreak":
        out += "&br;\n";
        i++;
        break;
      case "strong_open":
      case "strong_close":
        out += "''";
        i++;
        break;
      case "em_open":
      case "em_close":
        out += "'''";
        i++;
        break;
      case "s_open":
      case "s_close":
        out += "%%";
        i++;
        break;
      case "code_inline":
        out += t.content;
        i++;
        break;
      case "link_open":
        if (t.nesting === 1) {
          const hrefAttr = t.attrs
            ? t.attrs.find((a: string[]) => a[0] === "href")
            : null;
          const href = hrefAttr ? hrefAttr[1] : "";
          let j = i + 1;
          const inner: any[] = [];
          let depth = 1;
          while (j < tokens.length && depth > 0) {
            if (tokens[j].type === "link_open") depth++;
            if (tokens[j].type === "link_close") depth--;
            if (depth > 0) inner.push(tokens[j]);
            j++;
          }
          const text = renderInline(inner);
          out += text === href ? `[[${href}]]` : `[[${text}>${href}]]`;
          i = j;
        } else {
          i++;
        }
        break;
      case "link_close":
        i++;
        break;
      case "image": {
        const srcAttr = t.attrs
          ? t.attrs.find((a: string[]) => a[0] === "src")
          : null;
        const src = srcAttr ? srcAttr[1] : "";
        const alt = (t.children || [])
          .filter((c: any) => c.type === "text")
          .map((c: any) => c.content)
          .join("");
        out += `![${alt}](${src})`;
        i++;
        break;
      }
      default:
        if (t.children && t.children.length) {
          out += renderInline(t.children);
        } else {
          out += t.content;
        }
        i++;
        break;
    }
  }
  return out;
}

function findMatching(tokens: any[], openIdx: number): number {
  const openType = tokens[openIdx].type;
  const closeType = openType.replace(/_open$/, "_close");
  let depth = 0;
  for (let k = openIdx; k < tokens.length; k++) {
    if (tokens[k].type === openType) depth++;
    if (tokens[k].type === closeType) {
      depth--;
      if (depth === 0) return k;
    }
  }
  return tokens.length - 1;
}

interface ConverterState {
  listDepth: number;
  isOrdered: boolean[];
  inBlockquote: number;
}

function renderBlock(
  tokens: any[],
  start: number,
  end: number,
  state: ConverterState,
  out: string[],
): void {
  let i = start;
  const pfx = () => "> ".repeat(state.inBlockquote);
  while (i < end) {
    const t = tokens[i];
    switch (t.type) {
      case "heading_open": {
        const level = parseInt(t.tag.slice(1), 10);
        const inline = tokens[i + 1];
        const starPrefix = "*".repeat(level);
        let text = renderInline(inline.children || []);
        text = stripHtmlComments(text).trim();
        out.push(`${starPrefix} ${text}`);
        i += 3;
        break;
      }

      case "paragraph_open": {
        const inline = tokens[i + 1];
        let text = renderInline(inline.children || []);
        text = stripHtmlComments(text).trim();
        if (text !== "") {
          const prefix = pfx();
          out.push(
            prefix ? prefix + text.split("\n").join("\n" + prefix) : text,
          );
        }
        i += 3;
        break;
      }

      case "bullet_list_open": {
        state.isOrdered[state.listDepth] = false;
        state.listDepth++;
        const close = findMatching(tokens, i);
        const listBuf: string[] = [];
        renderBlock(tokens, i + 1, close, state, listBuf);
        state.listDepth--;
        out.push(listBuf.join("\n"));
        i = close + 1;
        break;
      }

      case "ordered_list_open": {
        state.isOrdered[state.listDepth] = true;
        state.listDepth++;
        const close = findMatching(tokens, i);
        const listBuf: string[] = [];
        renderBlock(tokens, i + 1, close, state, listBuf);
        state.listDepth--;
        out.push(listBuf.join("\n"));
        i = close + 1;
        break;
      }

      case "list_item_open": {
        const itemClose = findMatching(tokens, i);
        const depth = state.listDepth - 1;
        const ordered = state.isOrdered[depth];
        const marker = ordered ? "+" : "-".repeat(depth + 1);
        const itemBuf: string[] = [];
        let firstPara = true;
        let j = i + 1;
        while (j < itemClose) {
          const c = tokens[j];
          if (c.type === "paragraph_open") {
            const inline = tokens[j + 1];
            let text = renderInline(inline.children || []);
            text = stripHtmlComments(text).trim();
            if (text === "") {
              j += 3;
              continue;
            }
            if (firstPara) {
              const taskMatch = text.match(TASK_RE);
              let body = text;
              if (taskMatch) {
                const check =
                  taskMatch[1].toLowerCase() === "x" ? "[x]" : "[ ]";
                body = `${check} ${text.slice(taskMatch[0].length)}`;
              }
              itemBuf.push(`${marker} ${body}`);
              firstPara = false;
            } else {
              itemBuf.push(" ".repeat(marker.length + 1) + text);
            }
            j += 3;
          } else if (
            c.type === "bullet_list_open" ||
            c.type === "ordered_list_open"
          ) {
            const subClose = findMatching(tokens, j);
            renderBlock(tokens, j, subClose + 1, state, itemBuf);
            j = subClose + 1;
          } else if (c.type === "fence") {
            const lang = (c.info || "").trim();
            const code = c.content.replace(/\n$/, "");
            const openTag = lang ? `{code:${lang}}` : "{code}";
            itemBuf.push(`${openTag}\n${code}\n{/code}`);
            j += 1;
          } else if (c.type === "code_block") {
            const code = c.content.replace(/\n$/, "");
            itemBuf.push(`{code}\n${code}\n{/code}`);
            j += 1;
          } else {
            j++;
          }
        }
        out.push(itemBuf.join("\n"));
        i = itemClose + 1;
        break;
      }

      case "fence": {
        const lang = (t.info || "").trim();
        const code = t.content.replace(/\n$/, "");
        const openTag = lang ? `{code:${lang}}` : "{code}";
        const block = `${openTag}\n${code}\n{/code}`;
        const prefix = pfx();
        out.push(prefix ? prefix + block.split("\n").join("\n" + prefix) : block);
        i += 1;
        break;
      }

      case "code_block": {
        const code = t.content.replace(/\n$/, "");
        const block = `{code}\n${code}\n{/code}`;
        const prefix = pfx();
        out.push(prefix ? prefix + block.split("\n").join("\n" + prefix) : block);
        i += 1;
        break;
      }

      case "blockquote_open": {
        state.inBlockquote++;
        const close = findMatching(tokens, i);
        renderBlock(tokens, i + 1, close, state, out);
        state.inBlockquote--;
        i = close + 1;
        break;
      }

      case "hr": {
        const prefix = pfx();
        out.push(prefix + "---");
        i += 1;
        break;
      }

      case "table_open": {
        const close = findMatching(tokens, i);
        const rows: { cells: string[]; isHeader: boolean }[] = [];
        let m = i + 1;
        let currentHeader = false;
        while (m < close) {
          const tk = tokens[m];
          if (tk.type === "thead_open") {
            currentHeader = true;
            m++;
            continue;
          }
          if (tk.type === "thead_close") {
            currentHeader = false;
            m++;
            continue;
          }
          if (tk.type === "tbody_open" || tk.type === "tbody_close") {
            m++;
            continue;
          }
          if (tk.type === "tr_open") {
            const cells: string[] = [];
            let n = m + 1;
            while (n < close && tokens[n].type !== "tr_close") {
              if (
                tokens[n].type === "th_open" ||
                tokens[n].type === "td_open"
              ) {
                const inline = tokens[n + 1];
                cells.push(renderInline(inline.children || []).trim());
              }
              n++;
            }
            rows.push({ cells, isHeader: currentHeader });
            m = n + 1;
            continue;
          }
          m++;
        }
        if (rows.length > 0) {
          const lines = rows.map((r, idx) => {
            const row = `| ${r.cells.join(" | ")} |`;
            const isLastHeader =
              r.isHeader &&
              (idx === rows.length - 1 || !rows[idx + 1]?.isHeader);
            return isLastHeader ? `${row}h` : row;
          });
          out.push(lines.join("\n"));
        }
        i = close + 1;
        break;
      }

      case "html_block": {
        i += 1;
        break;
      }

      default: {
        i += 1;
        break;
      }
    }
  }
}

export function convert(markdown: string): string {
  if (!markdown.trim()) return "";
  const preprocessed = preprocessEscapes(markdown);
  const tokens = md.parse(preprocessed, {});
  const out: string[] = [];
  const state: ConverterState = {
    listDepth: 0,
    isOrdered: [],
    inBlockquote: 0,
  };
  renderBlock(tokens, 0, tokens.length, state, out);
  return restoreEscapes(out.join("\n\n"));
}

export { md };