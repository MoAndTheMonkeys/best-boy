import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import postgres from "postgres";
import { bootstrap } from "./domain.ts";

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) throw new Error("Set MIGRATION_DATABASE_URL for the migration owner");
const db = postgres(url, { max: 1, onnotice: () => {} });
const migrations = ["schema.sql", "auth.sql"];
try {
  await db.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(71846311)`;
    const [owner] =
      await tx`select rolsuper,rolbypassrls,has_schema_privilege(current_user,'public','CREATE') as can_create from pg_roles where rolname=current_user`;
    if (!owner?.can_create || owner.rolsuper || owner.rolbypassrls)
      throw new Error("Use a non-superuser migration owner with CREATE on the database and public schema");
    const [role] =
      await tx`select current_user as owner, rolsuper, rolbypassrls, rolcreaterole from pg_roles where rolname='bestboy_app'`;
    if (!role || role.owner === "bestboy_app" || role.rolsuper || role.rolbypassrls || role.rolcreaterole)
      throw new Error("Use a separate owner and a restricted bestboy_app runtime role");
    await tx`create table if not exists public.bestboy_versions (version integer primary key, digest text not null, applied_at timestamptz not null default now())`;
    const history = await tx`select version,digest from public.bestboy_versions order by version`;
    if (history.length > migrations.length) throw new Error("Database ahead of this release");
    for (const [i, file] of migrations.entries()) {
      const sql = await readFile(new URL(file, import.meta.url), "utf8");
      const digest = createHash("sha256").update(sql).digest("hex");
      if (history[i]) {
        if (history[i].version !== i + 1 || history[i].digest !== digest)
          throw new Error("Migration history differs from this release");
        console.log(file, "already applied");
        continue;
      }
      await tx.unsafe(sql).simple();
      await tx`reset search_path`;
      await tx`insert into public.bestboy_versions(version,digest) values (${i + 1},${digest})`;
    }
  });
  if (process.argv[2] === "bootstrap") {
    const id = process.env.OWNER_ID;
    const name = process.env.OWNER_NAME?.trim();
    if (!id?.trim() || id.length > 255 || !name || name.length > 120)
      throw new Error("Set OWNER_ID to the account ID the sign-in page shows you, and OWNER_NAME");
    await bootstrap(db, id, name);
  }
  console.log("Schema ready");
} finally {
  await db.end();
}
