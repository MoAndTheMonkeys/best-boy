import postgres from "postgres";
import { run } from "./server.ts";

const { TEST_DATABASE_URL, PUBLIC_ORIGIN, NODE_ENV, DATABASE_URL } = process.env;
if (
  NODE_ENV !== "test" ||
  DATABASE_URL ||
  !TEST_DATABASE_URL ||
  !PUBLIC_ORIGIN ||
  !/^postgres:\/\/bestboy_app:[a-f0-9]+@127\.0\.0\.1:\d+\/bestboy_test$/.test(TEST_DATABASE_URL)
)
  throw new Error("Local test database required");
await run(
  postgres(TEST_DATABASE_URL),
  PUBLIC_ORIGIN,
  {
    fixture: ({ id, name, account = "" }) => {
      if (typeof id !== "string" || typeof name !== "string" || typeof account !== "string" || !id || !name) throw new Error("Bad request");
      return { id, name, account, authenticated: Math.floor(Date.now() / 1000) };
    },
  },
  "127.0.0.1",
);
