const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
require("dotenv").config({ path: path.join(__dirname, ".env"), override: false, quiet: true });

const root = path.resolve(__dirname, "../..");
const assistant = path.join(root, "apps", "assistant");
const children = [];
let stopping = false;

const database = spawnSync("docker", ["compose", "up", "-d", "--wait", "database"], {
  cwd: root,
  stdio: "inherit",
});
if (database.error || database.status !== 0) {
  console.error("Database lokal gagal dijalankan. Pastikan Docker Desktop aktif.");
  process.exit(database.status || 1);
}

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  setTimeout(() => process.exit(code), 250);
}

const conversation = spawn("uv", ["run", "--project", assistant, "--locked", "python", "conversation_server.py"], {
  cwd: assistant,
  stdio: "inherit",
});
children.push(conversation);

const api = spawn(process.execPath, ["--watch", path.join(__dirname, "dist", "main.js")], {
  cwd: root,
  stdio: "inherit",
});
children.push(api);

conversation.on("error", error => {
  console.error(`Agno gagal dijalankan: ${error.message}`);
  stop(1);
});
conversation.on("exit", code => {
  if (!stopping && code !== 0) stop(code ?? 1);
});
api.on("error", error => {
  console.error(`API gagal dijalankan: ${error.message}`);
  stop(1);
});
api.on("exit", code => stop(code ?? 1));
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
