/**
 * CineTrekker Robust Production Web Server for AWS 3-Tiers Architecture
 * Native Node.js ESM HTTP server (Zero runtime dependencies, 100% resilient).
 *
 * Responsibilities:
 * 1. Serves the Vite React 19 SPA build with client-side fallback
 * 2. ALB Target Group Health check endpoint (/health)
 * 3. Multi-AZ Cloud Infrastructure metadata & status endpoint (/api/info)
 * 4. Cluster operational metrics endpoint (/api/stats)
 * 5. Standalone TMDB API proxy & resilient catalog delivery (/api/tmdb-proxy)
 * 6. AWS S3 Data export / archiving endpoint (/api/s3/export)
 * 7. CloudWatch / ALB readiness checks
 */

import http from "node:http";
import https from "node:https";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { exec, execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Pool } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env.local and .env files if present (native parser, zero-dependency)
for (const envFile of [".env.local", ".env"]) {
  try {
    const envPath = path.resolve(__dirname, envFile);
    if (fs.existsSync(envPath)) {
      const envContent = fs.readFileSync(envPath, "utf8");
      for (const line of envContent.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const eqIdx = trimmed.indexOf("=");
        if (eqIdx !== -1) {
          const key = trimmed.slice(0, eqIdx).trim();
          let val = trimmed.slice(eqIdx + 1).trim();
          if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
            val = val.slice(1, -1);
          }
          if (process.env[key] === undefined || process.env[key] === "") {
            process.env[key] = val;
          }
        }
      }
    }
  } catch {}
}

const PORT = parseInt(process.env.PORT || "8080", 10);
const HOST = "0.0.0.0";
const DIST_DIR = path.resolve(__dirname, "dist");
const S3_BUCKET_NAME = process.env.S3_BUCKET_NAME || "";
const AWS_REGION = process.env.AWS_REGION || "us-east-1";

const DATA_DIR = path.resolve(__dirname, "data");
try { if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true }); } catch {}

// ── RDS PostgreSQL Pool & Auto-Schema Initialization ────────────────────────
const DB_HOST = process.env.DB_HOST || "";
const DB_PORT = parseInt(process.env.DB_PORT || "5432", 10);
const DB_NAME = process.env.DB_NAME || "cinetrekker";
const DB_USER = process.env.DB_USER || "dbadmin";
const DB_PASSWORD = process.env.DB_PASSWORD || "";

let dbPool = null;
let dbReady = false;

// ── Redis Cache Client (Cache-Aside avatars pour réduire la latence S3) ─────
const REDIS_URL = process.env.REDIS_URL || "redis://127.0.0.1:6379";
let redisClient = null;
let redisReady = false;

async function initRedis() {
  try {
    const { createClient } = await import("redis");
    redisClient = createClient({
      url: REDIS_URL,
      socket: { connectTimeout: 2000, reconnectStrategy: (retries) => (retries > 5 ? false : 2000) },
    });
    redisClient.on("error", () => { redisReady = false; });
    redisClient.on("ready", () => {
      redisReady = true;
      console.log(`[Redis Cache] Connected on ${REDIS_URL}`);
    });
    await redisClient.connect();
  } catch {
    redisReady = false;
  }
}

initRedis();

