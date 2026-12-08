import { Body, Controller, Delete, Get, Ip, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { AccessGuard, AuthService, CurrentUser, Public, RoleGuard, Roles, type Principal } from "./auth.js";

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post("login")
  login(@Body() body: { username: string; password: string }, @Ip() ip: string) {
    return this.auth.login(body?.username ?? "", body?.password ?? "", ip);
  }

  @Public()
  @Post("refresh")
  refresh(@Body() body: { refreshToken: string }) {
    return this.auth.refresh(body.refreshToken ?? "");
  }

  @Public()
  @Post("logout")
  logout(@Body() body: { refreshToken: string }) {
    return this.auth.logout(body.refreshToken ?? "");
  }

  @UseGuards(AccessGuard, RoleGuard)
  @Roles("ADMIN")
  @Get("users")
  users() { return this.auth.listUsers(); }

  @UseGuards(AccessGuard, RoleGuard)
  @Roles("ADMIN")
  @Post("users")
  createUser(@Body() body: { username: string; displayName: string; password: string; role: Principal["role"] }) {
    return this.auth.createUser(body);
  }

  @UseGuards(AccessGuard, RoleGuard)
  @Roles("ADMIN")
  @Patch("users/:id")
  setActive(@Param("id") id: string, @Body() body: { active: boolean }, @CurrentUser() user: Principal) {
    return this.auth.setActive(id, body?.active, user);
  }

  @UseGuards(AccessGuard, RoleGuard)
  @Roles("ADMIN")
  @Delete("users/:id")
  deleteUser(@Param("id") id: string, @CurrentUser() user: Principal) {
    return this.auth.deleteUser(id, user);
  }

  @UseGuards(AccessGuard)
  @Get("me")
  me(@CurrentUser() user: Principal) { return user; }
}
