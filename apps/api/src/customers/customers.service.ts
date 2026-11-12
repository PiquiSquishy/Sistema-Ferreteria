import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service.js";
import { CreateCustomerDto } from "./dto/create-customer.dto.js";

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.customer.findMany({ orderBy: { name: "asc" } });
  }

  create(input: CreateCustomerDto) {
    return this.prisma.customer.create({
      data: {
        name: input.name.trim(),
        phone: input.phone.trim(),
        address: input.address.trim(),
        taxId: input.taxId?.trim() || null,
      },
    });
  }
}
