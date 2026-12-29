import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const children = [];

function start(cmd, args) {
  const child = spawn(cmd, args, { stdio: "inherit" });
  children.push(child);
  return child;
}

const venvUvicorn = path.resolve("server/.venv/bin/uvicorn");
if (existsSync(venvUvicorn)) {
  start(venvUvicorn, ["server.main:app", "--reload", "--port", "8000"]);
} else {
  start("python3", ["-m", "uvicorn", "server.main:app", "--reload", "--port", "8000"]);
}

const vite = start(path.resolve("node_modules/.bin/vite"), []);

function shutdown() {
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
vite.on("exit", (code) => {
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  process.exit(code ?? 0);
});
