import { db } from "@/db";
import { otpTokens, refreshTokens, users } from "@/db/schema";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { ACCESS_TTL_SECONDS, ApiError, EMAIL_RE, PASSWORD_RE, Validator, checkPassword, hashPassword, otpCode, randomToken, sha, signJwt, type Role } from "./core";
import { created, idParam, me, ok, pageOf, paging, type Ctx } from "./ctx";

type UserRow = typeof users.$inferSelect;
const MAX_FAILED = 5;
const LOCK_MS = 5 * 60_000;
const OTP_TTL_MS = 5 * 60_000;
const OTP_RESEND_MS = 20_000;
const OTP_MAX_ATTEMPTS = 5;

const toUser = (u: UserRow) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role as Role, enabled: u.enabled, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt });

async function issueTokens(u: UserRow) {
  const accessToken = signJwt({ userId: u.id, email: u.email, name: u.name, role: u.role as Role });
  const refreshToken = randomToken();
  await db.insert(refreshTokens).values({ token: refreshToken, userId: u.id, expiresAt: new Date(Date.now() + 7 * 86400_000) });
  return { accessToken, refreshToken, tokenType: "Bearer", expiresInSeconds: ACCESS_TTL_SECONDS, user: toUser(u) };
}

async function byEmail(email: string) {
  const [u] = await db.select().from(users).where(sql`lower(${users.email}) = ${email.trim().toLowerCase()}`);
  return u as UserRow | undefined;
}

function assertCanAuthenticate(u: UserRow) {
  if (!u.enabled) throw ApiError.forbidden("This account has been disabled. Contact support.");
  if (u.lockedUntil && u.lockedUntil.getTime() > Date.now()) {
    const mins = Math.max(1, Math.ceil((u.lockedUntil.getTime() - Date.now()) / 60000));
    throw ApiError.tooMany(`Too many failed attempts. Try again in about ${mins} minute(s).`);
  }
}

async function success(u: UserRow) {
  const [fresh] = await db.update(users).set({ failedAttempts: 0, lockedUntil: null, lastLoginAt: new Date() }).where(eq(users.id, u.id)).returning();
  return ok(await issueTokens(fresh), "Signed in");
}

export async function register(c: Ctx) {
  const v = new Validator(c.body);
  const name = v.str("name", { min: 2, max: 100 });
  const email = v.str("email", { max: 160, pattern: EMAIL_RE, msg: "must be a well-formed email address" });
  const phone = v.str("phone", { optional: true, pattern: /^[+0-9][0-9 -]{7,17}$/, msg: "must be a valid phone number" });
  const password = v.str("password", { pattern: PASSWORD_RE, msg: "must be 8-64 chars with at least one letter and one digit" });
  const role = v.oneOf("role", ["CUSTOMER", "RESTAURANT_OWNER", "ADMIN"] as const);
  v.done();
  if (role === "ADMIN") throw ApiError.forbidden("ADMIN accounts cannot be self-registered");
  if (await byEmail(email)) throw ApiError.conflict("An account with this e-mail already exists");
  const [u] = await db.insert(users).values({ name, email: email.toLowerCase(), phone: phone || null, passwordHash: hashPassword(password), role }).returning();
  return created(await issueTokens(u), "Account created");
}

export async function login(c: Ctx) {
  const v = new Validator(c.body);
  const email = v.str("email", { pattern: EMAIL_RE, msg: "must be a well-formed email address" });
  const password = v.str("password");
  v.done();
  const u = await byEmail(email);
  if (!u) {
    hashPassword(password); // similar cost: do not reveal which e-mails exist
    throw ApiError.unauthorized("Invalid e-mail or password");
  }
  assertCanAuthenticate(u);
  if (!checkPassword(password, u.passwordHash)) {
    const failed = u.failedAttempts + 1;
    await db.update(users).set(failed >= MAX_FAILED ? { failedAttempts: 0, lockedUntil: new Date(Date.now() + LOCK_MS) } : { failedAttempts: failed }).where(eq(users.id, u.id));
    throw ApiError.unauthorized("Invalid e-mail or password");
  }
  return success(u);
}

export async function otpRequest(c: Ctx) {
  const v = new Validator(c.body);
  const email = v.str("email", { pattern: EMAIL_RE, msg: "must be a well-formed email address" });
  const purpose = v.oneOf("purpose", ["LOGIN", "RESET"] as const, true) ?? "LOGIN";
  v.done();
  const generic = "If an account exists for this e-mail, a 6 digit OTP has been sent. It is valid for 5 minutes.";
  const u = await byEmail(email);
  if (!u) return ok({ message: generic, expiresInSeconds: 300, devOtp: null }, generic);
  if (!u.enabled) throw ApiError.forbidden("This account has been disabled. Contact support.");
  const [prev] = await db.select().from(otpTokens).where(and(eq(otpTokens.email, u.email), eq(otpTokens.purpose, purpose))).orderBy(desc(otpTokens.createdAt)).limit(1);
  if (prev && !prev.consumed && prev.createdAt.getTime() + OTP_RESEND_MS > Date.now()) {
    throw ApiError.tooMany(`Please wait ${Math.ceil((prev.createdAt.getTime() + OTP_RESEND_MS - Date.now()) / 1000)}s before requesting another OTP`);
  }
  const code = otpCode();
  await db.insert(otpTokens).values({ email: u.email, purpose, codeHash: sha(`${u.email}:${code}`), expiresAt: new Date(Date.now() + OTP_TTL_MS) });
  console.warn(`=== QuickBite OTP for ${u.email} (${purpose}): ${code} ===`); // stand-in for an SMS / e-mail gateway
  const expose = process.env.OTP_EXPOSE !== "false";
  return ok({ message: generic, expiresInSeconds: 300, devOtp: expose ? code : null }, generic);
}

