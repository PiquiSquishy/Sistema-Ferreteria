import { Body, Controller, Get, Post } from "@nestjs/common";
import { ApiCreatedResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CreateCustomerDto } from "./dto/create-customer.dto.js";
import { CustomersService } from "./customers.service.js";

@ApiTags("customers")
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
