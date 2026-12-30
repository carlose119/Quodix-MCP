import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline as pipe } from "node:stream/promises";
import { env, pipeline } from "@huggingface/transformers";
import { dataDir, UserError } from "./project.ts";
import type { Store } from "./store.ts";

/** Pinned to one revision. Every file is checked before it is used. */
export const EMBEDDER = {
  name: "multilingual-e5-small",
  url: "https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78",
  files: {
    "config.json": "cb99455288675345e1a4f411438d5d0adbba5fbd3a67ea4fb03c015433b996c1",
    "tokenizer_config.json": "a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b",
    "tokenizer.json": "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39",
    "onnx/model_quantized.onnx": "f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193",
  },
};

export const modelsDir = (): string => join(dataDir(), "models");

export async function download(model: { name: string; url: string; files: Record<string, string> }, folder = modelsDir()): Promise<void> {
  const missing = Object.entries(model.files).filter(([file]) => !existsSync(join(folder, model.name, file)));
  if (missing.length) console.error(`Downloading the ${model.name} model (first use only)...`);
  for (const [file, sha256] of missing) {
    const target = join(folder, model.name, file);
    const partial = `${target}.${process.pid}.part`;
    mkdirSync(dirname(target), { recursive: true });
    try {
      const response = await fetch(`${model.url}/${file}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const hash = createHash("sha256");
      await pipe(
        Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]),
        async function* (chunks: AsyncIterable<Uint8Array>) {
          for await (const chunk of chunks) {
            hash.update(chunk);
            yield chunk;
          }
        },
        createWriteStream(partial),
      );
      if (hash.digest("hex") !== sha256) throw new Error("the file does not match its expected checksum");
      renameSync(partial, target);
    } catch (error) {
      rmSync(partial, { force: true });
      // Windows cannot replace a file in use: another process downloaded it first.
      if (existsSync(target)) continue;
      throw new UserError(`Could not download the ${model.name} model: ${(error as Error).message}`);
    }
  }
}

export type Embed = (texts: string[]) => Promise<number[][]>;

let embedder: Promise<Embed> | undefined;

function loadEmbedder(): Promise<Embed> {
  return (embedder ??= (async () => {
    await download(EMBEDDER);
    env.allowRemoteModels = false;
    env.localModelPath = modelsDir();
    const extract = await pipeline("feature-extraction", EMBEDDER.name, { dtype: "q8" });
    return async (texts) => (await extract(texts, { pooling: "mean", normalize: true })).tolist() as number[][];
  })());
}

/** The model was trained with these prefixes. */
export async function embedQuery(query: string): Promise<number[]> {
  const embed = await loadEmbedder();
  return (await embed([`query: ${query}`]))[0]!;
}

/** Adds the missing vectors in small batches, so an interrupted run continues where it stopped. */
export async function embedPending(store: Store): Promise<void> {
  for (let batch = store.chunksWithoutVector(8); batch.length; batch = store.chunksWithoutVector(8)) {
    const embed = await loadEmbedder();
    const vectors = await embed(batch.map(({ path, section, text }) =>
      `passage: ${path.replace(/[/_.-]/g, " ")} | ${section.join(" | ")}\n${text}`));
    store.addVectors(batch.map(({ id }, index) => ({ id, vector: vectors[index]! })));
  }
}
