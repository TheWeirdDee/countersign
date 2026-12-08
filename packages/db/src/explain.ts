/**
 * One plain sentence for the database errors people hit first in the quickstart, instead of a stack trace. The
 * database URL is shown without its password. Returns null for errors it doesn't recognise.
 */
export function explainDbError(e: unknown, url = process.env.DATABASE_URL ?? ""): string | null {
  const err = e as { code?: string; message?: string };
  const msg = err?.message ?? String(e);
  let where = "the database in DATABASE_URL";
  try {
    const u = new URL(url);
    where = `${u.hostname}:${u.port || "5432"}${u.pathname} as user "${decodeURIComponent(u.username)}"`;
  } catch {
    if (!url) return "DATABASE_URL is not set. Put your database's URL in .env.local at the repository root.";
  }
  const otherServer =
    "If you started PostgreSQL in Docker, another PostgreSQL may already be using that port and answering instead (Docker doesn't say so). Run the container on another port, for example -p 5433:5432, and use that port in DATABASE_URL.";
  switch (err?.code) {
    case "28000": // invalid authorization: e.g. role "postgres" does not exist
    case "28P01": // password authentication failed
      return `Couldn't sign in to ${where}: ${msg}. ${otherServer}`;
    case "3D000":
      return `${msg} at ${where}. Create it (createdb -E UTF8 -T template0 <name>), or for Docker set POSTGRES_DB to the name in DATABASE_URL. ${otherServer}`;
    case "ECONNREFUSED":
      return `Nothing is accepting connections at ${where}. Start PostgreSQL (with Docker: make sure Docker Desktop is running, then start the container) and check the port in DATABASE_URL.`;
    case "ENOTFOUND":
    case "EAI_AGAIN":
      return `The database host in DATABASE_URL couldn't be found (${where}). Check the URL.`;
  }
  return null;
}
