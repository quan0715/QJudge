import { writeClipboardText } from "@/shared/utils/clipboard";
import { useState, useCallback, useEffect } from 'react';

export const useCopyText = (timeout = 2000) => {
  const [isCopied, setIsCopied] = useState(false);

  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setIsCopied(false), timeout);
    return () => clearTimeout(timer);
  }, [isCopied, timeout]);

  const copy = useCallback(async (text: string) => {
    if (!text) return;
    try {
      await writeClipboardText(text);
      setIsCopied(true);
    } catch (err) {
      console.error('Failed to copy text:', err);
      setIsCopied(false);
    }
  }, []);

  return { isCopied, copy };
};
