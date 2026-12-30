import { embedQuery, loadReranker, withContext } from "./models.ts";
import type { ChunkFilter, SearchHit, Store } from "./store.ts";

export interface SearchOptions extends ChunkFilter {
  topK: number;
  maxTokens: number;
  rerank: boolean;
}

/** An estimate, never a guarantee. "unrated" means that the reranker did not run. */
export type Evidence = "strong" | "weak" | "none" | "unrated";

export interface SearchResponse {
  evidence: Evidence;
  results: SearchHit[];
  coverage: ReturnType<Store["coverage"]>;
  /** Parts of the search that did not run. */
  warnings: string[];
}

/** Candidates taken from each search before merging them. */
const CANDIDATES = 50;
const RRF_K = 60;

/** Zero is the neutral point of the reranker: a probability of 50 %. */
const STRONG_SCORE = 0;
/** A probability below 1 %. */
const NONE_SCORE = -5;

/** Conservative: Spanish text usually has more than three characters per token. */
const estimateTokens = (text: string): number => Math.ceil(text.length / 3);

/** Matches any term. Codes such as "E-4012" are kept together as a phrase. */
function toFtsQuery(query: string): string {
  const terms = query.match(/[\p{L}\p{N}]+(?:[-_.][\p{L}\p{N}]+)*/gu) ?? [];
  return [...new Set(terms)].map((term) => `"${term}"`).join(" OR ");
}

async function findCandidates(store: Store, query: string, options: SearchOptions, warnings: string[]): Promise<SearchHit[]> {
  const ftsQuery = toFtsQuery(query);
  const rankings = [ftsQuery ? store.matchText(ftsQuery, CANDIDATES, options) : []];
  // Without vectors, text search still works and the model is not needed.
  if (store.hasVectors()) {
    try {
      rankings.push(store.matchVector(await embedQuery(query), CANDIDATES, options));
    } catch (error) {
      warnings.push(`Only exact words were searched. ${(error as Error).message}`);
    }
  }
  // Reciprocal Rank Fusion
  const scores = new Map<number, number>();
  for (const ids of rankings) {
    ids.forEach((id, rank) => scores.set(id, (scores.get(id) ?? 0) + 1 / (RRF_K + rank + 1)));
  }
  return store.hits([...scores].sort((a, b) => b[1] - a[1]).slice(0, options.topK).map(([id]) => id));
}

async function rate(query: string, hits: SearchHit[], warnings: string[]): Promise<{ evidence: Evidence; hits: SearchHit[] }> {
  if (!hits.length) return { evidence: "none", hits };
  try {
    const scores = await (await loadReranker())(query, hits.map(withContext));
    const order = hits.map((hit, index) => ({ hit, score: scores[index]! })).sort((a, b) => b.score - a.score);
    const best = order[0]!.score;
    return {
      evidence: best >= STRONG_SCORE ? "strong" : best >= NONE_SCORE ? "weak" : "none",
      hits: order.map(({ hit }) => hit),
    };
  } catch (error) {
    warnings.push(`The evidence was not rated. ${(error as Error).message}`);
    return { evidence: "unrated", hits };
  }
}

export async function search(store: Store, query: string, options: SearchOptions): Promise<SearchResponse> {
  const warnings: string[] = [];
  const candidates = await findCandidates(store, query, options, warnings);
  const { evidence, hits } = options.rerank
    ? await rate(query, candidates, warnings)
    : { evidence: "unrated" as const, hits: candidates };

  const results: SearchHit[] = [];
  let tokens = 0;
  for (const hit of hits) {
    tokens += estimateTokens(hit.text);
    if (tokens > options.maxTokens) break;
    results.push(hit);
  }
  return { evidence, results, coverage: store.coverage(), warnings };
}
