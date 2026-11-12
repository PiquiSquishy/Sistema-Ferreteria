import { Module } from "@nestjs/common";
import { HealthController } from "./health.controller.js";
import { CustomersModule } from "./customers/customers.module.js";
import { PrismaModule } from "./prisma/prisma.module.js";
import { AuthController } from "./auth/auth.controller.js";
import { AccessGuard, AuthService, RoleGuard } from "./auth/auth.js";
import { BusinessController } from "./business/business.controller.js";
import { BusinessService } from "./business/business.service.js";

@Module({
  imports: [PrismaModule, CustomersModule],
  controllers: [HealthController, AuthController, BusinessController],
  providers: [AuthService, AccessGuard, RoleGuard, BusinessService],
})
export class AppModule {}
