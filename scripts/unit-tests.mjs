import { spawnSync } from "child_process";
import { mkdtempSync, readdirSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import esbuild from "esbuild";

const outdir = mkdtempSync(join(tmpdir(), "shogi-kif-viewer-tests-"));
try {
  await esbuild.build({
    entryPoints: readdirSync("tests/unit").filter((name) => name.endsWith(".test.ts")).map((name) => join("tests/unit", name)),
    bundle: true,
    platform: "node",
    format: "cjs",
    outdir,
    logLevel: "warning",
  });
  const files = readdirSync(outdir).map((name) => join(outdir, name));
  process.exitCode = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" }).status ?? 1;
} finally {
  rmSync(outdir, { recursive: true, force: true });
}
