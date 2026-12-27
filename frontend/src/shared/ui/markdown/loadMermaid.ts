type MermaidApi = (typeof import("mermaid"))["default"];

let mermaidLoader: Promise<MermaidApi> | null = null;

export const loadMermaid = () => {
  if (!mermaidLoader) {
    mermaidLoader = import("mermaid").then((module) => {
      const mermaidApi = module.default;
      mermaidApi.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "neutral",
      });
      return mermaidApi;
    }).catch(error => {
      mermaidLoader = null;
      throw error;
    });
  }

  return mermaidLoader;
};
