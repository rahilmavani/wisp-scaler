import "server-only";
import { HttpError, requireOwner, requireUser, type User } from "./auth";
import { maybeRunJobs } from "./jobs";

/** Route handler wrapper: checks login (and owner role when asked), runs due background jobs,
 * and turns thrown errors into JSON responses. */
export function route<C = unknown>(
  access: "user" | "owner" | "public",
  fn: (req: Request, ctx: C, user: User | null) => Promise<Response | unknown>,
) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      maybeRunJobs();
      const user = access === "public" ? null : access === "owner" ? await requireOwner() : await requireUser();
      const out = await fn(req, ctx, user);
      return out instanceof Response ? out : Response.json(out ?? { ok: true });
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
      const msg = e instanceof Error ? e.message : "Error";
      console.error(e);
      return Response.json({ error: msg }, { status: 400 });
    }
  };
}

export async function body<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    return {} as T;
  }
}

export function idParam(v: string): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(404, "Not found");
  return n;
}
