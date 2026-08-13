import fs from "fs";
import path from "path";
import type { RagChunk } from "./types";

/**
 * Deliberately the simplest version that works: no vector DB, no external
 * embedding API. Docs are chunked by paragraph, turned into TF-IDF vectors
 * over a shared vocabulary, and compared to the query via cosine similarity.
 * This runs entirely locally (no network call), which is also why RAG
 * retrieval works identically in mock mode and live mode.
 *
 * To swap in real embeddings later: replace `vectorize()` with a call to an
 * embedding endpoint (e.g. OpenAI text-embedding-3-small or Voyage AI, which
 * Anthropic recommends) and keep the same cosine-similarity ranking below.
 */

interface IndexedChunk {
  docId: string;
  docTitle: string;
  chunk: string;
  vector: Map<string, number>;
  norm: number;
}

let cachedIndex: IndexedChunk[] | null = null;
let cachedIdf: Map<string, number> | null = null;

const STOPWORDS = new Set([
  "the","a","an","and","or","but","is","are","was","were","be","been","being",
  "to","of","in","on","for","with","as","at","by","from","this","that","it",
  "its","if","not","no","do","does","did","we","our","you","your","i","they",
  "their","will","can","should","would","could","which","what","when","if",
  "than","then","so","such","per","also","into","about","have","has","had",
  // standard IR stopword additions: generic connectors that otherwise get an
  // inflated idf weight in a small per-chunk corpus (any chunk that happens
  // to be the only one using a common word like "after" looks artificially
  // "rare", which can outweigh chunks with genuine topical overlap).
  "after","before","during","again","further","once","here","there","all",
  "any","both","each","few","more","most","other","some","own","too","very",
  "just","now","up","down","out","off","over","under",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s%.-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

function chunkMarkdown(raw: string): string[] {
  return raw
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 20);
}

function buildIndex(): { index: IndexedChunk[]; idf: Map<string, number> } {
  const docsDir = path.join(process.cwd(), "data", "brand-docs");
  const files = fs.readdirSync(docsDir).filter((f) => f.endsWith(".md"));

  const rawChunks: { docId: string; docTitle: string; chunk: string; tokens: string[] }[] = [];
  for (const file of files) {
    const raw = fs.readFileSync(path.join(docsDir, file), "utf-8");
    const title = raw.split("\n")[0].replace(/^#+\s*/, "").trim();
    for (const chunk of chunkMarkdown(raw)) {
      if (chunk.startsWith("#")) continue; // skip lone headings
      rawChunks.push({ docId: file, docTitle: title, chunk, tokens: tokenize(chunk) });
    }
  }

  const df = new Map<string, number>();
  for (const c of rawChunks) {
    const seen = new Set(c.tokens);
    for (const t of seen) df.set(t, (df.get(t) ?? 0) + 1);
  }
  const N = rawChunks.length;
  const idf = new Map<string, number>();
  for (const [term, count] of df) idf.set(term, Math.log((N + 1) / (count + 0.5)) + 1);

  const index: IndexedChunk[] = rawChunks.map((c) => {
    const vector = vectorize(c.tokens, idf);
    const norm = Math.sqrt([...vector.values()].reduce((s, v) => s + v * v, 0)) || 1;
    return { docId: c.docId, docTitle: c.docTitle, chunk: c.chunk, vector, norm };
  });

  return { index, idf };
}

function vectorize(tokens: string[], idf: Map<string, number>): Map<string, number> {
  const tf = new Map<string, number>();
  for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
  const vector = new Map<string, number>();
  for (const [term, freq] of tf) {
    const weight = idf.get(term);
    if (weight) vector.set(term, freq * weight);
  }
  return vector;
}

function cosineSim(a: Map<string, number>, aNorm: number, b: Map<string, number>, bNorm: number): number {
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [term, weight] of small) {
    const other = large.get(term);
    if (other) dot += weight * other;
  }
  return dot / (aNorm * bNorm);
}

function getIndex() {
  if (!cachedIndex || !cachedIdf) {
    const built = buildIndex();
    cachedIndex = built.index;
    cachedIdf = built.idf;
  }
  return { index: cachedIndex, idf: cachedIdf };
}

export function retrieveTopChunks(query: string, topK = 2): RagChunk[] {
  const { index, idf } = getIndex();
  const queryTokens = tokenize(query);
  const queryVector = vectorize(queryTokens, idf);
  const queryNorm = Math.sqrt([...queryVector.values()].reduce((s, v) => s + v * v, 0)) || 1;

  const scored = index.map((c) => ({
    docId: c.docId,
    docTitle: c.docTitle,
    chunk: c.chunk,
    score: cosineSim(queryVector, queryNorm, c.vector, c.norm),
  }));

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK).filter((c) => c.score > 0);
}
