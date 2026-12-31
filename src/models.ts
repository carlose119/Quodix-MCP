import { createHash } from "node:crypto";
import {
  createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline as pipe } from "node:stream/promises";
import { AutoModelForSequenceClassification, AutoTokenizer, env, pipeline } from "@huggingface/transformers";
import { contactLabels } from "./chunk.ts";
import { dataDir, UserError } from "./project.ts";
import type { Store } from "./store.ts";

interface Model {
  name: string;
  url: string;
  /** SHA-256 of each file, checked when it is downloaded. */
  files: Record<string, string>;
}

export const EMBEDDER: Model = {
  name: "multilingual-e5-small",
  url: "https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78",
  files: {
    "config.json": "cb99455288675345e1a4f411438d5d0adbba5fbd3a67ea4fb03c015433b996c1",
    "tokenizer_config.json": "a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b",
    "tokenizer.json": "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39",
    "onnx/model_quantized.onnx": "f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193",
  },
};

export const RERANKER: Model = {
  name: "bge-reranker-v2-m3",
  url: "https://huggingface.co/onnx-community/bge-reranker-v2-m3-ONNX/resolve/6f5ff65298512715a1e669753bc754d2bc8f367b",
  files: {
    "config.json": "122e922dcfed6503c8721e6fe1daf090340c3d95ca7f3aa3a72730b321a51cfd",
    "tokenizer_config.json": "b87c8703482b0300d3da30e201519aa641f6a450f5eb5bf1e624afbf70c74d80",
    "tokenizer.json": "8bf8afbfd11306bd872018c53bfdf2e160a56f8edbcf49933324404791c148d3",
    "onnx/model_quantized.onnx": "912fc1215c2dbff6499700534bd8d31253af01573861abbfc43afd1fab6cce5d",
  },
};

/** Languages for Tesseract, which reads the pages that are images. */
export const OCR: Model = {
  name: "tesseract-spa-eng",
  url: "https://github.com/tesseract-ocr/tessdata_fast/raw/88169441a5a6de8aa40939d709b3db1ab4270774",
  files: {
    "spa.traineddata": "6f2e04d02774a18f01bed44b1111f2cd7f3ba7ac9dc4373cd3f898a40ea6b464",
    "eng.traineddata": "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2",
  },
};

export const modelsDir = (): string => join(dataDir(), "models");

const ABANDONED_MS = 10 * 60 * 1000;

const missingFiles = (model: Model, folder: string) =>
  Object.entries(model.files).filter(([file]) => !existsSync(join(folder, model.name, file)));

/** Deletes what was left by a process that was closed during a download. A recent file may still be in use. */
function removeAbandoned(target: string): void {
  const folder = dirname(target);
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    if (!name.startsWith(`${basename(target)}.`) || !name.endsWith(".part")) continue;
    try {
      if (Date.now() - statSync(path).mtimeMs > ABANDONED_MS) rmSync(path);
    } catch {
      // Another process may be using or deleting it. It does not affect this download.
    }
  }
}

export async function download(model: Model, folder = modelsDir()): Promise<void> {
  const missing = missingFiles(model, folder);
  if (missing.length) console.error(`Downloading the ${model.name} model (first use only)...`);
  for (const [file, sha256] of missing) {
    const target = join(folder, model.name, file);
    const partial = `${target}.${process.pid}.part`;
    mkdirSync(dirname(target), { recursive: true });
    removeAbandoned(target);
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

/** Deletes files damaged after the download, so the next run downloads them again. */
export async function removeDamagedFiles(model: Model, folder = modelsDir()): Promise<string[]> {
  const damaged: string[] = [];
  for (const [file, sha256] of Object.entries(model.files)) {
    const path = join(folder, model.name, file);
    const hash = createHash("sha256");
    await pipe(createReadStream(path), hash);
    if (hash.digest("hex") === sha256) continue;
    rmSync(path);
    damaged.push(file);
  }
  return damaged;
}

/**
 * Loads a model once per process. A failed load can be tried again. It never downloads the model,
 * because an agent would give up waiting: that is done by the sync.
 */
function lazy<T>(model: Model, load: () => Promise<T>): () => Promise<T> {
  let loading: Promise<T> | undefined;
  return () => (loading ??= (async () => {
    if (missingFiles(model, modelsDir()).length) {
      throw new UserError(`The ${model.name} model has not been downloaded yet. Run "quodix sync" to download it.`);
    }
    env.allowRemoteModels = false;
    env.localModelPath = modelsDir();
    try {
      return await load();
    } catch (error) {
      if ((await removeDamagedFiles(model)).length) {
        throw new UserError(`The ${model.name} model was damaged and has been removed. Run "quodix sync" to download it again.`);
      }
      throw error;
    }
  })().catch((error) => {
    loading = undefined;
    throw error;
  }));
}

export const loadEmbedder = lazy(EMBEDDER, async () => {
  const extract = await pipeline("feature-extraction", EMBEDDER.name, { dtype: "q8" });
  return async (texts: string[]) => (await extract(texts, { pooling: "mean", normalize: true })).tolist() as number[][];
});

/** Scores how well each passage answers the query. Higher is better; the scale has no fixed limits. */
export const loadReranker = lazy(RERANKER, async () => {
  const tokenizer = await AutoTokenizer.from_pretrained(RERANKER.name);
  const model = await AutoModelForSequenceClassification.from_pretrained(RERANKER.name, { dtype: "q8" });
  return async (query: string, passages: string[]): Promise<number[]> => {
    const inputs = await tokenizer(passages.map(() => query), {
      text_pair: passages, padding: true, truncation: true, max_length: 512,
    });
    const { logits } = await model(inputs);
    return (logits.tolist() as number[][]).map(([score]) => score!);
  };
});

/** The file and its headings often say what a passage is about, such as the client or the version. */
export const withContext = ({ path, section, text }: { path: string; section: string[]; text: string }): string =>
  `${path.replace(/[/_.-]/g, " ")} | ${[...section, ...contactLabels(`${section.join("\n")}\n${text}`)].join(" | ")}\n${text}`;

/** The model was trained with these prefixes. */
export async function embedQuery(query: string): Promise<number[]> {
  const embed = await loadEmbedder();
  return (await embed([`query: ${query}`]))[0]!;
}

/** Adds the missing vectors in small batches, so an interrupted run continues where it stopped. */
export async function embedPending(store: Store): Promise<void> {
  await download(EMBEDDER);
  for (let batch = store.chunksWithoutVector(8); batch.length; batch = store.chunksWithoutVector(8)) {
    const embed = await loadEmbedder();
    const vectors = await embed(batch.map((chunk) => `passage: ${withContext(chunk)}`));
    store.addVectors(batch.map(({ id }, index) => ({ id, vector: vectors[index]! })));
  }
}
