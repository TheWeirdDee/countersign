import { handle } from "hono/vercel";
import app from "../dist/app.mjs";
const h = handle(app);
export const GET = h, POST = h, PUT = h, PATCH = h, DELETE = h, HEAD = h, OPTIONS = h;
