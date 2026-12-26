import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import type { ServerResponse } from "node:http";
import type { Plugin } from "vite";

const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const TMDB_PROXY_PATH = "/functions/v1/tmdb-proxy";
const TMDB_PROXY_EXCLUDED_PARAMS = new Set([
  "endpoint",
  "maturity_level",
  "age_verified",
]);

function normalizeSecret(value: string | undefined): string | undefined {
  const normalized = value?.trim().replace(/^['"]|['"]$/g, "");
  if (!normalized) return undefined;
  return normalized.replace(/^Bearer\s+/i, "").trim() || undefined;
}

function writeJsonResponse(
  res: ServerResponse,
  statusCode: number,
  body: unknown,
  cacheControl = "no-store",
) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", cacheControl);
  res.end(JSON.stringify(body));
}

// Paths the TMDB proxy plugin should intercept
const TMDB_PROXY_PATHS = [TMDB_PROXY_PATH, "/api/tmdb-proxy"];

// Fallback built-in catalog for local dev when no TMDB key is provided
const DEV_UPCOMING_MOVIES = [
  {
    id: 83533,
    title: "Avatar: Fire and Ash",
    name: "Avatar: Fire and Ash",
    overview: "The third installment of James Cameron's Avatar franchise, exploring the volatile Ash People of Pandora.",
    poster_path: "/xOMo8BRK7PfcJv9JCnx7s5200SV.jpg",
    backdrop_path: "/hZkgoQYus5vegHoetLkCJzb17zJ.jpg",
    release_date: "2025-12-19",
    vote_average: 8.5,
    vote_count: 1200,
    popularity: 185.4,
    media_type: "movie",
  },
  {
    id: 575264,
    title: "Mission: Impossible - The Final Reckoning",
    name: "Mission: Impossible - The Final Reckoning",
    overview: "Ethan Hunt and his IMF team face their greatest threat yet as they race to stop the Entity.",
    poster_path: "/edv5CZvWj09upOsy2Y6IwDhK8bt.jpg",
    backdrop_path: "/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg",
    release_date: "2025-05-23",
    vote_average: 8.3,
    vote_count: 850,
    popularity: 165.2,
    media_type: "movie",
  },
  {
    id: 1064213,
    title: "Superman",
    name: "Superman",
    overview: "Follow the titular superhero as he reconciles his heritage with his human upbringing.",
    poster_path: "/czembW0Rk1Ke7lCJGahbOhdCuhV.jpg",
    backdrop_path: "/xJHokMbljvjADYdit5fK5VQsXEG.jpg",
    release_date: "2025-07-11",
    vote_average: 8.2,
    vote_count: 670,
    popularity: 155.0,
    media_type: "movie",
  },
  {
    id: 822119,
    title: "Captain America: Brave New World",
    name: "Captain America: Brave New World",
    overview: "Sam Wilson finds himself in the middle of an international incident after meeting with the U.S. President.",
    poster_path: "/qJ2tW6WMUDux911r6m7haRef0WH.jpg",
    backdrop_path: "/nMKdUUepR0i5zn0y1T4CsSB5chy.jpg",
    release_date: "2025-02-14",
    vote_average: 7.9,
    vote_count: 1420,
    popularity: 140.6,
    media_type: "movie",
  },
];

const DEV_NOW_PLAYING_MOVIES = [
  {
    id: 693134,
    title: "Dune: Part Two",
    name: "Dune: Part Two",
    overview: "Follow the mythic journey of Paul Atreides as he unites with Chani and the Fremen.",
    poster_path: "/czembW0Rk1Ke7lCJGahbOhdCuhV.jpg",
    backdrop_path: "/xOMo8BRK7PfcJv9JCnx7s5200SV.jpg",
    release_date: "2024-02-27",
    vote_average: 8.2,
    vote_count: 5100,
    popularity: 145.2,
    media_type: "movie",
  },
  {
    id: 533535,
    title: "Deadpool & Wolverine",
    name: "Deadpool & Wolverine",
    overview: "Wade Wilson teams up with a reluctant Wolverine to save his universe from destruction.",
    poster_path: "/8cdWjvZQUExUUTzyp4t6EDMubfO.jpg",
    backdrop_path: "/mDfJG3LC3Dqb67AZ52x3Z0jDV92.jpg",
    release_date: "2024-07-24",
    vote_average: 7.7,
    vote_count: 5900,
    popularity: 160.0,
    media_type: "movie",
  },
  {
    id: 558449,
    title: "Gladiator II",
    name: "Gladiator II",
    overview: "Years after witnessing Maximus, Lucius enters the Colosseum after his home is conquered.",
    poster_path: "/2cxhvwyEwRlysAmRH4iodkvo0z5.jpg",
    backdrop_path: "/tmU7GeKVybMWFButWEGl2M4GeiP.jpg",
    release_date: "2024-11-13",
    vote_average: 6.8,
    vote_count: 2400,
    popularity: 138.5,
    media_type: "movie",
  },
];

const DEV_TOP_RATED_MOVIES = [
  {
    id: 238,
    title: "The Godfather",
    name: "The Godfather",
    overview: "Spanning the years 1945 to 1955, a chronicle of the fictional Italian-American Corleone crime family.",
    poster_path: "/3bhkrj58Vtu7enYsRolD1fZdja1.jpg",
    backdrop_path: "/tmU7GeKVybMWFButWEGl2M4GeiP.jpg",
    release_date: "1972-03-14",
    vote_average: 8.7,
    vote_count: 19800,
    popularity: 120.0,
    media_type: "movie",
  },
  {
    id: 155,
    title: "The Dark Knight",
    name: "The Dark Knight",
    overview: "Batman raises the stakes in his war on crime with Lt. Jim Gordon and Harvey Dent.",
    poster_path: "/qJ2tW6WMUDux911r6m7haRef0WH.jpg",
    backdrop_path: "/nMKdUUepR0i5zn0y1T4CsSB5chy.jpg",
    release_date: "2008-07-16",
    vote_average: 8.5,
    vote_count: 31000,
    popularity: 110.1,
    media_type: "movie",
  },
  {
    id: 550,
    title: "Fight Club",
    name: "Fight Club",
    overview: "A ticking-time-bomb insomniac and a slippery soap salesman channel primal male aggression into a shocking new form of therapy.",
    poster_path: "/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg",
    backdrop_path: "/hZkgoQYus5vegHoetLkCJzb17zJ.jpg",
    release_date: "1999-10-15",
    vote_average: 8.4,
    vote_count: 27500,
    popularity: 92.5,
    media_type: "movie",
  },
  {
    id: 27205,
    title: "Inception",
    name: "Inception",
    overview: "Cobb, a skilled thief who commits corporate espionage by infiltrating the subconscious of his targets, is offered a chance to regain his old life.",
    poster_path: "/edv5CZvWj09upOsy2Y6IwDhK8bt.jpg",
    backdrop_path: "/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg",
    release_date: "2010-07-15",
    vote_average: 8.4,
    vote_count: 35000,
    popularity: 115.4,
    media_type: "movie",
  },
  {
    id: 157336,
    title: "Interstellar",
    name: "Interstellar",
    overview: "The adventures of a group of explorers who make use of a newly discovered wormhole to surpass the limitations on human space travel.",
    poster_path: "/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
    backdrop_path: "/xJHokMbljvjADYdit5fK5VQsXEG.jpg",
    release_date: "2014-11-05",
    vote_average: 8.4,
    vote_count: 34000,
    popularity: 130.8,
    media_type: "movie",
  },
];

const DEV_POPULAR_MOVIES = [
  ...DEV_NOW_PLAYING_MOVIES,
  ...DEV_TOP_RATED_MOVIES.slice(0, 2),
];

const DEV_BUILTIN_MOVIES = DEV_TOP_RATED_MOVIES;

const DEV_AIRING_TODAY_TV = [
  {
    id: 94997,
    title: "House of the Dragon",
    name: "House of the Dragon",
    overview: "The Targaryen dynasty is at the absolute apex of its power, with more than 15 dragons under their yoke.",
    poster_path: "/1X4h40fcB4WWUmIBK0auT4zRBAV.jpg",
    backdrop_path: "/9faGSFi5jam6pDWGNd0p8J2gXiy.jpg",
    release_date: "2022-08-21",
    first_air_date: "2022-08-21",
    vote_average: 8.4,
    vote_count: 4800,
    popularity: 170.5,
    media_type: "tv",
  },
  {
    id: 100088,
    title: "The Last of Us",
    name: "The Last of Us",
    overview: "Twenty years after modern civilization has been destroyed, Joel is hired to smuggle Ellie out of a quarantine zone.",
    poster_path: "/uKvVjHNqB5VmOrdxqAt2V7JMrRI.jpg",
    backdrop_path: "/uDgy6hyPd82kOHh6I95FLtLnj6p.jpg",
    release_date: "2023-01-15",
    first_air_date: "2023-01-15",
    vote_average: 8.6,
    vote_count: 4900,
    popularity: 112.8,
    media_type: "tv",
  },
];

const DEV_ON_THE_AIR_TV = [
  ...DEV_AIRING_TODAY_TV,
  {
    id: 66732,
    title: "Stranger Things",
    name: "Stranger Things",
    overview: "When a young boy vanishes, a small town uncovers a mystery involving supernatural forces.",
    poster_path: "/49WJfeN0moxb9IPfGn8AIqMGskD.jpg",
    backdrop_path: "/56v2KjBlU4XaOv9rVYEQypROD7P.jpg",
    release_date: "2016-07-15",
    first_air_date: "2016-07-15",
    vote_average: 8.6,
    vote_count: 16800,
    popularity: 135.4,
    media_type: "tv",
  },
];

const DEV_TOP_RATED_TV = [
  {
    id: 1396,
    title: "Breaking Bad",
    name: "Breaking Bad",
    overview: "Walter White, a New Mexico chemistry teacher, enters the dangerous world of drugs and crime.",
    poster_path: "/ztkUQFLlC19CCMYHW9o1zWhJRNq.jpg",
    backdrop_path: "/9faGSFi5jam6pDWGNd0p8J2gXiy.jpg",
    release_date: "2008-01-20",
    first_air_date: "2008-01-20",
    vote_average: 8.9,
    vote_count: 13500,
    popularity: 125.0,
    media_type: "tv",
  },
  {
    id: 94605,
    title: "Arcane",
    name: "Arcane",
    overview: "Amid the stark discord of twin cities Piltover and Zaun, two sisters fight on rival sides.",
    poster_path: "/fqldf2t8ztc9aiwn3k6mlX3tvRT.jpg",
    backdrop_path: "/uDgy6hyPd82kOHh6I95FLtLnj6p.jpg",
    release_date: "2021-11-06",
    first_air_date: "2021-11-06",
    vote_average: 8.7,
    vote_count: 4200,
    popularity: 140.2,
    media_type: "tv",
  },
];

const DEV_POPULAR_TV = [
  ...DEV_AIRING_TODAY_TV,
  ...DEV_TOP_RATED_TV,
];

const DEV_BUILTIN_TV = DEV_TOP_RATED_TV;

function respondWithOfflineFallback(endpoint: string, res: ServerResponse) {
  const isTv = endpoint.startsWith("/tv") || endpoint.includes("tv");

  if (endpoint.startsWith("/genre")) {
    writeJsonResponse(res, 200, {
      genres: [
        { id: 28, name: "Action" },
        { id: 12, name: "Adventure" },
        { id: 18, name: "Drama" },
        { id: 878, name: "Science Fiction" },
        { id: 53, name: "Thriller" },
      ],
    });
    return;
  }

  if (endpoint.startsWith("/configuration")) {
    writeJsonResponse(res, 200, {
      images: {
        base_url: "http://image.tmdb.org/t/p/",
        secure_base_url: "https://image.tmdb.org/t/p/",
        poster_sizes: ["w92", "w154", "w185", "w342", "w500", "w780", "original"],
      },
    });
    return;
  }

  const parts = endpoint.split("/");
  const segment = parts[2] || "";
  const id = parseInt(segment, 10);

  if (isNaN(id)) {
    let list = isTv ? DEV_BUILTIN_TV : DEV_BUILTIN_MOVIES;
    if (!isTv) {
      if (segment === "upcoming") list = DEV_UPCOMING_MOVIES;
      else if (segment === "now_playing") list = DEV_NOW_PLAYING_MOVIES;
      else if (segment === "top_rated") list = DEV_TOP_RATED_MOVIES;
      else if (segment === "popular") list = DEV_POPULAR_MOVIES;
    } else {
      if (segment === "airing_today") list = DEV_AIRING_TODAY_TV;
      else if (segment === "on_the_air") list = DEV_ON_THE_AIR_TV;
      else if (segment === "top_rated") list = DEV_TOP_RATED_TV;
      else if (segment === "popular") list = DEV_POPULAR_TV;
    }
    writeJsonResponse(res, 200, {
      page: 1,
      results: list,
      total_pages: 1,
      total_results: list.length,
    });
    return;
  }

  // Numeric ID
  const allMedia = [
    ...DEV_UPCOMING_MOVIES,
    ...DEV_NOW_PLAYING_MOVIES,
    ...DEV_TOP_RATED_MOVIES,
    ...DEV_AIRING_TODAY_TV,
    ...DEV_ON_THE_AIR_TV,
    ...DEV_TOP_RATED_TV,
  ];
  const item = allMedia.find((m) => m.id === id);
  if (item) {
    writeJsonResponse(res, 200, {
      ...item,
      similar: { results: isTv ? DEV_BUILTIN_TV : DEV_BUILTIN_MOVIES },
      recommendations: { results: isTv ? DEV_BUILTIN_TV : DEV_BUILTIN_MOVIES },
      videos: { results: [{ id: "v1", key: "YoHD9XEInc0", name: "Trailer", site: "YouTube", type: "Trailer", official: true }] },
    });
    return;
  }

  writeJsonResponse(res, 200, {
    id,
    title: isTv ? `TV Show #${id}` : `Movie #${id}`,
    name: isTv ? `TV Show #${id}` : `Movie #${id}`,
    overview: "CineTrekker offline catalog entry.",
    poster_path: null,
    backdrop_path: null,
    vote_average: 8.0,
    media_type: isTv ? "tv" : "movie",
    similar: { results: isTv ? DEV_BUILTIN_TV : DEV_BUILTIN_MOVIES },
    recommendations: { results: isTv ? DEV_BUILTIN_TV : DEV_BUILTIN_MOVIES },
    videos: { results: [] },
  });
}

function makeTmdbMiddleware(
  tmdbApiKey: string | undefined,
) {
  return async (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse, next: () => void) => {
    const url = req.url ?? "";
    if (!TMDB_PROXY_PATHS.some((p) => url.startsWith(p))) {
      next();
      return;
    }

    const parsed = new URL(url, "http://localhost");
    const endpoint = parsed.searchParams.get("endpoint") || "/trending/all/day";

    // If no direct TMDB key, provide offline fallback
    if (!tmdbApiKey) {
      respondWithOfflineFallback(endpoint, res);
      return;
    }

    try {
      if (
        !endpoint ||
        !endpoint.startsWith("/") ||
        endpoint.includes("..") ||
        !/^\/[a-zA-Z0-9/_-]+$/.test(endpoint)
      ) {
        writeJsonResponse(res, 400, { error: "Invalid endpoint" });
        return;
      }

      const tmdbParams = new URLSearchParams();
      for (const [key, value] of parsed.searchParams.entries()) {
        if (!TMDB_PROXY_EXCLUDED_PARAMS.has(key) && value) {
          tmdbParams.set(key, value);
        }
      }

      if (!tmdbParams.has("language")) tmdbParams.set("language", "en");
      if (!tmdbParams.has("page")) tmdbParams.set("page", "1");

      const isV4Token = tmdbApiKey.includes(".");
      if (!isV4Token) {
        tmdbParams.set("api_key", tmdbApiKey);
      }

      const tmdbUrl = `${TMDB_BASE_URL}${endpoint}?${tmdbParams.toString()}`;
      const response = await fetch(tmdbUrl, {
        headers: isV4Token
          ? {
              Authorization: `Bearer ${tmdbApiKey}`,
              "Content-Type": "application/json",
            }
          : { "Content-Type": "application/json" },
      });

      if (!response.ok) {
        // Fall back gracefully to offline catalog rather than 404/500
        respondWithOfflineFallback(endpoint, res);
        return;
      }

      const responseText = await response.text();
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Cache-Control", "public, max-age=300");
      res.end(responseText);
    } catch {
      respondWithOfflineFallback(endpoint, res);
    }
  };
}

const devTmdbProxyPlugin = (
  tmdbApiKey?: string,
): Plugin => ({
  name: "dev-tmdb-proxy",
  configureServer(server) {
    server.middlewares.use(makeTmdbMiddleware(tmdbApiKey));
  },
  configurePreviewServer(server) {
    server.middlewares.use(makeTmdbMiddleware(tmdbApiKey));
  },
});


// Security: Content Security Policy plugin
const cspPlugin = (): Plugin => {
  const isVsCodeSession = process.env.TERM_PROGRAM === "vscode";
  const allowVsCodeSimpleBrowser =
    process.env.ALLOW_VSCODE_SIMPLE_BROWSER === "true" || isVsCodeSession;

  const policy = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://challenges.cloudflare.com",
    "script-src-elem 'self' 'unsafe-inline' https://challenges.cloudflare.com",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data: https://frontend-cdn.perplexity.ai https://r2cdn.perplexity.ai",
    "img-src 'self' blob: data: https: https://image.tmdb.org https://www.themoviedb.org",
    "media-src 'self' blob: https: data:",
    "worker-src 'self' blob:",
    "connect-src 'self' https://api.themoviedb.org",
    "frame-src 'self' https://www.youtube.com https://player.vimeo.com https://challenges.cloudflare.com",
    allowVsCodeSimpleBrowser
      ? "frame-ancestors 'self' vscode-webview: https://*.vscode-cdn.net https://*.vscode-webview.net"
      : "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "require-trusted-types-for 'script'",
    "trusted-types cinetrekker default dompurify",
    // Do not upgrade local Vite assets to HTTPS. WebKit honors this directive
    // for localhost and then cannot load Vite's HTTP module endpoints. The
    // production CSP is supplied separately by Vercel headers.
  ].join("; ");

  return {
    name: "csp-plugin",
    transformIndexHtml(html) {
      return html.replace(
        "<head>",
        `<head>`, // Removed meta http-equiv="Content-Security-Policy"
      );
    },
    configureServer(server) {
      // set CSP header on all responses during dev
      server.middlewares.use((req, res, next) => {
        res.setHeader("Content-Security-Policy", policy);
        res.setHeader("X-Content-Type-Options", "nosniff");
        // VS Code Simple Browser renders pages in an iframe/webview.
        // When enabled, skip X-Frame-Options because DENY/SAMEORIGIN would block it.
        if (!allowVsCodeSimpleBrowser) {
          res.setHeader("X-Frame-Options", "SAMEORIGIN");
        }
        res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
        res.setHeader(
          "Permissions-Policy",
          "geolocation=(), microphone=(), camera=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()",
        );
        res.setHeader(
          "Strict-Transport-Security",
          "max-age=31536000; includeSubDomains; preload",
        );
        next();
      });
    },
  };
};