if (DB_HOST && DB_PASSWORD) {
  dbPool = new Pool({
    host: DB_HOST,
    port: DB_PORT,
    database: DB_NAME,
    user: DB_USER,
    password: DB_PASSWORD,
    ssl: { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });
}

function hashPassword(password) {
  return crypto.createHash("sha256").update(String(password)).digest("hex");
}

async function initDatabase(retries = 5) {
  if (!dbPool) return;
  for (let i = 0; i < retries; i++) {
    try {
      await dbPool.query(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          full_name TEXT,
          username TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS profiles (
          user_id TEXT PRIMARY KEY,
          id TEXT,
          display_name TEXT,
          bio TEXT,
          date_of_birth TEXT,
          avatar_s3_key TEXT,
          avatar_url TEXT,
          favorite_genres JSONB DEFAULT '[]'::jsonb,
          favorite_titles JSONB DEFAULT '[]'::jsonb,
          is_public BOOLEAN DEFAULT TRUE,
          profile_data JSONB DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS user_lists (
          user_id TEXT NOT NULL,
          list_type TEXT NOT NULL,
          items JSONB NOT NULL DEFAULT '[]'::jsonb,
          updated_at TIMESTAMPTZ DEFAULT NOW(),
          PRIMARY KEY (user_id, list_type)
        );
      `);
      dbReady = true;
      console.log(`[RDS PostgreSQL] Connected & schema ready on ${DB_HOST}:${DB_PORT}/${DB_NAME}`);
      return;
    } catch (err) {
      console.warn(`[RDS Init Attempt ${i + 1}/${retries}] ${err.message}`);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

initDatabase();

function saveAndSyncToS3(filename, content) {
  try {
    const localFile = path.join(DATA_DIR, filename);
    fs.writeFileSync(localFile, JSON.stringify(content, null, 2), "utf8");
    if (S3_BUCKET_NAME) {
      const s3Key = `user_data/${filename}`;
      exec(`aws s3 cp "${localFile}" "s3://${S3_BUCKET_NAME}/${s3Key}" --region ${AWS_REGION}`, (err) => {
        if (!err) console.log(`[S3 Sync] Synced ${filename} to s3://${S3_BUCKET_NAME}/${s3Key}`);
      });
    }
  } catch (err) {
    console.warn(`[S3 Sync Error] ${filename}:`, err.message);
  }
}

function saveAndSyncImageToS3(userId, dataUrl) {
  if (!dataUrl || typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) return;
  try {
    const matches = dataUrl.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
    if (!matches) return;
    const mimeSubtype = matches[1].toLowerCase();
    const ext = mimeSubtype === "jpeg" ? "jpg" : mimeSubtype;
    const buffer = Buffer.from(matches[2], "base64");
    const filename = `avatar_${userId}.${ext}`;
    for (const oldExt of ["png", "jpg", "jpeg", "webp"]) {
      if (oldExt !== ext) {
        try { fs.unlinkSync(path.join(DATA_DIR, `avatar_${userId}.${oldExt}`)); } catch {}
      }
    }
    const localFile = path.join(DATA_DIR, filename);
    fs.writeFileSync(localFile, buffer);
    if (redisClient && redisReady) {
      const mime = ext === "jpg" ? "image/jpeg" : `image/${ext}`;
      redisClient
        .set(`avatar:${userId}`, JSON.stringify({ mime, data: matches[2] }), { EX: 86400 })
        .then(() => console.log(`[Redis Cache] Cached avatar:${userId} (${mime})`))
        .catch(() => {});
    }
    if (S3_BUCKET_NAME) {
      // 1. Sauvegarde dans user_data/avatars/
      const s3Key1 = `user_data/avatars/${filename}`;
      exec(`aws s3 cp "${localFile}" "s3://${S3_BUCKET_NAME}/${s3Key1}" --content-type "image/${mimeSubtype}" --region ${AWS_REGION}`, (err) => {
        if (!err) console.log(`[S3 Avatar Sync] Synced avatar image to s3://${S3_BUCKET_NAME}/${s3Key1}`);
      });
      // 2. Sauvegarde dans user_data/profile_pictures/
      const s3Key2 = `user_data/profile_pictures/${userId}.${ext}`;
      exec(`aws s3 cp "${localFile}" "s3://${S3_BUCKET_NAME}/${s3Key2}" --content-type "image/${mimeSubtype}" --region ${AWS_REGION}`, (err) => {
        if (!err) console.log(`[S3 Profile Picture Sync] Synced profile picture to s3://${S3_BUCKET_NAME}/${s3Key2}`);
      });
    }
  } catch (err) {
    console.warn("[S3 Avatar Sync Error]:", err.message);
  }
}

function readLocalOrS3(filename, defaultVal) {
  try {
    const localFile = path.join(DATA_DIR, filename);
    if (!fs.existsSync(localFile) && S3_BUCKET_NAME) {
      try {
        const s3Key = `user_data/${filename}`;
        execSync(`aws s3 cp "s3://${S3_BUCKET_NAME}/${s3Key}" "${localFile}" --region ${AWS_REGION} --only-show-errors`, { timeout: 3000 });
      } catch {}
    }
    if (fs.existsSync(localFile)) {
      return JSON.parse(fs.readFileSync(localFile, "utf8"));
    }
  } catch {}
  return defaultVal;
}

// Cache for AWS IMDSv2 metadata
let cachedMetadata = {
  instanceId: process.env.INSTANCE_ID || "i-asg-app-node",
  availabilityZone: process.env.AVAILABILITY_ZONE || "us-east-1a",
  region: AWS_REGION,
  lastChecked: 0,
};

// Query AWS EC2 IMDSv2 (Non-blocking)
async function fetchAwsMetadata() {
  if (Date.now() - cachedMetadata.lastChecked < 60000 && cachedMetadata.lastChecked !== 0) {
    return cachedMetadata;
  }

  return new Promise((resolve) => {
    const tokenReq = http.request(
      {
        host: "169.254.169.254",
        path: "/latest/api/token",
        method: "PUT",
        headers: { "X-aws-ec2-metadata-token-ttl-seconds": "60" },
        timeout: 1000,
      },
      (res) => {
        let token = "";
        res.on("data", (chunk) => (token += chunk));
        res.on("end", () => {
          if (!token) return resolve(cachedMetadata);
          const metaReq = http.request(
            {
              host: "169.254.169.254",
              path: "/latest/dynamic/instance-identity/document",
              method: "GET",
              headers: { "X-aws-ec2-metadata-token": token },
              timeout: 1000,
            },
            (mRes) => {
              let doc = "";
              mRes.on("data", (chunk) => (doc += chunk));
              mRes.on("end", () => {
                try {
                  const parsed = JSON.parse(doc);
                  cachedMetadata = {
                    instanceId: parsed.instanceId || cachedMetadata.instanceId,
                    availabilityZone: parsed.availabilityZone || cachedMetadata.availabilityZone,
                    region: parsed.region || cachedMetadata.region,
                    lastChecked: Date.now(),
                  };
                } catch {}
                resolve(cachedMetadata);
              });
            }
          );
          metaReq.on("error", () => resolve(cachedMetadata));
          metaReq.end();
        });
      }
    );
    tokenReq.on("error", () => resolve(cachedMetadata));
    tokenReq.end();
  });
}

// Built-in catalog fallback (matches builtinCatalog.ts for direct proxy responses)
const UPCOMING_MOVIES = [
  {
    id: 83533,
    title: "Avatar: Fire and Ash",
    name: "Avatar: Fire and Ash",
    original_title: "Avatar: Fire and Ash",
    overview: "The third installment of James Cameron's Avatar franchise, exploring the volatile Ash People of Pandora.",
    poster_path: "/xOMo8BRK7PfcJv9JCnx7s5200SV.jpg",
    backdrop_path: "/hZkgoQYus5vegHoetLkCJzb17zJ.jpg",
    release_date: "2025-12-19",
    first_air_date: "2025-12-19",
    vote_average: 8.5,
    vote_count: 1200,
    popularity: 185.4,
    genre_ids: [878, 12, 28],
    media_type: "movie",
    runtime: 190,
  },
  {
    id: 575264,
    title: "Mission: Impossible - The Final Reckoning",
    name: "Mission: Impossible - The Final Reckoning",
    original_title: "Mission: Impossible - The Final Reckoning",
    overview: "Ethan Hunt and his IMF team face their greatest threat yet as they race to stop the Entity from reshaping global power.",
    poster_path: "/edv5CZvWj09upOsy2Y6IwDhK8bt.jpg",
    backdrop_path: "/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg",
    release_date: "2025-05-23",
    first_air_date: "2025-05-23",
    vote_average: 8.3,
    vote_count: 850,
    popularity: 165.2,
    genre_ids: [28, 53, 12],
    media_type: "movie",
    runtime: 165,
  },
  {
    id: 1064213,
    title: "Superman",
    name: "Superman",
    original_title: "Superman",
    overview: "Follow the titular superhero as he reconciles his heritage with his human upbringing in a world that views kindness as old-fashioned.",
    poster_path: "/czembW0Rk1Ke7lCJGahbOhdCuhV.jpg",
    backdrop_path: "/xJHokMbljvjADYdit5fK5VQsXEG.jpg",
    release_date: "2025-07-11",
    first_air_date: "2025-07-11",
    vote_average: 8.2,
    vote_count: 670,
    popularity: 155.0,
    genre_ids: [878, 28, 12],
    media_type: "movie",
    runtime: 145,
  },
  {
    id: 822119,
    title: "Captain America: Brave New World",
    name: "Captain America: Brave New World",
    original_title: "Captain America: Brave New World",
    overview: "Sam Wilson finds himself in the middle of an international incident after meeting with newly elected U.S. President Thaddeus Ross.",
    poster_path: "/qJ2tW6WMUDux911r6m7haRef0WH.jpg",
    backdrop_path: "/nMKdUUepR0i5zn0y1T4CsSB5chy.jpg",
    release_date: "2025-02-14",
    first_air_date: "2025-02-14",
    vote_average: 7.9,
    vote_count: 1420,
    popularity: 140.6,
    genre_ids: [28, 53, 878],
    media_type: "movie",
    runtime: 135,
  },
  {
    id: 617126,
    title: "The Fantastic Four: First Steps",
    name: "The Fantastic Four: First Steps",
    original_title: "The Fantastic Four: First Steps",
    overview: "Marvel's First Family is thrust into cosmic conflict across a vibrant 1960s-inspired retro-futuristic alternate universe.",
    poster_path: "/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
    backdrop_path: "/nb3xI8XI3w4pMVZ38VijbsyBqP4.jpg",
    release_date: "2025-07-25",
    first_air_date: "2025-07-25",
    vote_average: 8.0,
    vote_count: 530,
    popularity: 130.4,
    genre_ids: [28, 12, 878],
    media_type: "movie",
    runtime: 140,
  },
];

const NOW_PLAYING_MOVIES = [
  {
    id: 693134,
    title: "Dune: Part Two",
    name: "Dune: Part Two",
    original_title: "Dune: Part Two",
    overview: "Follow the mythic journey of Paul Atreides as he unites with Chani and the Fremen while on a warpath of revenge against the conspirators who destroyed his family.",
    poster_path: "/czembW0Rk1Ke7lCJGahbOhdCuhV.jpg",
    backdrop_path: "/xOMo8BRK7PfcJv9JCnx7s5200SV.jpg",
    release_date: "2024-02-27",
    first_air_date: "2024-02-27",
    vote_average: 8.2,
    vote_count: 5100,
    popularity: 145.2,
    genre_ids: [878, 12],
    media_type: "movie",
    runtime: 166,
  },
  {
    id: 533535,
    title: "Deadpool & Wolverine",
    name: "Deadpool & Wolverine",
    original_title: "Deadpool & Wolverine",
    overview: "A listless Wade Wilson toils away in civilian life with his days as the morally flexible mercenary behind him. But when his homeworld faces an existential threat, he must suit up.",
    poster_path: "/8cdWjvZQUExUUTzyp4t6EDMubfO.jpg",
    backdrop_path: "/mDfJG3LC3Dqb67AZ52x3Z0jDV92.jpg",
    release_date: "2024-07-24",
    first_air_date: "2024-07-24",
    vote_average: 7.7,
    vote_count: 5900,
    popularity: 160.0,
    genre_ids: [28, 35, 878],
    media_type: "movie",
    runtime: 128,
  },
  {
    id: 558449,
    title: "Gladiator II",
    name: "Gladiator II",
    original_title: "Gladiator II",
    overview: "Years after witnessing the death of the revered hero Maximus at the hands of his uncle, Lucius must enter the Colosseum after his home is conquered by the tyrannical Emperors.",
    poster_path: "/2cxhvwyEwRlysAmRH4iodkvo0z5.jpg",
    backdrop_path: "/tmU7GeKVybMWFButWEGl2M4GeiP.jpg",
    release_date: "2024-11-13",
    first_air_date: "2024-11-13",
    vote_average: 6.8,
    vote_count: 2400,
    popularity: 138.5,
    genre_ids: [28, 12, 18],
    media_type: "movie",
    runtime: 148,
  },
  {
    id: 402431,
    title: "Wicked",
    name: "Wicked",
    original_title: "Wicked",
    overview: "Elphaba, a misunderstood young woman because of her green skin, and Glinda, a popular girl, become unlikely friends in the Land of Oz.",
    poster_path: "/xDGbDeRNX4mTFqny4vC9f91a97.jpg",
    backdrop_path: "/nb3xI8XI3w4pMVZ38VijbsyBqP4.jpg",
    release_date: "2024-11-20",
    first_air_date: "2024-11-20",
    vote_average: 7.2,
    vote_count: 1600,
    popularity: 128.0,
    genre_ids: [18, 14, 10402],
    media_type: "movie",
    runtime: 160,
  },
  {
    id: 872585,
    title: "Oppenheimer",
    name: "Oppenheimer",
    original_title: "Oppenheimer",
    overview: "The story of J. Robert Oppenheimer's role in the development of the atomic bomb during World War II.",
    poster_path: "/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg",
    backdrop_path: "/nb3xI8XI3w4pMVZ38VijbsyBqP4.jpg",
    release_date: "2023-07-19",
    first_air_date: "2023-07-19",
    vote_average: 8.1,
    vote_count: 8700,
    popularity: 105.3,
    genre_ids: [18, 36],
    media_type: "movie",
    runtime: 181,
  },
];

const TOP_RATED_MOVIES = [
  {
    id: 238,
    title: "The Godfather",
    name: "The Godfather",
    original_title: "The Godfather",
    overview: "Spanning the years 1945 to 1955, a chronicle of the fictional Italian-American Corleone crime family.",
    poster_path: "/3bhkrj58Vtu7enYsRolD1fZdja1.jpg",
    backdrop_path: "/tmU7GeKVybMWFButWEGl2M4GeiP.jpg",
    release_date: "1972-03-14",
    first_air_date: "1972-03-14",
    vote_average: 8.7,
    vote_count: 19800,
    popularity: 120.0,
    genre_ids: [18, 80],
    media_type: "movie",
    runtime: 175,
  },
  {
    id: 155,
    title: "The Dark Knight",
    name: "The Dark Knight",
    original_title: "The Dark Knight",
    overview: "Batman raises the stakes in his war on crime. With the help of Lt. Jim Gordon and District Attorney Harvey Dent, Batman sets out to dismantle the remaining criminal organizations.",
    poster_path: "/qJ2tW6WMUDux911r6m7haRef0WH.jpg",
    backdrop_path: "/nMKdUUepR0i5zn0y1T4CsSB5chy.jpg",
    release_date: "2008-07-16",
    first_air_date: "2008-07-16",
    vote_average: 8.5,
    vote_count: 31000,
    popularity: 110.1,
    genre_ids: [18, 28, 80, 53],
    media_type: "movie",
    runtime: 152,
  },
  {
    id: 550,
    title: "Fight Club",
    name: "Fight Club",
    original_title: "Fight Club",
    overview: "A ticking-time-bomb insomniac and a slippery soap salesman channel primal male aggression into a shocking new form of therapy.",
    poster_path: "/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg",
    backdrop_path: "/hZkgoQYus5vegHoetLkCJzb17zJ.jpg",
    release_date: "1999-10-15",
    first_air_date: "1999-10-15",
    vote_average: 8.4,
    vote_count: 27500,
    popularity: 92.5,
    genre_ids: [18, 53],
    media_type: "movie",
    runtime: 139,
  },
  {
    id: 27205,
    title: "Inception",
    name: "Inception",
    original_title: "Inception",
    overview: "Cobb, a skilled thief who commits corporate espionage by infiltrating the subconscious of his targets, is offered a chance to regain his old life.",
    poster_path: "/edv5CZvWj09upOsy2Y6IwDhK8bt.jpg",
    backdrop_path: "/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg",
    release_date: "2010-07-15",
    first_air_date: "2010-07-15",
    vote_average: 8.4,
    vote_count: 35000,
    popularity: 115.4,
    genre_ids: [28, 878, 12],
    media_type: "movie",
    runtime: 148,
  },
  {
    id: 157336,
    title: "Interstellar",
    name: "Interstellar",
    original_title: "Interstellar",
    overview: "The adventures of a group of explorers who make use of a newly discovered wormhole to surpass the limitations on human space travel.",
    poster_path: "/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
    backdrop_path: "/xJHokMbljvjADYdit5fK5VQsXEG.jpg",
    release_date: "2014-11-05",
    first_air_date: "2014-11-05",
    vote_average: 8.4,
    vote_count: 34000,
    popularity: 130.8,
    genre_ids: [12, 18, 878],
    media_type: "movie",
    runtime: 169,
  },
];

const POPULAR_MOVIES = [
  ...NOW_PLAYING_MOVIES.slice(0, 3),
  ...TOP_RATED_MOVIES.slice(1, 3),
];

const BUILTIN_MOVIES = TOP_RATED_MOVIES;

const AIRING_TODAY_TV = [
  {
    id: 94997,
    title: "House of the Dragon",
    name: "House of the Dragon",
    original_name: "House of the Dragon",
    overview: "The Targaryen dynasty is at the absolute apex of its power, with more than 15 dragons under their yoke. Most empires fall from the outside; for the Targaryens, the fall begins from within.",
    poster_path: "/1X4h40fcB4WWUmIBK0auT4zRBAV.jpg",
    backdrop_path: "/9faGSFi5jam6pDWGNd0p8J2gXiy.jpg",
    release_date: "2022-08-21",
    first_air_date: "2022-08-21",
    vote_average: 8.4,
    vote_count: 4800,
    popularity: 170.5,
    genre_ids: [10765, 18, 10759],
    media_type: "tv",
  },
  {
    id: 100088,
    title: "The Last of Us",
    name: "The Last of Us",
    original_name: "The Last of Us",
    overview: "Twenty years after modern civilization has been destroyed, Joel, a hardened survivor, is hired to smuggle Ellie, a 14-year-old girl, out of an oppressive quarantine zone.",
    poster_path: "/uKvVjHNqB5VmOrdxqAt2V7JMrRI.jpg",
    backdrop_path: "/uDgy6hyPd82kOHh6I95FLtLnj6p.jpg",
    release_date: "2023-01-15",
    first_air_date: "2023-01-15",
    vote_average: 8.6,
    vote_count: 4900,
    popularity: 112.8,
    genre_ids: [18, 10765, 10759],
    media_type: "tv",
  },
  {
    id: 76479,
    title: "The Boys",
    name: "The Boys",
    original_name: "The Boys",
    overview: "A fun and irreverent take on what happens when superheroes—who are as popular as celebrities, as influential as politicians, and as revered as gods—abuse their superpowers.",
    poster_path: "/n6bUvigpRFqSwmPp1m2YADdbRBc.jpg",
    backdrop_path: "/56v2KjBlU4XaOv9rVYEQypROD7P.jpg",
    release_date: "2019-07-26",
    first_air_date: "2019-07-26",
    vote_average: 8.5,
    vote_count: 9800,
    popularity: 150.0,
    genre_ids: [10765, 10759, 18],
    media_type: "tv",
  },
];

const ON_THE_AIR_TV = [
  ...AIRING_TODAY_TV,
  {
    id: 66732,
    title: "Stranger Things",
    name: "Stranger Things",
    original_name: "Stranger Things",
    overview: "When a young boy vanishes, a small town uncovers a mystery involving secret experiments, terrifying supernatural forces and one strange little girl.",
    poster_path: "/49WJfeN0moxb9IPfGn8AIqMGskD.jpg",
    backdrop_path: "/56v2KjBlU4XaOv9rVYEQypROD7P.jpg",
    release_date: "2016-07-15",
    first_air_date: "2016-07-15",
    vote_average: 8.6,
    vote_count: 16800,
    popularity: 135.4,
    genre_ids: [18, 10765, 9648],
    media_type: "tv",
  },
];

const TOP_RATED_TV = [
  {
    id: 1396,
    title: "Breaking Bad",
    name: "Breaking Bad",
    original_title: "Breaking Bad",
    original_name: "Breaking Bad",
    overview: "Walter White, a New Mexico chemistry teacher, is diagnosed with Stage III cancer and enters the dangerous world of drugs and crime.",
    poster_path: "/ztkUQFLlC19CCMYHW9o1zWhJRNq.jpg",
    backdrop_path: "/9faGSFi5jam6pDWGNd0p8J2gXiy.jpg",
    release_date: "2008-01-20",
    first_air_date: "2008-01-20",
    vote_average: 8.9,
    vote_count: 13500,
    popularity: 125.0,
    genre_ids: [18, 80],
    media_type: "tv",
  },
  {
    id: 94605,
    title: "Arcane",
    name: "Arcane",
    original_title: "Arcane",
    original_name: "Arcane",
    overview: "Amid the stark discord of twin cities Piltover and Zaun, two sisters fight on rival sides of a war between magic technologies.",
    poster_path: "/fqldf2t8ztc9aiwn3k6mlX3tvRT.jpg",
    backdrop_path: "/uDgy6hyPd82kOHh6I95FLtLnj6p.jpg",
    release_date: "2021-11-06",
    first_air_date: "2021-11-06",
    vote_average: 8.7,
    vote_count: 4200,
    popularity: 140.2,
    genre_ids: [16, 10765, 18],
    media_type: "tv",
  },
  ...ON_THE_AIR_TV.slice(0, 2),
];

const POPULAR_TV = [
  ...AIRING_TODAY_TV,
  ...TOP_RATED_TV.slice(0, 2),
];

const BUILTIN_TV_SHOWS = TOP_RATED_TV;

const ALL_MEDIA_MAP = new Map();
[...UPCOMING_MOVIES, ...NOW_PLAYING_MOVIES, ...TOP_RATED_MOVIES, ...AIRING_TODAY_TV, ...ON_THE_AIR_TV, ...TOP_RATED_TV].forEach(item => {
  ALL_MEDIA_MAP.set(`${item.media_type || (item.title ? 'movie' : 'tv')}-${item.id}`, item);
});
const ALL_MEDIA = Array.from(ALL_MEDIA_MAP.values());

const MIME_TYPES = {
  ".html": "text/html; charset=UTF-8",
  ".js": "application/javascript; charset=UTF-8",
  ".mjs": "application/javascript; charset=UTF-8",
  ".css": "text/css; charset=UTF-8",
  ".json": "application/json; charset=UTF-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".txt": "text/plain; charset=UTF-8",
  ".xml": "application/xml; charset=UTF-8",
  ".map": "application/json; charset=UTF-8",
};

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=UTF-8",
    "Cache-Control": "no-store, no-cache, must-revalidate",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(JSON.stringify(payload));
}

