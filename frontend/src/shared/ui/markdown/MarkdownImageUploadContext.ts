import { createContext, useContext } from "react";

export interface MarkdownImageUploadResult {
  url: string;
  markdown: string;
  contentType: string;
  size: number;
}

export type MarkdownImageUploadHandler = (
  file: File
) => Promise<MarkdownImageUploadResult>;

export const MarkdownImageUploadContext = createContext<MarkdownImageUploadHandler | null>(null);

export const useMarkdownImageUpload = (): MarkdownImageUploadHandler | null => {
  return useContext(MarkdownImageUploadContext);
};
