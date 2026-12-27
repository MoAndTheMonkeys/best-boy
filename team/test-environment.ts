if (
  process.env.NODE_ENV !== "test" ||
  !/^postgres:\/\/bestboy_app:[a-f0-9]+@127\.0\.0\.1:\d+\/bestboy_test$/.test(
    process.env.TEST_DATABASE_URL ?? "",
  ) ||
  !/^postgres:\/\/lab:[a-f0-9]+@127\.0\.0\.1:\d+\/bestboy_test$/.test(
    process.env.TEST_ADMIN_URL ?? "",
  )
)
  throw new Error("Use team/test-db.sh");
if (
  new URL(process.env.TEST_ADMIN_URL!).port !==
  new URL(process.env.TEST_DATABASE_URL!).port
)
  throw new Error("Test cluster mismatch");
