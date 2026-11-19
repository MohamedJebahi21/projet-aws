import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Import server
await import("../app/server.js");

// Wait 500ms for server to start
await new Promise(r => setTimeout(r, 500));

const endpoints = [
  "/trending/all/day",
  "/movie/popular?language=en&page=1",
  "/movie/upcoming?language=en&page=1",
  "/movie/top_rated?language=en&page=1",
  "/tv/popular?language=en&page=1",
  "/tv/top_rated?language=en&page=1",
  "/tv/airing_today?language=en&page=1",
  "/tv/on_the_air?language=en&page=1",
  "/tv/1396?language=en&append_to_response=credits,similar,recommendations,content_ratings,videos,keywords,external_ids,images,watch/providers",
  "/tv/1396/season/1?language=en",
  "/movie/550?language=en&append_to_response=credits,similar,recommendations,release_dates,videos,keywords,external_ids,images,watch/providers"
];

let failed = 0;
for (const ep of endpoints) {
  const url = `http://127.0.0.1:8080/api/tmdb-proxy?endpoint=${encodeURIComponent(ep)}`;
  try {
    const res = await fetch(url);
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = null; }
    const isLive = text.includes("Heart of the Beast") || text.includes("The Odyssey") || text.includes("Vince Gilligan") || text.includes("Edward Norton") || (json && (json.total_results > 100 || json.episodes?.length > 1));
    console.log(`[STATUS ${res.status}] ${ep.slice(0, 40)} -> LiveData: ${isLive ? 'YES (TMDB Real)' : 'FALLBACK/FAIL'}`);
    if (!res.ok || !isLive) failed++;
  } catch (e) {
    console.error(`[ERROR] ${ep}:`, e.message);
    failed++;
  }
}

console.log(`\nDiagnostic summary: ${endpoints.length - failed}/${endpoints.length} endpoints fetched REAL LIVE TMDB data.`);
process.exit(failed > 0 ? 1 : 0);
