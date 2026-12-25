import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const envOverride = process.env.AUDIT_UI_SCRIPT?.trim();
const defaultPath = path.join(
  os.homedir(),
  ".gemini",
  "config",
  "skills",
  "building-bilingual-ui",
  "scripts",
  "audit-ui.mjs",
);

const scriptPath = envOverride || defaultPath;

if (!fs.existsSync(scriptPath)) {
  console.log(
    `[audit:ui] Skipping external bilingual UI audit script (not found at ${scriptPath}). Set AUDIT_UI_SCRIPT to override.`,
  );
  process.exit(0);
}

const result = spawnSync(
  process.execPath,
  [scriptPath, "src", "--tokens", "src/styles/tokens.dtcg.json"],
  { stdio: "inherit" },
);

if (result.error) {
  console.error(`[audit:ui] Failed to execute ${scriptPath}:`, result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
