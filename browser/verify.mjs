import { spawn } from "node:child_process";
import { once } from "node:events";
import { preview } from "vite";

// Serve only the production build. Let the OS reserve a free loopback port.
const server = await preview({
  root: import.meta.dirname,
  configFile: false,
  preview: { host: "127.0.0.1", port: 0, open: false },
});
try {
  const { port } = server.httpServer.address();
  const child = spawn(process.execPath, ["scripts/check-browser-journal.mjs"], {
    cwd: new URL("../web/", import.meta.url),
    env: { ...process.env, PREVIEW: "http://127.0.0.1:" + port },
    stdio: "inherit",
    windowsHide: true,
  });
  const [code] = await once(child, "exit");
  process.exitCode = code ?? 1;
} finally {
  await server.close();
}
