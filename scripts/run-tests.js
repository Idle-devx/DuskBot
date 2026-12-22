// Runs every offline check at the same time. Run with: npm test
import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const suites = ["check-commands.js", "test-core.js", "test-mod-updates.js", "test-verify-welcome.js"];

await Promise.all(
  suites.map(
    (suite) =>
      new Promise((resolve) => {
        execFile(process.execPath, [join(here, suite)], { timeout: 60_000 }, (error, stdout, stderr) => {
          console.log(`\n=== ${suite}\n${stdout}${error ? stderr : ""}`);
          if (error) process.exitCode = 1;
          resolve();
        });
      })
  )
);
console.log(process.exitCode ? "❌ Something failed." : "✅ All checks passed.");