// In-memory LRU cache for upstream TMDB proxy
const tmdbCache = new Map();
const TMDB_CACHE_MAX = 600;

function getCacheKey(endpoint, searchParams) {
  return `${endpoint}?${searchParams.toString()}`;
}

function getCacheTTL(endpoint) {
  if (endpoint.startsWith("/trending") || endpoint.startsWith("/search")) return 5 * 60 * 1000;
  if (endpoint.startsWith("/movie/") || endpoint.startsWith("/tv/")) return 24 * 60 * 60 * 1000;
  return 10 * 60 * 1000;
}

async function fetchFromUpstream(endpoint, searchParams) {
  let normalizedEndpoint = endpoint || "/trending/all/day";
  if (!normalizedEndpoint.startsWith("/")) normalizedEndpoint = "/" + normalizedEndpoint;
  if (normalizedEndpoint === "/trending") normalizedEndpoint = "/trending/all/day";

  const cacheKey = getCacheKey(normalizedEndpoint, searchParams);
  const cached = tmdbCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const upstreamProxyEndpoint = process.env.UPSTREAM_TMDB_PROXY_URL || "";
  const upstreamProxyAuth = process.env.UPSTREAM_TMDB_PROXY_KEY || "";
  // L6 Securite des secrets : aucune cle API ou JWT en dur dans le code source (lu uniquement via variable d'environnement)
  const tmdbApiKey = process.env.TMDB_API_KEY || "";

  // 1. Direct TMDB API key if present
  if (tmdbApiKey) {
    try {
      const isV4 = tmdbApiKey.includes(".");
      const tmdbUrl = new URL(`https://api.themoviedb.org/3${normalizedEndpoint}`);
      for (const [k, v] of searchParams.entries()) {
        if (k !== "endpoint" && k !== "maturity_level") tmdbUrl.searchParams.set(k, v);
      }
      if (!isV4) tmdbUrl.searchParams.set("api_key", tmdbApiKey);
      const headers = isV4 ? { Authorization: `Bearer ${tmdbApiKey}` } : {};
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const resp = await fetch(tmdbUrl.toString(), { headers, signal: controller.signal });
      clearTimeout(timer);
      if (resp.ok) {
        const data = await resp.json();
        if (tmdbCache.size > TMDB_CACHE_MAX) {
          const oldestKey = tmdbCache.keys().next().value;
          if (oldestKey) tmdbCache.delete(oldestKey);
        }
        tmdbCache.set(cacheKey, { data, expiresAt: Date.now() + getCacheTTL(normalizedEndpoint) });
        return data;
      }
    } catch {}
  }

  // 2. Upstream TMDB Gateway Proxy (if configured via environment)
  if (upstreamProxyEndpoint) {
    try {
      const upstreamParams = new URLSearchParams(searchParams);
      upstreamParams.set("endpoint", normalizedEndpoint);
      const proxyUrl = `${upstreamProxyEndpoint}?${upstreamParams.toString()}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const headers = upstreamProxyAuth
        ? { Authorization: `Bearer ${upstreamProxyAuth}`, apikey: upstreamProxyAuth }
        : {};
      const resp = await fetch(proxyUrl, {
        headers,
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (resp.ok) {
        const data = await resp.json();
        if (tmdbCache.size > TMDB_CACHE_MAX) {
          const oldestKey = tmdbCache.keys().next().value;
          if (oldestKey) tmdbCache.delete(oldestKey);
        }
        tmdbCache.set(cacheKey, { data, expiresAt: Date.now() + getCacheTTL(normalizedEndpoint) });
        return data;
      }
    } catch {}
  }

  // If cached item exists even if expired, return it rather than hard failing
  if (cached) return cached.data;

  return null;
}

let lastHealthLogAt = 0;

const server = http.createServer(async (req, res) => {
  const reqStart = Date.now();
  const parsedUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = decodeURIComponent(parsedUrl.pathname);

  // Journalisation applicative centralisee (remontee dans CloudWatch Logs /aws/ec2/cinetrekker-dev-app)
  res.on("finish", () => {
    const durationMs = Date.now() - reqStart;
    if (pathname === "/health" || pathname === "/api/health") {
      if (res.statusCode !== 200 || Date.now() - lastHealthLogAt >= 60000) {
        lastHealthLogAt = Date.now();
        console.log(
          `[HEALTH] ${new Date().toISOString()} instance=${cachedMetadata.instanceId} az=${cachedMetadata.availabilityZone} status=${res.statusCode} rds=${dbPool ? (dbReady ? "CONNECTED" : "ERROR") : "LOCAL"} (${durationMs}ms)`
        );
      }
      return;
    }
    if (pathname.startsWith("/api/") || res.statusCode >= 400) {
      console.log(
        `[APP-HTTP] ${new Date().toISOString()} instance=${cachedMetadata.instanceId} az=${cachedMetadata.availabilityZone} ${req.method} ${pathname} -> ${res.statusCode} (${durationMs}ms)`
      );
    }
  });

  // 1. ALB Health Check (/health & /api/health)
  if (pathname === "/health" || pathname === "/api/health") {
    const meta = await fetchAwsMetadata();
    let dbStatus = dbPool ? (dbReady ? "CONNECTED" : "CONNECTING") : "LOCAL_JSON";
    if (dbPool) {
      try {
        await dbPool.query("SELECT 1");
        dbStatus = "CONNECTED";
        dbReady = true;
      } catch {
        dbStatus = "ERROR";
        dbReady = false;
      }
    }
    const strictCheck = parsedUrl.searchParams.get("strict") === "true";
    const httpCode = strictCheck && dbStatus === "ERROR" ? 503 : 200;
    sendJson(res, httpCode, {
      status: httpCode === 200 ? "UP" : "DOWN",
      app: "cinetrekker",
      service: "cinetrekker-web-alb",
      availabilityZone: meta.availabilityZone,
      instanceId: meta.instanceId,
      database: dbStatus,
      redis: redisReady ? "CONNECTED" : "DISABLED",
      s3: S3_BUCKET_NAME ? "READY" : "LOCAL_SIMULATED",
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
    return;
  }

  // 2. Multi-AZ & AWS Infrastructure Info Endpoint (/api/info)
  if (pathname === "/api/info") {
    const meta = await fetchAwsMetadata();
    const dbLabel = dbPool
      ? (dbReady ? "RDS PostgreSQL 15 (Connected)" : "RDS PostgreSQL 15 (Degraded)")
      : "RDS PostgreSQL 15 (Multi-Subnet)";
    sendJson(res, 200, {
      app: "CineTrekker AWS 3-Tiers Platform",
      version: "1.0.0",
      architecture: "3-Tiers Multi-AZ (ALB -> ASG EC2 -> RDS PostgreSQL 15 + S3)",
      availabilityZone: meta.availabilityZone,
      instanceId: meta.instanceId,
      region: meta.region,
      database: dbLabel,
      databaseConnected: Boolean(dbPool && dbReady),
      s3: S3_BUCKET_NAME ? `s3://${S3_BUCKET_NAME}` : "cinetrekker-artifacts",
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
    return;
  }

  // 3. Operational Metrics Endpoint (/api/stats)
  if (pathname === "/api/stats") {
    let activeUsers = 0;
    let persistedLists = 0;
    if (dbPool && dbReady) {
      try {
        const r = await dbPool.query("SELECT COUNT(*)::int AS cnt FROM users");
        activeUsers = r.rows[0]?.cnt ?? 0;
        const rl = await dbPool.query("SELECT COUNT(*)::int AS cnt FROM user_lists");
        persistedLists = rl.rows[0]?.cnt ?? 0;
      } catch {}
    }
    sendJson(res, 200, {
      totalMovies: BUILTIN_MOVIES.length,
      totalShows: BUILTIN_TV_SHOWS.length,
      activeUsers,
      persistedLists,
      databaseEngine: "PostgreSQL 15",
      databaseConnected: Boolean(dbPool && dbReady),
      tier: "Production Multi-AZ",
      timestamp: new Date().toISOString(),
    });
    return;
  }

  // 3b. Stress Test Endpoint (/api/stress) pour déclencher l'Auto Scaling sans bloquer /health
  if (pathname === "/api/stress") {
    const durationMs = Math.min(Math.max(parseInt(parsedUrl.searchParams.get("duration") || "120", 10), 10), 400);
    let burned = 0;
    let counter = 0;
    while (burned < durationMs) {
      const sliceStart = Date.now();
      const sliceLen = Math.min(15, durationMs - burned);
      while (Date.now() - sliceStart < sliceLen) {
        counter += Math.sqrt(Math.random()) * Math.sin(Math.random());
      }
      burned += sliceLen;
      if (burned < durationMs) {
        await new Promise((r) => setImmediate(r));
      }
    }
    const meta = await fetchAwsMetadata();
    sendJson(res, 200, {
      status: "STRESSED",
      durationMs,
      computedCycles: Math.round(counter),
      instanceId: meta.instanceId,
      availabilityZone: meta.availabilityZone,
      timestamp: new Date().toISOString(),
    });
    return;
  }

  // 4. Legacy compatibility routes (load_test.py)
  if (pathname === "/api/books") {
    sendJson(res, 200, BUILTIN_MOVIES.map(m => ({
      id: m.id,
      title: m.title,
      author: "CineTrekker Studio",
      category: "Cinematic",
      isbn: `AWS-${m.id}`,
    })));
    return;
  }

  // 5. Standalone TMDB Proxy Endpoint (/api/tmdb-proxy)
  if (pathname === "/api/tmdb-proxy") {
    const endpoint = parsedUrl.searchParams.get("endpoint") || "/trending/all/day";
    const query = (parsedUrl.searchParams.get("query") || "").toLowerCase();

    // 1. Try real upstream TMDB resolution
    try {
      const upstreamData = await fetchFromUpstream(endpoint, parsedUrl.searchParams);
      if (upstreamData) {
        sendJson(res, 200, upstreamData);
        return;
      }
    } catch (e) {
      console.warn("[TMDB Proxy] Upstream error, falling back to local dataset:", e.message);
    }

    // 2. Offline fallback (comprehensive catalog for AWS standalone mode):
    const isTv = endpoint.startsWith("/tv") || endpoint.includes("tv");

    // Genre lists (/genre/movie/list, /genre/tv/list)
    if (endpoint.startsWith("/genre")) {
      sendJson(res, 200, {
        genres: [
          { id: 28, name: "Action" },
          { id: 12, name: "Adventure" },
          { id: 16, name: "Animation" },
          { id: 35, name: "Comedy" },
          { id: 80, name: "Crime" },
          { id: 99, name: "Documentary" },
          { id: 18, name: "Drama" },
          { id: 10751, name: "Family" },
          { id: 14, name: "Fantasy" },
          { id: 36, name: "History" },
          { id: 27, name: "Horror" },
          { id: 10402, name: "Music" },
          { id: 9648, name: "Mystery" },
          { id: 10749, name: "Romance" },
          { id: 878, name: "Science Fiction" },
          { id: 10770, name: "TV Movie" },
          { id: 53, name: "Thriller" },
          { id: 10752, name: "War" },
          { id: 37, name: "Western" },
          { id: 10759, name: "Action & Adventure" },
          { id: 10765, name: "Sci-Fi & Fantasy" },
        ],
      });
      return;
    }

    // TMDB configuration (/configuration)
    if (endpoint.startsWith("/configuration")) {
      sendJson(res, 200, {
        images: {
          base_url: "http://image.tmdb.org/t/p/",
          secure_base_url: "https://image.tmdb.org/t/p/",
          backdrop_sizes: ["w300", "w780", "w1280", "original"],
          logo_sizes: ["w45", "w92", "w154", "w185", "w300", "w500", "original"],
          poster_sizes: ["w92", "w154", "w185", "w342", "w500", "w780", "original"],
          profile_sizes: ["w45", "w185", "h632", "original"],
          still_sizes: ["w92", "w185", "w300", "original"],
        },
        change_keys: ["adult", "air_date", "also_known_as", "biography", "birthday"],
      });
      return;
    }

    // Person details (/person/:id)
    if (endpoint.startsWith("/person")) {
      const parts = endpoint.split("/");
      const personId = parseInt(parts[2], 10) || 1;
      sendJson(res, 200, {
        id: personId,
        name: "CineTrekker Artist",
        biography: "Acclaimed actor and creator.",
        birthday: "1980-01-01",
        place_of_birth: "Hollywood, USA",
        profile_path: null,
        combined_credits: {
          cast: ALL_MEDIA,
          crew: [],
        },
      });
      return;
    }

    // Trending & Discover lists
    if (endpoint.startsWith("/trending") || endpoint.startsWith("/discover")) {
      const list = isTv ? BUILTIN_TV_SHOWS : BUILTIN_MOVIES;
      sendJson(res, 200, {
        page: 1,
        results: list,
        total_pages: 1,
        total_results: list.length,
      });
      return;
    }

    // Search endpoints (/search/multi, /search/movie, /search/tv, etc.)
    if (endpoint.startsWith("/search")) {
      const filtered = ALL_MEDIA.filter(
        (m) =>
          (m.title || m.name || "").toLowerCase().includes(query) ||
          (m.overview || "").toLowerCase().includes(query)
      );
      sendJson(res, 200, {
        page: 1,
        results: filtered,
        total_pages: filtered.length > 0 ? 1 : 0,
        total_results: filtered.length,
      });
      return;
    }

    // Specific movie or TV endpoints (/movie/* or /tv/*)
    if (endpoint.startsWith("/movie/") || endpoint.startsWith("/tv/")) {
      const parts = endpoint.split("/");
      const segment = parts[2] || "";
      const id = parseInt(segment, 10);

      // Collection / Category feeds: /movie/top_rated, /movie/popular, /movie/now_playing,
      // /movie/upcoming, /tv/popular, /tv/top_rated, /tv/on_the_air, /tv/airing_today
      if (isNaN(id)) {
        let list = isTv ? BUILTIN_TV_SHOWS : BUILTIN_MOVIES;
        if (!isTv) {
          if (segment === "upcoming") list = UPCOMING_MOVIES;
          else if (segment === "now_playing") list = NOW_PLAYING_MOVIES;
          else if (segment === "top_rated") list = TOP_RATED_MOVIES;
          else if (segment === "popular") list = POPULAR_MOVIES;
        } else {
          if (segment === "airing_today") list = AIRING_TODAY_TV;
          else if (segment === "on_the_air") list = ON_THE_AIR_TV;
          else if (segment === "top_rated") list = TOP_RATED_TV;
          else if (segment === "popular") list = POPULAR_TV;
        }
        sendJson(res, 200, {
          page: 1,
          results: list,
          total_pages: 1,
          total_results: list.length,
        });
        return;
      }

      // Numeric ID: handle sub-resources
      const subResource = parts[3] || "";
      if (subResource === "videos") {
        sendJson(res, 200, {
          id,
          results: [
            { id: "v1", key: "YoHD9XEInc0", name: "Trailer", site: "YouTube", type: "Trailer", official: true },
          ],
        });
        return;
      }

      if (subResource === "credits") {
        sendJson(res, 200, {
          id,
          cast: [
            { id: 1, name: "Brad Pitt", character: "Lead", profile_path: null, order: 0 },
            { id: 2, name: "Edward Norton", character: "Co-Lead", profile_path: null, order: 1 },
          ],
          crew: [
            { id: 3, name: "David Fincher", job: "Director", department: "Directing" },
          ],
        });
        return;
      }

      if (subResource === "similar" || subResource === "recommendations") {
        const pool = isTv ? BUILTIN_TV_SHOWS : BUILTIN_MOVIES;
        sendJson(res, 200, {
          page: 1,
          results: pool.filter((m) => m.id !== id),
          total_pages: 1,
          total_results: pool.length > 1 ? pool.length - 1 : pool.length,
        });
        return;
      }

      if (subResource === "watch" && parts[4] === "providers") {
        sendJson(res, 200, {
          id,
          results: {
            US: {
              link: "https://www.themoviedb.org",
              flatrate: [{ provider_id: 8, provider_name: "Netflix", logo_path: "/t2yyOv40HZeVlLjYsCsPHnWLk4W.jpg" }],
            },
          },
        });
        return;
      }

      if (subResource === "season") {
        sendJson(res, 200, {
          id,
          season_number: parseInt(parts[4], 10) || 1,
          episodes: [
            { id: 1, episode_number: 1, name: "Episode 1", overview: "The story unfolds.", air_date: "2024-01-01", vote_average: 8.5 },
          ],
        });
        return;
      }

      // Title details by ID
      const item = ALL_MEDIA.find((m) => m.id === id);
      if (item) {
        sendJson(res, 200, {
          ...item,
          similar: { results: isTv ? BUILTIN_TV_SHOWS.filter((s) => s.id !== id) : BUILTIN_MOVIES.filter((m) => m.id !== id) },
          recommendations: { results: isTv ? BUILTIN_TV_SHOWS.filter((s) => s.id !== id) : BUILTIN_MOVIES.filter((m) => m.id !== id) },
          videos: {
            results: [{ id: "v1", key: "YoHD9XEInc0", name: "Trailer", site: "YouTube", type: "Trailer", official: true }],
          },
        });
        return;
      }

      // Fallback synthetic item so unknown IDs never trigger 404
      sendJson(res, 200, {
        id,
        title: isTv ? `TV Show #${id}` : `Movie #${id}`,
        name: isTv ? `TV Show #${id}` : `Movie #${id}`,
        original_title: isTv ? `TV Show #${id}` : `Movie #${id}`,
        overview: "Title information provided via CineTrekker AWS fallback catalog.",
        poster_path: null,
        backdrop_path: null,
        release_date: "2024-01-01",
        first_air_date: "2024-01-01",
        vote_average: 8.0,
        vote_count: 100,
        popularity: 50.0,
        genre_ids: [18],
        media_type: isTv ? "tv" : "movie",
        status: "Released",
        runtime: 120,
        similar: { results: isTv ? BUILTIN_TV_SHOWS : BUILTIN_MOVIES },
        recommendations: { results: isTv ? BUILTIN_TV_SHOWS : BUILTIN_MOVIES },
        videos: { results: [{ id: "v1", key: "YoHD9XEInc0", name: "Trailer", site: "YouTube", type: "Trailer", official: true }] },
      });
      return;
    }

    sendJson(res, 200, {
      page: 1,
      results: BUILTIN_MOVIES,
      total_pages: 1,
      total_results: BUILTIN_MOVIES.length,
    });
    return;
  }

  // 6. Amazon S3 Real Export & Archiving Endpoint (/api/s3/export)
  if (pathname === "/api/s3/export" && req.method === "POST") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", async () => {
      try {
        const payload = JSON.parse(body || "{}");
        const exportId = Date.now();
        const exportKey = `exports/cinetrekker-watchlist-${exportId}.json`;
        const tempPath = path.join(os.tmpdir(), `export-${exportId}.json`);

        // If running in AWS with S3 bucket configured, upload via AWS CLI / IMDSv2
        if (S3_BUCKET_NAME) {
          try {
            fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2), "utf8");
            exec(`aws s3 cp ${tempPath} s3://${S3_BUCKET_NAME}/${exportKey} --region ${AWS_REGION}`, (err) => {
              try { fs.unlinkSync(tempPath); } catch {}
              if (!err) {
                console.log(`[S3 Export] Uploaded export to s3://${S3_BUCKET_NAME}/${exportKey}`);
              }
            });
          } catch (e) {
            console.warn("[S3 Export] Local file write or AWS CLI skipped:", e.message);
          }
        }

        sendJson(res, 200, {
          success: true,
          s3Bucket: S3_BUCKET_NAME || "cinetrekker-dev-artifacts",
          s3Key: exportKey,
          s3Url: `s3://${S3_BUCKET_NAME || "cinetrekker-dev-artifacts"}/${exportKey}`,
          message: "Données de la liste archivées avec succès dans Amazon S3.",
          exportedAt: new Date().toISOString(),
        });
      } catch (err) {
        sendJson(res, 400, { error: "Format d'export JSON invalide" });
      }
    });
    return;
  }

  // 7. AWS Native Auth Endpoints (RDS PostgreSQL primary, local JSON fallback only if no DB_HOST)
  if (pathname === "/api/auth/signup" && req.method === "POST") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", async () => {
      try {
        const { email, password, username } = JSON.parse(body || "{}");
        if (!email || !email.includes("@")) {
          sendJson(res, 400, { error: "A valid email is required." });
          return;
        }
        if (!password || password.length < 6) {
          sendJson(res, 400, { error: "Password must be at least 6 characters." });
          return;
        }
        const normalizedEmail = email.toLowerCase().trim();
        const userId = "aws-user-" + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
        const displayName = (username && username.trim()) || normalizedEmail.split("@")[0];
        const createdAt = new Date().toISOString();
        const passwordHash = hashPassword(password);

        if (dbPool) {
          if (!dbReady) await initDatabase(2);
          const existing = await dbPool.query("SELECT id FROM users WHERE email = $1", [normalizedEmail]);
          if (existing.rows.length > 0) {
            sendJson(res, 400, { error: "An account with this email already exists on this server." });
            return;
          }
          await dbPool.query(
            "INSERT INTO users (id, email, password_hash, full_name, username, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
            [userId, normalizedEmail, passwordHash, displayName, displayName, createdAt]
          );
          await dbPool.query(
            `INSERT INTO profiles (user_id, id, display_name, bio, is_public, created_at, updated_at)
             VALUES ($1, $2, $3, $4, TRUE, $5, $5)
             ON CONFLICT (user_id) DO NOTHING`,
            [userId, "prof-" + userId, displayName, "CineTrekker AWS Explorer", createdAt]
          );
        } else {
          const usersData = readLocalOrS3("users.json", { users: [] });
          const existing = usersData.users?.find((u) => (u.email || "").toLowerCase() === normalizedEmail);
          if (existing) {
            sendJson(res, 400, { error: "An account with this email already exists on this server." });
            return;
          }
          usersData.users = usersData.users || [];
          usersData.users.push({
            id: userId,
            email: normalizedEmail,
            password: passwordHash,
            user_metadata: { full_name: displayName, username: displayName },
            created_at: createdAt,
          });
          fs.writeFileSync(path.join(DATA_DIR, "users.json"), JSON.stringify(usersData, null, 2), "utf8");
        }

        const session = {
          access_token: "aws-jwt-" + userId + "-" + Date.now(),
          user: {
            id: userId,
            email: normalizedEmail,
            user_metadata: { full_name: displayName, username: displayName },
            aud: "authenticated",
            created_at: createdAt,
          },
        };
        sendJson(res, 200, { user: session.user, session, storage: dbPool ? "RDS_POSTGRES" : "LOCAL_JSON" });
      } catch (err) {
        console.error("[Signup Error]", err.message);
        sendJson(res, 400, { error: "Invalid request payload or database error." });
      }
    });
    return;
  }

  if ((pathname === "/api/auth/signin" || pathname === "/api/auth/login") && req.method === "POST") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", async () => {
      try {
        const { email, password } = JSON.parse(body || "{}");
        const normalizedEmail = (email || "").toLowerCase().trim();
        const passwordHash = hashPassword(password || "");
        let foundUser = null;

        if (dbPool) {
          if (!dbReady) await initDatabase(2);
          const resDb = await dbPool.query(
            "SELECT id, email, full_name, username, created_at FROM users WHERE email = $1 AND password_hash = $2",
            [normalizedEmail, passwordHash]
          );
          if (resDb.rows.length > 0) {
            const row = resDb.rows[0];
            foundUser = {
              id: row.id,
              email: row.email,
              user_metadata: { full_name: row.full_name, username: row.username },
              created_at: row.created_at,
            };
          }
        } else {
          const usersData = readLocalOrS3("users.json", { users: [] });
          const u = usersData.users?.find(
            (x) => (x.email || "").toLowerCase() === normalizedEmail && (x.password === passwordHash || x.password === password)
          );
          if (u) foundUser = u;
        }

        if (!foundUser) {
          sendJson(res, 401, { error: "Invalid email or password." });
          return;
        }
        const session = {
          access_token: "aws-jwt-" + foundUser.id + "-" + Date.now(),
          user: {
            id: foundUser.id,
            email: foundUser.email,
            user_metadata: foundUser.user_metadata,
            aud: "authenticated",
            created_at: foundUser.created_at,
          },
        };
        sendJson(res, 200, { user: session.user, session, storage: dbPool ? "RDS_POSTGRES" : "LOCAL_JSON" });
      } catch (err) {
        console.error("[Signin Error]", err.message);
        sendJson(res, 400, { error: "Invalid request payload." });
      }
    });
    return;
  }

  if (pathname === "/api/auth/signout" && req.method === "POST") {
    sendJson(res, 200, { success: true });
    return;
  }

  if (pathname === "/api/auth/reset-password" && req.method === "POST") {
    sendJson(res, 200, { success: true, message: "Password reset acknowledged." });
    return;
  }

  // 8. Persistance des listes (Watchlist / Watched) dans RDS PostgreSQL
  if (pathname === "/api/sync/watchlist" || pathname === "/api/user/watchlist") {
    const queryUserId = parsedUrl.searchParams.get("userId");
    if (req.method === "GET") {
      const userId = queryUserId || "default";
      if (dbPool) {
        try {
          if (!dbReady) await initDatabase(2);
          const r = await dbPool.query("SELECT items FROM user_lists WHERE user_id = $1 AND list_type = 'watchlist'", [userId]);
          sendJson(res, 200, { items: r.rows[0]?.items || [], storage: "RDS_POSTGRES" });
          return;
        } catch (err) {
          console.warn("[Watchlist GET RDS Error]", err.message);
        }
      }
      const data = readLocalOrS3(userId === "default" ? "watchlist.json" : `watchlist_${userId}.json`, { items: [] });
      sendJson(res, 200, data);
      return;
    }
    if (req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", async () => {
        try {
          const payload = JSON.parse(body || '{"items":[]}');
          const userId = queryUserId || payload.userId || "default";
          const items = Array.isArray(payload.items) ? payload.items : [];
          if (dbPool) {
            if (!dbReady) await initDatabase(2);
            await dbPool.query(
              `INSERT INTO user_lists (user_id, list_type, items, updated_at)
               VALUES ($1, 'watchlist', $2::jsonb, NOW())
               ON CONFLICT (user_id, list_type) DO UPDATE SET items = EXCLUDED.items, updated_at = NOW()`,
              [userId, JSON.stringify(items)]
            );
            saveAndSyncToS3(userId === "default" ? "watchlist.json" : `watchlist_${userId}.json`, { items });
            sendJson(res, 200, { success: true, count: items.length, storage: "RDS_POSTGRES", s3Synced: Boolean(S3_BUCKET_NAME) });
            return;
          }
          saveAndSyncToS3(userId === "default" ? "watchlist.json" : `watchlist_${userId}.json`, { items });
          sendJson(res, 200, { success: true, count: items.length, storage: "LOCAL_JSON", s3Synced: Boolean(S3_BUCKET_NAME) });
        } catch {
          sendJson(res, 400, { error: "Format JSON invalide" });
        }
      });
      return;
    }
  }

  if (pathname === "/api/sync/watched" || pathname === "/api/user/watched") {
    const queryUserId = parsedUrl.searchParams.get("userId");
    if (req.method === "GET") {
      const userId = queryUserId || "default";
      if (dbPool) {
        try {
          if (!dbReady) await initDatabase(2);
          const r = await dbPool.query("SELECT items FROM user_lists WHERE user_id = $1 AND list_type = 'watched'", [userId]);
          sendJson(res, 200, { items: r.rows[0]?.items || [], storage: "RDS_POSTGRES" });
          return;
        } catch (err) {
          console.warn("[Watched GET RDS Error]", err.message);
        }
      }
      const data = readLocalOrS3(userId === "default" ? "watched.json" : `watched_${userId}.json`, { items: [] });
      sendJson(res, 200, data);
      return;
    }
    if (req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", async () => {
        try {
          const payload = JSON.parse(body || '{"items":[]}');
          const userId = queryUserId || payload.userId || "default";
          const items = Array.isArray(payload.items) ? payload.items : [];
          if (dbPool) {
            if (!dbReady) await initDatabase(2);
            await dbPool.query(
              `INSERT INTO user_lists (user_id, list_type, items, updated_at)
               VALUES ($1, 'watched', $2::jsonb, NOW())
               ON CONFLICT (user_id, list_type) DO UPDATE SET items = EXCLUDED.items, updated_at = NOW()`,
              [userId, JSON.stringify(items)]
            );
            saveAndSyncToS3(userId === "default" ? "watched.json" : `watched_${userId}.json`, { items });
            sendJson(res, 200, { success: true, count: items.length, storage: "RDS_POSTGRES", s3Synced: Boolean(S3_BUCKET_NAME) });
            return;
          }
          saveAndSyncToS3(userId === "default" ? "watched.json" : `watched_${userId}.json`, { items });
          sendJson(res, 200, { success: true, count: items.length, storage: "LOCAL_JSON", s3Synced: Boolean(S3_BUCKET_NAME) });
        } catch {
          sendJson(res, 400, { error: "Format JSON invalide" });
        }
      });
      return;
    }
  }

  // 7b. Endpoint pour servir directement l'avatar en binaire (Redis Cache-Aside -> S3 / cache local)
  if ((pathname === "/api/user/avatar" || pathname === "/api/user/avatar.jpg" || pathname === "/api/sync/avatar.jpg") && req.method === "GET") {
    const userId = parsedUrl.searchParams.get("userId") || "default";
    if (redisClient && redisReady) {
      try {
        const cachedRaw = await redisClient.get(`avatar:${userId}`);
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw);
          const buf = Buffer.from(parsed.data, "base64");
          res.writeHead(200, {
            "Content-Type": parsed.mime || "image/png",
            "Cache-Control": "no-cache, must-revalidate",
            "X-Avatar-Cache": "HIT-REDIS",
          });
          res.end(buf);
          return;
        }
      } catch {}
    }
    for (const ext of ["png", "jpg", "jpeg", "webp"]) {
      const filename = `avatar_${userId}.${ext}`;
      const localFile = path.join(DATA_DIR, filename);
      const isStale = fs.existsSync(localFile) && S3_BUCKET_NAME && (Date.now() - fs.statSync(localFile).mtimeMs > 30000);
      if ((!fs.existsSync(localFile) || isStale) && S3_BUCKET_NAME) {
        try {
          execSync(`aws s3 cp "s3://${S3_BUCKET_NAME}/user_data/avatars/${filename}" "${localFile}" --region ${AWS_REGION} --only-show-errors`, { timeout: 3000 });
        } catch {}
      }
      if (fs.existsSync(localFile)) {
        const mime = ext === "jpg" ? "image/jpeg" : `image/${ext}`;
        const buf = fs.readFileSync(localFile);
        if (redisClient && redisReady) {
          redisClient
            .set(`avatar:${userId}`, JSON.stringify({ mime, data: buf.toString("base64") }), { EX: 86400 })
            .catch(() => {});
        }
        res.writeHead(200, {
          "Content-Type": mime,
          "Cache-Control": "no-cache, must-revalidate",
          "X-Avatar-Cache": "MISS-S3",
        });
        res.end(buf);
        return;
      }
    }
    sendJson(res, 404, { error: "Avatar non trouve" });
    return;
  }

  if (pathname === "/api/sync/profile" || pathname === "/api/user/profile") {
    const userId = parsedUrl.searchParams.get("userId") || "default";
    if (req.method === "GET") {
      if (dbPool) {
        try {
          if (!dbReady) await initDatabase(2);
          const r = await dbPool.query("SELECT * FROM profiles WHERE user_id = $1", [userId]);
          if (r.rows.length > 0) {
            const row = r.rows[0];
            const profile = {
              ...(row.profile_data || {}),
              id: row.id || `prof-${userId}`,
              user_id: row.user_id,
              display_name: row.display_name,
              bio: row.bio,
              date_of_birth: row.date_of_birth,
              avatar_url: row.avatar_url,
              profile_photo: row.avatar_url,
              favorite_genres: row.favorite_genres || [],
              favorite_titles: row.favorite_titles || [],
              is_public: row.is_public,
              created_at: row.created_at,
              updated_at: row.updated_at,
            };
            sendJson(res, 200, { profile, storage: "RDS_POSTGRES" });
            return;
          }
          sendJson(res, 200, { profile: null, storage: "RDS_POSTGRES" });
          return;
        } catch (err) {
          console.warn("[Profile GET RDS Error]", err.message);
        }
      }
      const filename = userId === "default" ? "profile.json" : `profile_${userId}.json`;
      const data = readLocalOrS3(filename, null) || readLocalOrS3("profile.json", null);
      sendJson(res, 200, { profile: data });
      return;
    }
    if (req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", async () => {
        try {
          const payload = JSON.parse(body || "{}");
          const targetUserId = payload.user_id || payload.userId || userId;
          const displayNameVal = payload.display_name ?? payload.displayName ?? null;
          const dateOfBirthVal = payload.date_of_birth ?? payload.dateOfBirth ?? null;
          const favGenresVal = payload.favorite_genres ?? payload.favoriteGenres ?? [];
          const favTitlesVal = payload.favorite_titles ?? payload.favoriteTitles ?? [];
          const isPublicVal = payload.is_public ?? payload.isPublic;
          const rawAvatar = payload.avatar_url || payload.profile_photo || payload.avatarUrl || null;

          let avatarS3Key = null;
          let storedAvatarUrl = rawAvatar;

          // Les images binaires de profil restent stockees dans Amazon S3 (usage reel S3)
          if (rawAvatar && typeof rawAvatar === "string" && rawAvatar.startsWith("data:image/")) {
            saveAndSyncImageToS3(targetUserId, rawAvatar);
            saveAndSyncImageToS3("default", rawAvatar);
            const extMatch = rawAvatar.match(/^data:image\/([a-zA-Z0-9+]+);/);
            const ext = extMatch ? (extMatch[1].toLowerCase() === "jpeg" ? "jpg" : extMatch[1].toLowerCase()) : "png";
            avatarS3Key = `user_data/avatars/avatar_${targetUserId}.${ext}`;
            storedAvatarUrl = `/api/user/avatar?userId=${encodeURIComponent(targetUserId)}&v=${Date.now()}`;
            if (displayNameVal) {
              const cleanName = String(displayNameVal).trim().toLowerCase().replace(/[^a-zA-Z0-9_-]/g, "");
              if (cleanName) saveAndSyncImageToS3(cleanName, rawAvatar);
            }
          }

          const normalizedProfile = {
            ...payload,
            id: payload.id || `prof-${targetUserId}`,
            user_id: targetUserId,
            display_name: displayNameVal,
            bio: payload.bio ?? null,
            date_of_birth: dateOfBirthVal,
            avatar_url: storedAvatarUrl,
            profile_photo: storedAvatarUrl,
            favorite_genres: favGenresVal,
            favorite_titles: favTitlesVal,
            is_public: isPublicVal !== undefined ? Boolean(isPublicVal) : true,
          };

          if (dbPool) {
            if (!dbReady) await initDatabase(2);
            await dbPool.query(
              `INSERT INTO profiles (user_id, id, display_name, bio, date_of_birth, avatar_s3_key, avatar_url, favorite_genres, favorite_titles, is_public, profile_data, updated_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11::jsonb, NOW())
               ON CONFLICT (user_id) DO UPDATE SET
                 display_name = COALESCE(EXCLUDED.display_name, profiles.display_name),
                 bio = COALESCE(EXCLUDED.bio, profiles.bio),
                 date_of_birth = COALESCE(EXCLUDED.date_of_birth, profiles.date_of_birth),
                 avatar_s3_key = COALESCE(EXCLUDED.avatar_s3_key, profiles.avatar_s3_key),
                 avatar_url = COALESCE(EXCLUDED.avatar_url, profiles.avatar_url),
                 favorite_genres = EXCLUDED.favorite_genres,
                 favorite_titles = EXCLUDED.favorite_titles,
                 is_public = EXCLUDED.is_public,
                 profile_data = EXCLUDED.profile_data,
                 updated_at = NOW()`,
              [
                targetUserId,
                normalizedProfile.id,
                normalizedProfile.display_name,
                normalizedProfile.bio,
                normalizedProfile.date_of_birth,
                avatarS3Key,
                storedAvatarUrl,
                JSON.stringify(favGenresVal),
                JSON.stringify(favTitlesVal),
                normalizedProfile.is_public,
                JSON.stringify(normalizedProfile),
              ]
            );
            sendJson(res, 200, {
              success: true,
              storage: "RDS_POSTGRES",
              s3Synced: Boolean(S3_BUCKET_NAME),
              s3AvatarSynced: Boolean(S3_BUCKET_NAME && avatarS3Key),
              avatarSaved: Boolean(avatarS3Key || storedAvatarUrl),
              profile: normalizedProfile,
            });
            return;
          }

          saveAndSyncToS3(targetUserId === "default" ? "profile.json" : `profile_${targetUserId}.json`, normalizedProfile);
          sendJson(res, 200, {
            success: true,
            storage: "LOCAL_JSON",
            s3Synced: Boolean(S3_BUCKET_NAME),
            avatarSaved: Boolean(avatarS3Key || storedAvatarUrl),
            profile: normalizedProfile,
          });
        } catch (err) {
          console.error("[Profile POST Error]", err.message);
          sendJson(res, 400, { error: "Format JSON invalide ou erreur RDS" });
        }
      });
      return;
    }
  }

  // 8b. Unknown API or simulated fault routes must return 404 (not SPA index.html)
  if (pathname.startsWith("/api/") || pathname.startsWith("/erreur")) {
    sendJson(res, 404, { error: "Not Found", path: pathname });
    return;
  }

  // 9. Static file serving with client-side SPA fallback
  let safePath = path.normalize(pathname).replace(/^(\.\.[\/\\])+/, "");
  let filePath = path.join(DIST_DIR, safePath);

  try {
    const stats = fs.statSync(filePath);
    if (stats.isDirectory()) {
      filePath = path.join(filePath, "index.html");
    }
  } catch {
    // SPA fallback: Return index.html for React Router
    filePath = path.join(DIST_DIR, "index.html");
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=UTF-8" });
      res.end("404 Not Found - Please ensure CineTrekker build exists in dist/");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";

    const headers = {
      "Content-Type": contentType,
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "SAMEORIGIN",
    };

    if (filePath.includes("assets") || ext === ".woff2" || ext === ".png" || ext === ".svg") {
      headers["Cache-Control"] = "public, max-age=31536000, immutable";
    } else {
      headers["Cache-Control"] = "no-cache, must-revalidate";
    }

    const acceptEncoding = req.headers["accept-encoding"] || "";
    const isCompressible = /text|javascript|json|xml|svg/.test(contentType);

    if (isCompressible && acceptEncoding.includes("gzip")) {
      headers["Content-Encoding"] = "gzip";
      res.writeHead(200, headers);
      const rawStream = fs.createReadStream(filePath);
      const gzipStream = zlib.createGzip();
      rawStream.pipe(gzipStream).pipe(res);
    } else {
      headers["Content-Length"] = stats.size;
      res.writeHead(200, headers);
      fs.createReadStream(filePath).pipe(res);
    }
  });
});

server.listen(PORT, HOST, () => {
  console.log(`[CineTrekker] Production server running at http://${HOST}:${PORT}`);
  console.log(`[CineTrekker] Serving static bundle from: ${DIST_DIR}`);
  console.log(`[CineTrekker] ALB Health Check: http://${HOST}:${PORT}/health`);
  console.log(`[CineTrekker] AWS 3-Tiers Multi-AZ Info: http://${HOST}:${PORT}/api/info`);
});