async function consumeOtp(email: string, code: string, purpose: "LOGIN" | "RESET") {
  const u = await byEmail(email);
  const [t] = u ? await db.select().from(otpTokens).where(and(eq(otpTokens.email, u.email), eq(otpTokens.purpose, purpose), eq(otpTokens.consumed, false))).orderBy(desc(otpTokens.createdAt)).limit(1) : [];
  if (!u || !t) throw ApiError.unauthorized("No active OTP for this e-mail. Request a new one.");
  if (t.expiresAt.getTime() < Date.now()) {
    await db.update(otpTokens).set({ consumed: true }).where(eq(otpTokens.id, t.id));
    throw ApiError.unauthorized("OTP has expired. Request a new one.");
  }
  const attempts = t.attempts + 1;
  if (attempts > OTP_MAX_ATTEMPTS) {
    await db.update(otpTokens).set({ consumed: true }).where(eq(otpTokens.id, t.id));
    throw ApiError.tooMany("Too many wrong attempts. Request a new OTP.");
  }
  if (sha(`${u.email}:${code}`) !== t.codeHash) {
    await db.update(otpTokens).set({ attempts }).where(eq(otpTokens.id, t.id));
    throw ApiError.unauthorized(`Incorrect OTP. ${OTP_MAX_ATTEMPTS - attempts} attempt(s) left.`);
  }
  await db.update(otpTokens).set({ consumed: true, attempts }).where(eq(otpTokens.id, t.id));
  return u;
}

export async function otpVerify(c: Ctx) {
  const v = new Validator(c.body);
  const email = v.str("email", { pattern: EMAIL_RE });
  const otp = v.str("otp", { pattern: /^\d{6}$/, msg: "must be 6 digits" });
  v.done();
  const u = await consumeOtp(email, otp, "LOGIN");
  assertCanAuthenticate(u);
  const res = await success(u);
  return { ...res, message: "Signed in with OTP" };
}

export async function passwordReset(c: Ctx) {
  const v = new Validator(c.body);
  const email = v.str("email", { pattern: EMAIL_RE });
  const otp = v.str("otp", { pattern: /^\d{6}$/, msg: "must be 6 digits" });
  const pw = v.str("newPassword", { pattern: PASSWORD_RE, msg: "must be 8-64 chars with at least one letter and one digit" });
  v.done();
  const u = await consumeOtp(email, otp, "RESET");
  await db.update(users).set({ passwordHash: hashPassword(pw), failedAttempts: 0, lockedUntil: null }).where(eq(users.id, u.id));
  await db.update(refreshTokens).set({ revoked: true }).where(eq(refreshTokens.userId, u.id));
  return ok(null, "Password updated. Please sign in with your new password.");
}

export async function refresh(c: Ctx) {
  const v = new Validator(c.body);
  const token = v.str("refreshToken");
  v.done();
  const [rt] = await db.select().from(refreshTokens).where(eq(refreshTokens.token, token));
  if (!rt) throw ApiError.unauthorized("Refresh token is invalid");
  if (rt.revoked || rt.expiresAt.getTime() < Date.now()) throw ApiError.unauthorized("Refresh token expired or revoked, please sign in again");
  const [u] = await db.select().from(users).where(eq(users.id, rt.userId));
  if (!u) throw ApiError.unauthorized("Account no longer exists");
  if (!u.enabled) throw ApiError.forbidden("This account has been disabled");
  await db.update(refreshTokens).set({ revoked: true }).where(eq(refreshTokens.id, rt.id)); // single use: rotation
  return ok(await issueTokens(u), "Token refreshed");
}

export async function logout(c: Ctx) {
  const token = String(c.body.refreshToken ?? "");
  if (token) await db.update(refreshTokens).set({ revoked: true }).where(eq(refreshTokens.token, token));
  return ok(null, "Signed out");
}

export async function whoAmI(c: Ctx) {
  const [u] = await db.select().from(users).where(eq(users.id, me(c).userId));
  if (!u) throw ApiError.notFound("User not found");
  return ok(toUser(u));
}

export async function listUsers(c: Ctx) {
  const { page, size, offset } = paging(c.query, 20, 100);
  const q = c.query.get("q")?.trim();
  const where = q ? or(ilike(users.name, `%${q}%`), ilike(users.email, `%${q}%`)) : undefined;
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(users).where(where);
  const rows = await db.select().from(users).where(where).orderBy(users.id).limit(size).offset(offset);
  return ok(pageOf(rows.map(toUser), page, size, n));
}

export async function setUserStatus(c: Ctx) {
  const id = idParam(c);
  const v = new Validator(c.body);
  const enabled = v.bool("enabled", false);
  v.done();
  if (id === me(c).userId) throw ApiError.bad("You cannot disable your own account");
  const [u] = await db.update(users).set({ enabled }).where(eq(users.id, id)).returning();
  if (!u) throw ApiError.notFound("User not found");
  if (!enabled) await db.update(refreshTokens).set({ revoked: true }).where(eq(refreshTokens.userId, id));
  return ok(toUser(u), enabled ? "User enabled" : "User disabled");
}
