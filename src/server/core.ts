import crypto from "node:crypto";

export type Role = "CUSTOMER" | "RESTAURANT_OWNER" | "ADMIN";
export type Session = { userId: number; email: string; name: string; role: Role };

/** Same envelope as the Spring Boot services: { success, message, code, data, errors, path, timestamp }. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public errors: string[] = [],
  ) {
    super(message);
  }
  static bad = (m: string, errors: string[] = []) => new ApiError(400, errors.length ? "VALIDATION_FAILED" : "BAD_REQUEST", m, errors);
  static unauthorized = (m: string, code = "UNAUTHORIZED") => new ApiError(401, code, m);
  static forbidden = (m: string) => new ApiError(403, "FORBIDDEN", m);
  static notFound = (m: string) => new ApiError(404, "NOT_FOUND", m);
  static conflict = (m: string) => new ApiError(409, "CONFLICT", m);
  static tooMany = (m: string) => new ApiError(429, "TOO_MANY_REQUESTS", m);
}

// ---- JWT (HS256, no dependency) --------------------------------------------------------------------------------

const SECRET = process.env.JWT_SECRET ?? "quickbite-dev-secret-change-me-0123456789abcdef";
export const ACCESS_TTL_SECONDS = 30 * 60;
const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const sign = (data: string) => crypto.createHmac("sha256", SECRET).update(data).digest("base64url");

export function signJwt(s: Session, issuedAtSec = Math.floor(Date.now() / 1000)) {
  const head = b64(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64(
    JSON.stringify({ iss: "quickbite-auth", sub: String(s.userId), email: s.email, name: s.name, role: s.role, iat: issuedAtSec, exp: issuedAtSec + ACCESS_TTL_SECONDS }),
  );
  return `${head}.${body}.${sign(`${head}.${body}`)}`;
}

export function verifyJwt(token: string): Session {
  const parts = token.split(".");
  if (parts.length !== 3) throw ApiError.unauthorized("Access token is invalid", "TOKEN_INVALID");
  const expected = Buffer.from(sign(`${parts[0]}.${parts[1]}`));
  const given = Buffer.from(parts[2]);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) {
    throw ApiError.unauthorized("Access token is invalid", "TOKEN_INVALID");
  }
  try {
    const p = JSON.parse(Buffer.from(parts[1], "base64url").toString());
    if (p.iss !== "quickbite-auth") throw new Error("iss");
    if (p.exp * 1000 < Date.now()) throw ApiError.unauthorized("Access token has expired, please sign in again", "TOKEN_EXPIRED");
    return { userId: Number(p.sub), email: p.email, name: p.name, role: p.role };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw ApiError.unauthorized("Access token is invalid", "TOKEN_INVALID");
  }
}

// ---- passwords / otp -------------------------------------------------------------------------------------------

export function hashPassword(pw: string) {
  const salt = crypto.randomBytes(16).toString("hex");
  return `${salt}:${crypto.scryptSync(pw, salt, 32).toString("hex")}`;
}
export function checkPassword(pw: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const a = Buffer.from(crypto.scryptSync(pw, salt, 32).toString("hex"));
  const b = Buffer.from(hash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
export const randomToken = () => crypto.randomBytes(24).toString("hex");
export const otpCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");

// ---- tiny validation helpers -----------------------------------------------------------------------------------

type Body = Record<string, unknown>;
export class Validator {
  errors: string[] = [];
  constructor(public b: Body) {}
  str(key: string, o: { min?: number; max?: number; optional?: boolean; pattern?: RegExp; msg?: string } = {}) {
    const raw = this.b[key];
    if (raw === undefined || raw === null || raw === "") {
      if (!o.optional) this.errors.push(`${key}: must not be blank`);
      return undefined as unknown as string;
    }
    const v = String(raw).trim();
    if (o.min && v.length < o.min) this.errors.push(`${key}: size must be at least ${o.min}`);
    if (o.max && v.length > o.max) this.errors.push(`${key}: size must be at most ${o.max}`);
    if (o.pattern && !o.pattern.test(v)) this.errors.push(`${key}: ${o.msg ?? "is invalid"}`);
    return v;
  }
  num(key: string, o: { min?: number; max?: number; optional?: boolean; int?: boolean } = {}) {
    const raw = this.b[key];
    if (raw === undefined || raw === null || raw === "") {
      if (!o.optional) this.errors.push(`${key}: must not be null`);
      return undefined as unknown as number;
    }
    const v = Number(raw);
    if (!Number.isFinite(v) || (o.int && !Number.isInteger(v))) this.errors.push(`${key}: must be a number`);
    else if ((o.min !== undefined && v < o.min) || (o.max !== undefined && v > o.max)) this.errors.push(`${key}: must be between ${o.min ?? "-inf"} and ${o.max ?? "inf"}`);
    return v;
  }
  bool(key: string, optional = true) {
    const raw = this.b[key];
    if (raw === undefined || raw === null) {
      if (!optional) this.errors.push(`${key}: must not be null`);
      return undefined as unknown as boolean;
    }
    return raw === true || raw === "true";
  }
  oneOf<T extends string>(key: string, values: readonly T[], optional = false): T {
    const raw = this.b[key];
    if (raw === undefined || raw === null || raw === "") {
      if (!optional) this.errors.push(`${key}: must not be null`);
      return undefined as unknown as T;
    }
    if (!values.includes(raw as T)) this.errors.push(`${key}: must be one of ${values.join(", ")}`);
    return raw as T;
  }
  done() {
    if (this.errors.length) throw ApiError.bad("Request validation failed", this.errors);
  }
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const PASSWORD_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,64}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
