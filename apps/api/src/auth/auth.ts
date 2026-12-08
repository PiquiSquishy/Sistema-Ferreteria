import { BadRequestException, CanActivate, ConflictException, createParamDecorator, ExecutionContext, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException, SetMetadata, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service.js";

export type Principal = { id: string; username: string; displayName: string; role: "ADMIN" | "PROMOTER" | "CLERK" };
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext): Principal => context.switchToHttp().getRequest().user);
export const Roles = (...roles: Principal["role"][]) => SetMetadata("roles", roles);
export const Public = () => SetMetadata("public", true);
const ACCESS_SECONDS = 15 * 60;
const REFRESH_SECONDS = 30 * 24 * 60 * 60;

function secret() {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32 || value.includes("replace-with-a-random-secret")) throw new Error("Configura un JWT_SECRET propio y aleatorio de al menos 32 caracteres.");
  return value;
}

function encode(value: object) { return Buffer.from(JSON.stringify(value)).toString("base64url"); }
function sign(payload: object) {
  const header = encode({ alg: "HS256", typ: "JWT" });
  const body = encode(payload);
  return `${header}.${body}.${createHmac("sha256", secret()).update(`${header}.${body}`).digest("base64url")}`;
}
function verify(token: string) {
  const [header, payload, signature, extra] = token.split(".");
  if (!header || !payload || !signature || extra) throw new UnauthorizedException("Token inválido.");
  const expected = createHmac("sha256", secret()).update(`${header}.${payload}`).digest();
  let received: Buffer;
  try { received = Buffer.from(signature, "base64url"); } catch { throw new UnauthorizedException("Token inválido."); }
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) throw new UnauthorizedException("Token inválido.");
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (claims.exp <= Math.floor(Date.now() / 1000)) throw new UnauthorizedException("La sesión venció.");
    return claims;
  } catch { throw new UnauthorizedException("Token inválido."); }
}

