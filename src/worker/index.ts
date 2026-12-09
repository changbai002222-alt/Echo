import { getEchoRuntime } from "../core/context";

const INTERVAL_MS = Math.max(5_000, Number(process.env.ECHO_WORKER_INTERVAL_MS || "60000"));
const RUN_ONCE = process.argv.includes("--once");

async function main(): Promise<void> {
  const runtime = getEchoRuntime();
  let stopped = false;

  const stop = (signal: string) => {
    if (stopped) return;
    stopped = true;
    console.log(`[echo-worker] received ${signal}, shutting down...`);
    if (RUN_ONCE) process.exit(0);
  };

  process.on("SIGINT", () => stop("SIGINT"));
  process.on("SIGTERM", () => stop("SIGTERM"));

  const executeOnce = async () => {
    try {
      const res = await runtime.pipeline.runTick();
      console.log(
        `[echo-worker] tick ok: personas=${res.processedPersonas} drafts=${res.draftsCreated} replies=${res.repliesCreated}`,
      );
    } catch (err) {
      console.error("[echo-worker] tick failed:", err);
    }
  };

  await executeOnce();
  if (RUN_ONCE) {
    return;
  }

  console.log(`[echo-worker] loop started (interval=${INTERVAL_MS}ms)`);
  while (!stopped) {
    await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS));
    if (stopped) break;
    await executeOnce();
  }
}

main().catch((err) => {
  console.error("[echo-worker] fatal error:", err);
  process.exit(1);
});
