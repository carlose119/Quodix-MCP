// Downloads the models before the tests, which run in parallel.
import { download, EMBEDDER, OCR, RERANKER } from "../src/models.ts";
import { modelCache } from "./helpers.ts";

await download(EMBEDDER, modelCache);
await download(RERANKER, modelCache);
await download(OCR, modelCache);
