import "./test-environment.ts";
import { test } from "node:test";
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import postgres from "postgres";

void test("replaying the migration is safe and the runtime cannot change schema history", async () => {
  const env = {
    ...process.env,
    MIGRATION_DATABASE_URL: process.env.TEST_ADMIN_URL,
  };
  const output = execFileSync(process.execPath, ["team/migrate.ts"], {
    env,
    encoding: "utf8",
  });
  assert.match(output, /already applied/);
  const runtime = postgres(process.env.TEST_DATABASE_URL!);
  try {
    await assert.rejects(runtime`delete from public.bestboy_versions`, {
      code: "42501",
    });
  } finally {
    await runtime.end();
  }
});
