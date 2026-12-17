const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const root = path.resolve(__dirname, "../..");
require("dotenv").config({ path: path.join(__dirname, ".env"), override: false, quiet: true });
require("dotenv").config({ path: path.join(root, ".env"), override: false, quiet: true });

const agnoV2 = path.join(root, "agno-v2");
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

const agnoSync = spawnSync("uv", ["sync", "--project", agnoV2, "--locked"], {
  cwd: root,
  stdio: "inherit",
});
if (agnoSync.error || agnoSync.status !== 0) {
  console.error("Environment Agno V2 lokal gagal disiapkan.");
  process.exit(1);
}

const conversation = spawn("uv", ["run", "--project", agnoV2, "--locked", "uvicorn", "app.main:app", "--app-dir", agnoV2, "--host", "127.0.0.1", "--port", "8010", "--no-access-log"], {
  cwd: root,
  stdio: "inherit",
});
children.push(conversation);

const api = spawn(process.execPath, [path.join(__dirname, "dist", "main.js")], {
  cwd: root,
  stdio: "inherit",
});
children.push(api);

conversation.on("error", error => {
  console.error(`Agno V2 gagal dijalankan: ${error.message}`);
  stop(1);
});
conversation.on("exit", (code, signal) => {
  if (!stopping) {
    console.error(`Agno V2 exited unexpectedly (code=${code ?? "null"}, signal=${signal ?? "none"}).`);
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