// Ces fragments restent chargés à la demande afin de protéger le premier rendu.
const deferredModulePreloadPatterns = [
  /vendor-motion/i,
  /vendor-charts/i,
  /EnhancedStats/i,
  /YearInReview/i,
  /Profile/i,
  /Calendar/i,
  /Recommendations/i,
  /Search-/i,
  /Details-/i,
];

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const envDir = path.resolve(__dirname);
  const env = { ...loadEnv(mode, envDir, ""), ...process.env };

  return {
    server: {
      host: "::",
      port: 8080,
      allowedHosts: ["localhost", ".manus.computer"],
      headers: {
        "Cache-Control": "no-store",
      },
      hmr: {
        overlay: false,
      },
    },
    preview: {
      port: 4173,
      allowedHosts: ["localhost", ".manus.computer"],
    },
    plugins: [
      devTmdbProxyPlugin(normalizeSecret(env.TMDB_API_KEY)),
      react(),
      cspPlugin(),
    ].filter(Boolean),
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
        react: path.resolve(__dirname, "node_modules/react"),
        "react-dom": path.resolve(__dirname, "node_modules/react-dom"),
        "react-dom/client": path.resolve(
          __dirname,
          "node_modules/react-dom/client",
        ),
      },
      dedupe: ["react", "react-dom"],
    },
    optimizeDeps: {
      include: ["react", "react-dom"],
    },
    build: {
      chunkSizeWarningLimit: 600,
      modulePreload: {
        resolveDependencies(_url, deps) {
          return deps.filter(
            (dep) =>
              !deferredModulePreloadPatterns.some((pattern) =>
                pattern.test(dep),
              ),
          );
        },
      },
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (
              /node_modules[\\/]react(?:[\\/]|$)/.test(id) ||
              /node_modules[\\/]react-dom(?:[\\/]|$)/.test(id) ||
              /node_modules[\\/]react-router-dom(?:[\\/]|$)/.test(id) ||
              /node_modules[\\/]\.vite[\\/]deps[\\/]react(?:[-.]|$)/.test(id) ||
              /node_modules[\\/]\.vite[\\/]deps[\\/]react-dom(?:[-.]|$)/.test(id) ||
              /node_modules[\\/]\.vite[\\/]deps[\\/]react-router-dom(?:[-.]|$)/.test(id)
            ) {
              return "vendor-react";
            }

            if (id.includes("node_modules/@tanstack/react-query")) {
              return "vendor-query";
            }

            if (
              id.includes("node_modules/@radix-ui/") ||
              id.includes("node_modules/react-hook-form/") ||
              id.includes("node_modules/cmdk/") ||
              id.includes("node_modules/sonner/") ||
              id.includes("node_modules/class-variance-authority/") ||
              id.includes("node_modules/clsx/") ||
              id.includes("node_modules/tailwind-merge/") ||
              id.includes("node_modules/embla-carousel")
            ) {
              return "vendor-ui";
            }

            if (id.includes("node_modules/framer-motion")) {
              return "vendor-motion";
            }

            if (id.includes("node_modules/lucide-react")) {
              return "vendor-icons";
            }

            if (
              id.includes("node_modules/i18next") ||
              id.includes("node_modules/react-i18next")
            ) {
              return "vendor-i18n";
            }



            if (
              id.includes("node_modules/recharts") ||
              id.includes("node_modules/d3-")
            ) {
              return "vendor-charts";
            }

            return undefined;
          },
        },
      },
    },
  };
});
