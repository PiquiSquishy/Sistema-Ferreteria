import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common";
import { AccessGuard, AuthService, CurrentUser, Public, RoleGuard, Roles, type Principal } from "./auth.js";

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post("login")
  login(@Body() body: { username: string; password: string }) {
    return this.auth.login(body.username ?? "", body.password ?? "");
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

  @UseGuards(AccessGuard)
  @Get("me")
  me(@CurrentUser() user: Principal) { return user; }
}
