import { Module } from "@nestjs/common";
import { HealthController } from "./health.controller.js";
import { CustomersModule } from "./customers/customers.module.js";
import { PrismaModule } from "./prisma/prisma.module.js";

@Module({
  imports: [PrismaModule, CustomersModule],
  controllers: [HealthController],
})
export class AppModule {}
