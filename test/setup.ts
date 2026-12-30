// Downloads the models before the tests, which run in parallel.
import { download, EMBEDDER, RERANKER } from "../src/models.ts";
import { modelCache } from "./helpers.ts";

await download(EMBEDDER, modelCache);
await download(RERANKER, modelCache);
