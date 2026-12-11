
import dotenv from "dotenv";
import cron from "node-cron";

import app from "./app.js";
import pool from "./config/db.js";

dotenv.config();

const PORT = Number(process.env.PORT || 5000);

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error("PORT must be a valid port between 1 and 65535.");
}

// Daily admin session cleanup at 3:00 AM IST
cron.schedule(
  "0 3 * * *",
  async () => {
    try {
      const result = await pool.query(
        "SELECT cleanup_admin_sessions() AS deleted_count"
      );

      console.log(
        `Admin session cleanup completed. Deleted: ${result.rows[0].deleted_count}`
      );
    } catch (error) {
      console.error("Admin session cleanup failed:", error);
    }
  },
  {
    timezone: "Asia/Kolkata",
  }
);

// Start server
const server = app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});

// Graceful shutdown
const shutdown = (signal) => {
  console.log(`${signal} received. Shutting down gracefully...`);

  server.close(async (error) => {
    if (error) {
      console.error("HTTP server shutdown failed:", error);
      process.exitCode = 1;
    }

    try {
      await pool.end();
      console.log("PostgreSQL connection pool closed.");
    } catch (dbError) {
      console.error("Database pool shutdown failed:", dbError);
      process.exitCode = 1;
    }
  });
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
