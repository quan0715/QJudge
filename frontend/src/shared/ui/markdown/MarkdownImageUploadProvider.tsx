import React from "react";
import type { ReactNode } from "react";
import { type MarkdownImageUploadHandler, MarkdownImageUploadContext } from "./MarkdownImageUploadContext";

interface MarkdownImageUploadProviderProps {
  children: ReactNode;
  uploadImage: MarkdownImageUploadHandler;
}

export const MarkdownImageUploadProvider: React.FC<
  MarkdownImageUploadProviderProps
> = ({ children, uploadImage }) => {
  return (
    <MarkdownImageUploadContext.Provider value={uploadImage}>
      {children}
    </MarkdownImageUploadContext.Provider>
  );
};
