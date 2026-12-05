// Chạy web và worker trong cùng một service (gói free của Render không có Background Worker).
// Gọi thẳng `node` thay vì `npm`/`npx`/`tsx` CLI: mỗi lớp đó thêm một tiến trình Node, tốn RAM của gói free.
// Một tiến trình dừng ngoài ý muốn thì dừng luôn cái còn lại và thoát lỗi, để Render khởi động lại cả service
// thay vì chạy web mà không có worker.
import { spawn } from "node:child_process";

const commands = [
  ["web", ["node_modules/next/dist/bin/next", "start"]],
  ["worker", ["--import", "tsx", "src/workers/run.ts"]],
];

let stopping = false;
let failed = false;

const children = commands.map(([name, args]) => {
  const child = spawn(process.execPath, args, { stdio: "inherit" });
  child.on("error", (err) => {
    console.error(`[start] không chạy được ${name}: ${err.message}`);
    onExit(name);
  });
  child.on("exit", (code, signal) => {
    if (!stopping) {
      console.error(
        `[start] ${name} dừng ngoài ý muốn (code ${code}, signal ${signal})`,
      );
    }
    onExit(name);
  });
  return child;
});

function onExit(name) {
  if (!stopping) {
    failed = true;
    stopAll("SIGTERM");
  }
  const running = children.filter(
    (c) => c.exitCode === null && c.signalCode === null,
  );
  if (running.length === 0) {
    console.log(`[start] đã dừng (${name} dừng sau cùng)`);
    process.exit(failed ? 1 : 0);
  }
}

function stopAll(signal) {
  stopping = true;
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill(signal);
    }
  }
}

process.on("SIGTERM", () => stopAll("SIGTERM"));
process.on("SIGINT", () => stopAll("SIGINT"));
