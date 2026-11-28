import { ApiError, type Session } from "./core";

export type Ctx = {
  body: Record<string, unknown>;
  query: URLSearchParams;
  params: Record<string, string>;
  user: Session | null;
  headers: Headers;
};
export type Result = { status?: number; message?: string; data?: unknown };

export const ok = (data: unknown, message = "OK", status = 200): Result => ({ data, message, status });
export const created = (data: unknown, message: string): Result => ({ data, message, status: 201 });

export function me(c: Ctx): Session {
  if (!c.user) throw ApiError.unauthorized("Authentication required");
  return c.user;
}

export function paging(q: URLSearchParams, defSize: number, maxSize = 50) {
  const page = Math.max(0, Number(q.get("page") ?? 0) || 0);
  const size = Math.min(maxSize, Math.max(1, Number(q.get("size") ?? defSize) || defSize));
  return { page, size, offset: page * size };
}

export const pageOf = <T>(items: T[], page: number, size: number, total: number) => ({
  items,
  page,
  size,
  totalItems: total,
  totalPages: Math.ceil(total / size),
});

export const idParam = (c: Ctx, name = "id") => {
  const n = Number(c.params[name]);
  if (!Number.isInteger(n) || n <= 0) throw ApiError.bad(`Invalid ${name}`);
  return n;
};
