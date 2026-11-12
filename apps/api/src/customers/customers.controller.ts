import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiCreatedResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CreateCustomerDto } from "./dto/create-customer.dto.js";
import { CustomersService } from "./customers.service.js";
import { AccessGuard, RoleGuard, Roles } from "../auth/auth.js";

@ApiTags("customers")
@ApiBearerAuth()
@UseGuards(AccessGuard, RoleGuard)
@Roles("ADMIN", "PROMOTER", "CLERK")
@Controller("customers")
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @ApiOperation({ summary: "Lista clientes registrados" })
  list() {
    return this.customers.list();
  }

  @Post()
  @ApiOperation({ summary: "Registra un cliente" })
  @ApiCreatedResponse({ description: "Cliente registrado" })
  create(@Body() input: CreateCustomerDto) {
    return this.customers.create(input);
  }
}
