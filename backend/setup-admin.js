import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import fs from "node:fs";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";

const rl = readline.createInterface({ input: stdin, output: stdout });

try {
  const email = (await rl.question("Admin email: ")).trim().toLowerCase();
  const password = await rl.question("Choose admin password (minimum 12 characters): ");

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Invalid email address.");
  }

  if (password.length < 12) {
    throw new Error("Password must contain at least 12 characters.");
  }

  const hash = await bcrypt.hash(password, 12);
  const jwtSecret = crypto.randomBytes(48).toString("hex");

  const file = ".env";
  let content = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";

  const values = {
    ADMIN_EMAIL: email,
    ADMIN_PASSWORD_HASH: hash,
    JWT_SECRET: jwtSecret,
  };

  for (const [key, value] of Object.entries(values)) {
    const line = `${key}=${value}`;
    const pattern = new RegExp(`^${key}=.*$`, "m");

    if (pattern.test(content)) {
      content = content.replace(pattern, line);
    } else {
      content += `${content.endsWith("\n") || content.length === 0 ? "" : "\n"}${line}\n`;
    }
  }

  fs.writeFileSync(file, content);
  console.log("\nAdmin credentials configured in .env.");
  console.log("Password hash and JWT secret generated.");
} catch (error) {
  console.error("\nSetup failed:", error.message);
  process.exitCode = 1;
} finally {
  rl.close();
}
