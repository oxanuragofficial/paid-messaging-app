
import "dotenv/config";
import pg from "pg";

const { Pool } = pg;

const requiredDbEnv = [
  "DB_USER",
  "DB_PASSWORD",
  "DB_HOST",
  "DB_NAME",
  "DB_PORT",
];

const missingDbEnv = requiredDbEnv.filter(
  (key) => !process.env[key]?.trim()
);

if (missingDbEnv.length > 0) {
  throw new Error(
    `Missing database environment variables: ${missingDbEnv.join(", ")}`
  );
}

const dbPort = Number(process.env.DB_PORT);

if (!Number.isInteger(dbPort) || dbPort < 1 || dbPort > 65535) {
  throw new Error("DB_PORT must be a valid port between 1 and 65535.");
}

const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: process.env.DB_PASSWORD,
  port: dbPort,

  max: 10,
  min: 0,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
    maxLifetimeSeconds: 1800,

  ssl: {
    rejectUnauthorized: true,
  },
});

pool.on("error", (error) => {
  console.error("Unexpected PostgreSQL error:", error);
});

export default pool;
