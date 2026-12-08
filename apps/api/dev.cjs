const path = require("node:path");
const fs = require("node:fs");
const { spawn, spawnSync } = require("node:child_process");
const root = path.resolve(__dirname, "../..");
require("dotenv").config({ path: path.join(__dirname, ".env"), override: false, quiet: true });
require("dotenv").config({ path: path.join(root, ".env"), override: false, quiet: true });

const assistant = path.join(root, "apps", "assistant");
const children = [];
let stopping = false;

const database = spawnSync("docker", ["compose", "up", "-d", "--wait", "database"], {
  cwd: root,
  stdio: "inherit",
});
if (database.error || database.status !== 0) {
  console.error("Database lokal gagal dijalankan. Pastikan Docker Desktop aktif.");
  process.exit(1);
}

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  const exitCode = Number.isInteger(code) && code >= 0 && code <= 255 ? code : 1;
  for (const child of children) child.kill();
  setTimeout(() => process.exit(exitCode), 250);
}

const assistantSync = spawnSync("uv", ["sync", "--project", assistant, "--locked"], {
  cwd: assistant,
  stdio: "inherit",
});
if (assistantSync.error || assistantSync.status !== 0) {
  console.error("Environment assistant lokal gagal disiapkan.");
  process.exit(1);
}

const python = path.join(assistant, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
if (!fs.existsSync(python)) {
  console.error("Python environment assistant tidak ditemukan.");
  process.exit(1);
}

const conversation = spawn(python, ["conversation_server.py"], {
  cwd: assistant,
  stdio: "inherit",
});
children.push(conversation);

const api = spawn(process.execPath, [path.join(__dirname, "dist", "main.js")], {
  cwd: root,
  stdio: "inherit",
});
children.push(api);

conversation.on("error", error => {
  console.error(`Agno gagal dijalankan: ${error.message}`);
  stop(1);
});
conversation.on("exit", (code, signal) => {
  if (!stopping) {
    console.error(`Assistant exited unexpectedly (code=${code ?? "null"}, signal=${signal ?? "none"}).`);
    stop(1);
  }
});
api.on("error", error => {
  console.error(`API gagal dijalankan: ${error.message}`);
  stop(1);
});
api.on("exit", (code, signal) => {
  if (!stopping) {
    if (code !== 0 || signal) console.error(`API exited unexpectedly (code=${code ?? "null"}, signal=${signal ?? "none"}).`);
    stop(code === 0 && !signal ? 0 : 1);
  }
});
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