export function hashPassword(password: string) {
  if (password.length < 12) throw new BadRequestException("La contraseña debe tener al menos 12 caracteres.");
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}
export function passwordMatches(password: string, saved: string) {
  const [salt, hash] = saved.split(":");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const actual = scryptSync(password, salt, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** RNF-10: tras 5 intentos fallidos por usuario e IP, bloquea el inicio de sesión durante 15 minutos. */
export class LoginThrottle {
  private readonly failures = new Map<string, { count: number; until: number }>();
  constructor(private readonly maxAttempts = 5, private readonly windowMs = 15 * 60 * 1000, private readonly now = () => Date.now()) {}
  assertAllowed(key: string) {
    const entry = this.failures.get(key);
    if (!entry) return;
    if (entry.until <= this.now()) { this.failures.delete(key); return; }
    if (entry.count >= this.maxAttempts) {
      const minutes = Math.ceil((entry.until - this.now()) / 60000);
      throw new HttpException(`Demasiados intentos fallidos. Intenta de nuevo en ${minutes} minuto${minutes === 1 ? "" : "s"}.`, HttpStatus.TOO_MANY_REQUESTS);
    }
  }
  fail(key: string) {
    const entry = this.failures.get(key);
    if (!entry || entry.until <= this.now()) this.failures.set(key, { count: 1, until: this.now() + this.windowMs });
    else entry.count += 1;
    if (this.failures.size > 10_000) for (const [k, v] of this.failures) if (v.until <= this.now()) this.failures.delete(k);
  }
  succeed(key: string) { this.failures.delete(key); }
}

@Injectable()
export class AuthService {
  private readonly throttle = new LoginThrottle();
  constructor(private readonly prisma: PrismaService) {}

  async login(username: string, password: string, ip = "") {
    const normalized = String(username ?? "").trim().toLowerCase();
    const key = `${normalized}|${ip}`;
    this.throttle.assertAllowed(key);
    if (!normalized || typeof password !== "string" || !password || password.length > 200) { this.throttle.fail(key); throw new UnauthorizedException("Usuario o contraseña incorrectos."); }
    const user = await this.prisma.user.findUnique({ where: { username: normalized } });
    if (!user || !user.active || !passwordMatches(password, user.passwordHash)) { this.throttle.fail(key); throw new UnauthorizedException("Usuario o contraseña incorrectos."); }
    this.throttle.succeed(key);
    await this.prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    const principal: Principal = { id: user.id, username: user.username, displayName: user.displayName, role: user.role };
    const now = Math.floor(Date.now() / 1000);
    const accessToken = sign({ ...principal, sub: user.id, type: "access", exp: now + ACCESS_SECONDS });
    const refreshToken = sign({ sub: user.id, type: "refresh", jti: randomBytes(16).toString("hex"), exp: now + REFRESH_SECONDS });
    await this.prisma.session.create({ data: { userId: user.id, tokenHash: createHmac("sha256", secret()).update(refreshToken).digest("hex"), expiresAt: new Date((now + REFRESH_SECONDS) * 1000) } });
    return { accessToken, refreshToken, user: principal };
  }

  async refresh(token: string) {
    const claims = verify(token);
    if (claims.type !== "refresh") throw new UnauthorizedException("Se requiere el token de renovación.");
    const tokenHash = createHmac("sha256", secret()).update(token).digest("hex");
    const session = await this.prisma.session.findUnique({ where: { tokenHash }, include: { user: true } });
    if (!session || session.expiresAt < new Date() || !session.user.active) throw new UnauthorizedException("La sesión venció.");
    await this.prisma.session.delete({ where: { id: session.id } });
    const user = session.user;
    const principal: Principal = { id: user.id, username: user.username, displayName: user.displayName, role: user.role };
    const now = Math.floor(Date.now() / 1000);
    const accessToken = sign({ ...principal, sub: user.id, type: "access", exp: now + ACCESS_SECONDS });
    const refreshToken = sign({ sub: user.id, type: "refresh", jti: randomBytes(16).toString("hex"), exp: now + REFRESH_SECONDS });
    await this.prisma.session.create({ data: { userId: user.id, tokenHash: createHmac("sha256", secret()).update(refreshToken).digest("hex"), expiresAt: new Date((now + REFRESH_SECONDS) * 1000) } });
    return { accessToken, refreshToken, user: principal };
  }

  async logout(token: string) {
    if (!token) return { success: true };
    const hash = createHmac("sha256", secret()).update(token).digest("hex");
    await this.prisma.session.deleteMany({ where: { tokenHash: hash } });
    return { success: true };
  }

  async createUser(input: { username: string; displayName: string; password: string; role: Principal["role"] }) {
    if (!input.username?.trim() || !input.displayName?.trim() || !["ADMIN", "PROMOTER", "CLERK"].includes(input.role)) throw new BadRequestException("Completa usuario, nombre, contraseña y un rol válido.");
    return this.prisma.user.create({ data: { username: input.username.trim().toLowerCase(), displayName: input.displayName.trim(), passwordHash: hashPassword(input.password), role: input.role }, select: { id: true, username: true, displayName: true, role: true, active: true, createdAt: true } }).catch((error: unknown) => {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") throw new ConflictException("Ese nombre de usuario ya existe.");
      throw error;
    });
  }

  async listUsers() {
    const users = await this.prisma.user.findMany({ orderBy: { displayName: "asc" }, select: { id: true, username: true, displayName: true, role: true, active: true, createdAt: true, _count: { select: { sales: true, receipts: true, movements: true, payments: true } } } });
    return users.map(({ _count, ...user }) => ({ ...user, hasHistory: Object.values(_count).some((count) => count > 0) }));
  }

  /** Verifica que se puede quitar el acceso a `id` sin dejar el sistema sin administradores. */
  private async assertCanRemove(id: string, actor: Principal) {
    if (id === actor.id) throw new ConflictException("No puedes desactivar ni eliminar tu propio usuario.");
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException("No se encontró el usuario.");
    if (user.role === "ADMIN" && user.active && await this.prisma.user.count({ where: { role: "ADMIN", active: true } }) <= 1) throw new ConflictException("Debe quedar al menos un administrador activo.");
    return user;
  }

  /** Desactivar conserva el historial del usuario y le quita el acceso de inmediato. */
  async setActive(id: string, active: boolean, actor: Principal) {
    if (typeof active !== "boolean") throw new BadRequestException("Indica si el usuario queda activo o desactivado.");
    if (!active) await this.assertCanRemove(id, actor);
    else if (!await this.prisma.user.findUnique({ where: { id }, select: { id: true } })) throw new NotFoundException("No se encontró el usuario.");
    const [user] = await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data: { active }, select: { id: true, username: true, displayName: true, role: true, active: true, createdAt: true } }),
      ...(active ? [] : [this.prisma.session.deleteMany({ where: { userId: id } })]),
    ]);
    return user;
  }

  /** Solo se elimina un usuario sin operaciones registradas; si tiene historial, se debe desactivar. */
  async deleteUser(id: string, actor: Principal) {
    await this.assertCanRemove(id, actor);
    const used = await this.prisma.user.findUnique({ where: { id }, select: { _count: { select: { sales: true, receipts: true, movements: true, payments: true } } } });
    if (used && Object.values(used._count).some((count) => count > 0)) throw new ConflictException("Este usuario tiene ventas, cobros o movimientos registrados. Desactívalo para conservar el historial.");
    await this.prisma.user.delete({ where: { id } });
    return { success: true };
  }
}

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly prisma: PrismaService) {}
  async canActivate(context: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>("public", [context.getHandler(), context.getClass()])) return true;
    const request = context.switchToHttp().getRequest();
    const value = request.headers.authorization;
    if (!value?.startsWith("Bearer ")) throw new UnauthorizedException("Inicia sesión para continuar.");
    const claims = verify(value.slice(7));
    if (claims.type !== "access" || !claims.sub || !claims.role) throw new UnauthorizedException("Token de acceso inválido.");
    // Un usuario desactivado o eliminado pierde el acceso aunque su token no haya vencido; el rol se toma de la base.
    const user = await this.prisma.user.findUnique({ where: { id: claims.sub }, select: { id: true, username: true, displayName: true, role: true, active: true } });
    if (!user?.active) throw new UnauthorizedException("Tu usuario fue desactivado. Consulta con el administrador.");
    request.user = { id: user.id, username: user.username, displayName: user.displayName, role: user.role } as Principal;
    return true;
  }
}

@Injectable()
export class RoleGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    const roles = this.reflector.getAllAndOverride<Principal["role"][]>("roles", [context.getHandler(), context.getClass()]);
    if (!roles?.length) return true;
    const user = context.switchToHttp().getRequest().user as Principal | undefined;
    if (!user || !roles.includes(user.role)) throw new ForbiddenException("Tu rol no tiene permiso para esta operación.");
    return true;
  }
}
