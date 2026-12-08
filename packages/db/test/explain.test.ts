import { expect, it } from "vitest";
import { explainDbError } from "../src/explain";

const URL5432 = "postgres://postgres:secret@localhost:5432/countersign";

it("role missing (another PostgreSQL answering on the port): names the server, hides the password, suggests another port", () => {
  const m = explainDbError({ code: "28000", message: 'role "postgres" does not exist' }, URL5432)!;
  expect(m).toContain('localhost:5432/countersign as user "postgres"');
  expect(m).toContain("-p 5433:5432");
  expect(m).not.toContain("secret");
});

it("nothing listening: says to start PostgreSQL and Docker Desktop", () => {
  expect(explainDbError({ code: "ECONNREFUSED", message: "connect ECONNREFUSED" }, URL5432)).toMatch(/Docker Desktop is running/);
});

it("missing database and missing URL get their own sentence; unknown errors are left alone", () => {
  expect(explainDbError({ code: "3D000", message: 'database "countersign" does not exist' }, URL5432)).toMatch(/POSTGRES_DB/);
  expect(explainDbError(new Error("x"), "")).toMatch(/DATABASE_URL is not set/);
  expect(explainDbError({ code: "42P01", message: "relation missing" }, URL5432)).toBeNull();
});
