/** Fresh local-only PostgreSQL. No environment files, remote services or workers. */
import { spawn } from "node:child_process";
import { mkdir, readFile, readdir, realpath } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
export const sqlString = (v: string) => "'" + v.replaceAll("'", "''") + "'";
export const sqlJson = (v: unknown) => sqlString(JSON.stringify(v)) + "::jsonb";
export async function nativeDatabase(
  beforeMigration?: (
    file: string,
    sql: (query: string) => Promise<string>,
  ) => Promise<void>,
) {
  const bin = path.resolve(".testdata/r3-pg-runtime/pgsql/bin"),
    root = path.resolve(".testdata");
  const directory = path.join(root, "r325-native-" + Date.now()),
    port = "55442",
    role = "r325_test";
  await mkdir(directory, { recursive: false });
  assert.equal(path.dirname(await realpath(directory)), await realpath(root));
  function program(
    name: string,
    args: string[],
    input?: string,
  ): Promise<{ code: number | null; stdout: string; stderr: string }> {
    return new Promise((resolve, reject) => {
      const child = spawn(path.join(bin, name + ".exe"), args, {
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
        env: {
          ...process.env,
          PGOPTIONS: "-c timezone=UTC -c statement_timeout=60000",
        },
      });
      let stdout = "",
        stderr = "";
      child.stdout.on("data", (b) => {
        stdout += b;
      });
      child.stderr.on("data", (b) => {
        stderr += b;
      });
      child.on("error", reject);
      child.on("close", (code) => resolve({ code, stdout, stderr }));
      if (name === "pg_ctl")
        child.once("exit", (code) => {
          child.stdout.destroy();
          child.stderr.destroy();
          resolve({ code, stdout, stderr });
        });
      child.stdin.on("error", () => {});
      child.stdin.end(input);
    });
  }
  const raw = (query: string) =>
    program(
      "psql",
      [
        "-h",
        "127.0.0.1",
        "-p",
        port,
        "-U",
        role,
        "-d",
        "postgres",
        "-X",
        "-qAt",
        "-v",
        "ON_ERROR_STOP=1",
        "-f",
        "-",
      ],
      query,
    );
  const sql = async (query: string) => {
    const r = await raw(query);
    assert.equal(r.code, 0, r.stderr);
    return r.stdout.trim();
  };
  let started = false;
  const stop = async () => {
    if (!started) return true;
    const r = await program("pg_ctl", [
      "-D",
      directory,
      "-m",
      "fast",
      "-w",
      "stop",
    ]);
    started = false;
    return r.code === 0;
  };
  try {
    const init = await program("initdb", [
      "-D",
      directory,
      "-U",
      role,
      "-A",
      "trust",
      "--no-locale",
      "-E",
      "UTF8",
    ]);
    assert.equal(init.code, 0, init.stderr);
    const launch = await program("pg_ctl", [
      "-D",
      directory,
      "-l",
      path.join(directory, "server.log"),
      "-o",
      `-h 127.0.0.1 -p ${port} -c shared_preload_libraries=pg_stat_statements -c pg_stat_statements.track=all`,
      "-w",
      "start",
    ]);
    assert.equal(launch.code, 0, launch.stderr);
    started = true;
    const identity = JSON.parse(
      await sql(
        "select json_build_object('directory',current_setting('data_directory'),'port',current_setting('port'),'version',version());",
      ),
    );
    assert.equal(
      path.resolve(identity.directory).toLowerCase(),
      directory.toLowerCase(),
    );
    assert.equal(identity.port, port);
    await sql(`create extension pg_stat_statements;create role authenticated;create role anon;create role service_role bypassrls;create schema auth;
   create table auth.users(id uuid primary key,email_confirmed_at timestamptz default now(),created_at timestamptz default now(),email text);
   create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id) on delete cascade);
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
   grant usage on schema auth to authenticated;grant execute on function auth.uid(),auth.jwt() to authenticated;
   alter default privileges in schema public grant all on tables to service_role;alter default privileges in schema public grant all on sequences to service_role;`);
    const migrations = (await readdir("supabase/migrations"))
      .filter((f) => f.endsWith(".sql"))
      .sort();
    for (const file of migrations) {
      await beforeMigration?.(file, sql);
      await sql(await readFile("supabase/migrations/" + file, "utf8"));
    }
    const restart = async () => {
      assert.equal(
        started,
        true,
        "Only this running disposable cluster can restart",
      );
      await stop();
      const r = await program("pg_ctl", [
        "-D",
        directory,
        "-l",
        path.join(directory, "server.log"),
        "-o",
        `-h 127.0.0.1 -p ${port} -c shared_preload_libraries=pg_stat_statements -c pg_stat_statements.track=all`,
        "-w",
        "start",
      ]);
      assert.equal(r.code, 0, r.stderr);
      started = true;
      assert.equal(
        path.resolve(await sql("show data_directory;")).toLowerCase(),
        directory.toLowerCase(),
      );
    };
    return { raw, sql, stop, restart, version: identity.version, migrations };
  } catch (error) {
    await stop();
    throw error;
  }
}
