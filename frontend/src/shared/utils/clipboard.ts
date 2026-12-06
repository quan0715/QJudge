// Programmatic copy buttons do not dispatch a DOM copy event.
const clipboardWrites = new EventTarget();

export async function writeClipboardText(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
  clipboardWrites.dispatchEvent(new CustomEvent("write", { detail: text }));
}

export function observeClipboardWrites(remember: (text: string) => void, signal: AbortSignal): void {
  clipboardWrites.addEventListener("write", (event) => remember((event as CustomEvent<string>).detail), { signal });
}
