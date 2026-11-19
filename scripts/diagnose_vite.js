import { createServer } from "../app/node_modules/vite/dist/node/index.js";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const server = await createServer({
  configFile: path.resolve(__dirname, "../app/vite.config.ts"),
  root: path.resolve(__dirname, "../app"),
  server: { port: 8098 }
});

await server.listen();

const requests = [
  { endpoint: "/trending/all/day", params: {} },
  { endpoint: "/movie/popular", params: { language: "en", page: "1" } },
  { endpoint: "/movie/upcoming", params: { language: "en", page: "1" } },
  { endpoint: "/movie/top_rated", params: { language: "en", page: "1" } },
  { endpoint: "/tv/popular", params: { language: "en", page: "1" } },
  { endpoint: "/tv/top_rated", params: { language: "en", page: "1" } },
  { endpoint: "/tv/1396", params: { language: "en", append_to_response: "credits,similar,recommendations,content_ratings,videos,keywords,external_ids,images,watch/providers" } },
  { endpoint: "/tv/1396/season/1", params: { language: "en" } },
  { endpoint: "/movie/550", params: { language: "en", append_to_response: "credits,similar,recommendations,release_dates,videos,keywords,external_ids,images,watch/providers" } }
];

let failed = 0;
for (const req of requests) {
  const q = new URLSearchParams({ endpoint: req.endpoint, ...req.params });
  const url = `http://localhost:8098/api/tmdb-proxy?${q.toString()}`;
  try {
    const res = await fetch(url);
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = null; }
    const isLive = text.includes("Heart of the Beast") || text.includes("The Odyssey") || text.includes("Vince Gilligan") || text.includes("Edward Norton") || (json && (json.total_results > 100 || json.episodes?.length > 1));
    console.log(`[VITE STATUS ${res.status}] ${req.endpoint} -> LiveData: ${isLive ? 'YES (TMDB Real)' : 'FALLBACK/FAIL'}`);
    if (!res.ok || !isLive) {
      console.log('Response preview:', text.slice(0, 100));
      failed++;
    }
  } catch (e) {
    console.error(`[ERROR] ${req.endpoint}:`, e.message);
    failed++;
  }
}

await server.close();
console.log(`\nVite Diagnostic summary: ${requests.length - failed}/${requests.length} endpoints fetched REAL LIVE TMDB data.`);
process.exit(failed > 0 ? 1 : 0);
