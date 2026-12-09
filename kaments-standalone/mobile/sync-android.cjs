const { spawnSync } = require("node:child_process");
const path = require("node:path");

const backend = process.env.REACT_APP_BACKEND_URL;
let origin;
try {
  const url = new URL(backend);
  if (url.protocol === "https:" && !url.username && !url.password &&
      url.pathname === "/" && !url.search && !url.hash && !/[?#]/.test(backend)) {
    origin = url.origin;
  }
} catch {
  // The packaged app has a local origin and needs an explicit remote backend.
}
if (!origin) {
  console.error("Set REACT_APP_BACKEND_URL to your Kaments HTTPS origin, without /api.");
  process.exit(1);
}

function run(script, args, cwd, env = process.env) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd, env, stdio: "inherit" });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const frontend = path.resolve(__dirname, "../frontend");
run(path.join(frontend, "node_modules/@craco/craco/dist/bin/craco.js"), ["build"], frontend, {
  ...process.env,
  REACT_APP_BACKEND_URL: origin,
  REACT_APP_SHARE_ORIGIN: origin,
  BUILD_PATH: path.join(__dirname, "www"),
  PUBLIC_URL: "/",
});
run(require.resolve("@capacitor/cli/bin/capacitor"), ["sync", "android"], __dirname);
