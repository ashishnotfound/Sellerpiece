import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
type Sql = (query: string) => Promise<string>;
export function safeWorkerError(stderr: string) {
  const known = [
    "Restricted worker login required",
    "Decision inputs changed; reload",
    "Emergency stop active",
    "Workspace access denied",
    "Worker lease fenced",
    "Job listing inputs changed",
    "Job inputs changed",
    "Job account binding changed",
  ];
  return Object.assign(
    new Error(
      known.find((message) => stderr.includes(message)) ??
        "Worker database request rejected",
    ),
    {
      code:
        stderr.match(/(?:ERROR|FATAL):\s+([A-Z0-9]{5}):/)?.[1] ?? "ECONNRESET",
    },
  );
}
/** One bounded serial restricted session. Every reconnect revalidates login before
 * any capability call. SQL errors terminate psql and roll back its transaction.
 * No query/exception text is emitted. No session is shared concurrently.
 */
export function persistentPsql(
  env: NodeJS.ProcessEnv,
  config: { program: string; host: string },
  verify: (sql: Sql) => Promise<void>,
) {
  let child: ChildProcessWithoutNullStreams | null = null,
    checked = false,
    closed = false;
  let pending: {
    marker: string;
    resolve: (text: string) => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;
  let output = "",
    stderr = "",
    tail = Promise.resolve();
  const stats = { processStarts: 0, connections: 0, queries: 0, reconnects: 0 };
  function failure() {
    return safeWorkerError(stderr);
  }
  function disconnect(error: Error) {
    const current = child;
    child = null;
    checked = false;
    if (pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
      pending = null;
    }
    current?.kill();
    output = "";
    stderr = "";
  }
  function connect() {
    if (closed) throw Error("Worker SQL client closed");
    if (child) return;
    stats.processStarts++;
    const current = spawn(
      config.program,
      [
        "-X",
        "-qAt",
        "-h",
        config.host,
        "-U",
        env.PGUSER!,
        "-d",
        env.PGDATABASE!,
        "-p",
        env.PGPORT ?? "5432",
        "-v",
        "ON_ERROR_STOP=1",
        "-v",
        "VERBOSITY=verbose",
        "-f",
        "-",
      ],
      {
        windowsHide: true,
        env: {
          ...env,
          PGCONNECT_TIMEOUT: "10",
          PGOPTIONS:
            "-c statement_timeout=15000 -c lock_timeout=5000 -c idle_in_transaction_session_timeout=20000",
        },
        stdio: ["pipe", "pipe", "pipe"],
      },
    );
    child = current;
    current.stdout.setEncoding("utf8");
    current.stderr.setEncoding("utf8");
    current.stdout.on("data", (bytes) => {
      if (child !== current) return;
      output += String(bytes).replaceAll("\r", "");
      if (output.length > 8 * 1024 * 1024) {
        disconnect(
          Object.assign(new Error("Worker response capacity exceeded"), {
            code: "ECONNRESET",
          }),
        );
        return;
      }
      if (!pending) return;
      const marker = pending.marker + "\n",
        index = output.indexOf(marker);
      if (index < 0) return;
      const result = output.slice(0, index).trim();
      output = output.slice(index + marker.length);
      const done = pending;
      pending = null;
      clearTimeout(done.timer);
      done.resolve(result);
    });
    current.stderr.on("data", (bytes) => {
      if (child === current && stderr.length < 65536) stderr += bytes;
    });
    current.on("error", () => {
      if (child === current)
        disconnect(
          Object.assign(new Error("Worker database unavailable"), {
            code: "ECONNRESET",
          }),
        );
    });
    current.on("close", () => {
      if (child === current) disconnect(failure());
    });
    current.stdin.on("error", () => {
      if (child === current) disconnect(failure());
    });
  }
  const raw: Sql = async (query) => {
    connect();
    stats.queries++;
    output = "";
    stderr = "";
    return new Promise((resolve, reject) => {
      const marker = "__sellerpiece_" + randomUUID().replaceAll("-", "");
      const timer = setTimeout(
        () =>
          disconnect(
            Object.assign(new Error("Worker database timeout"), {
              code: "ETIMEDOUT",
            }),
          ),
        20000,
      );
      pending = { marker, resolve, reject, timer };
      child!.stdin.write(query + "\n\\echo " + marker + "\n");
    });
  };
  const query: Sql = (sql) => {
    const task = tail.then(async () => {
      if (closed) throw Error("Worker SQL client closed");
      connect();
      if (!checked) {
        try {
          await verify(raw);
          checked = true;
          stats.connections++;
          stats.reconnects = Math.max(0, stats.connections - 1);
        } catch (error) {
          disconnect(
            error instanceof Error
              ? error
              : new Error("Restricted worker login required"),
          );
          throw error;
        }
      }
      return raw(sql);
    });
    tail = task.then(
      () => {},
      () => {},
    );
    return task;
  };
  async function close() {
    closed = true;
    await tail;
    const current = child;
    if (!current) return;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        current.kill();
      }, 1000);
      current.once("close", () => {
        clearTimeout(timer);
        resolve();
      });
      current.stdin.end("\\q\n");
    });
    child = null;
    checked = false;
  }
  return { query, close, stats };
}
