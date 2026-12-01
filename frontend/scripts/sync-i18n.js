import { compareLocales, writeLocales } from "./localeCatalog.js";

writeLocales(compareLocales());
console.log("Translation namespaces synchronized.");
