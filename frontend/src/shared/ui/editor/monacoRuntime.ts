import { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import EditorWorker from "monaco-editor/editor/editor.worker.js?worker";

// The editor, tokenizers and workers ship in Vite's own versioned assets.
// Configure the React adapter before it can inject its default CDN loader.
self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });
