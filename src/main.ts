import { convert } from "./converter";
import { SAMPLE_MARKDOWN } from "./sample";

const input = document.getElementById("input") as HTMLTextAreaElement;
const output = document.getElementById("output") as HTMLTextAreaElement;
const copyBtn = document.getElementById("copy-btn") as HTMLButtonElement;
const clearBtn = document.getElementById("clear-btn") as HTMLButtonElement;
const toast = document.getElementById("toast") as HTMLDivElement;

function render(): void {
  output.value = convert(input.value);
}

function debounce<T extends (...args: any[]) => void>(
  fn: T,
  wait: number,
): (...args: Parameters<T>) => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return (...args: Parameters<T>) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

const debouncedRender = debounce(render, 150);

function showToast(message: string): void {
  toast.textContent = message;
  toast.classList.add("toast-visible");
  setTimeout(() => toast.classList.remove("toast-visible"), 1800);
}

input.addEventListener("input", debouncedRender);

clearBtn.addEventListener("click", () => {
  input.value = "";
  render();
  input.focus();
});

copyBtn.addEventListener("click", async () => {
  if (!output.value) {
    showToast("出力が空です");
    return;
  }
  try {
    await navigator.clipboard.writeText(output.value);
    showToast("コピーしました");
  } catch {
    output.select();
    document.execCommand("copy");
    showToast("コピーしました");
  }
});

input.value = SAMPLE_MARKDOWN;
render();