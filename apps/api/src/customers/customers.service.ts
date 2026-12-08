import { ConflictException, Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service.js";
import { CreateCustomerDto } from "./dto/create-customer.dto.js";

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.customer.findMany({ orderBy: { name: "asc" } });
  }

  async create(input: CreateCustomerDto) {
    const taxId = input.taxId?.trim() || null;
    if (taxId && await this.prisma.customer.findFirst({ where: { taxId }, select: { id: true } })) throw new ConflictException("Ya existe un cliente con ese NIT.");
    return this.prisma.customer.create({
      data: {
        name: input.name.trim(),
        phone: input.phone.trim(),
        address: input.address.trim(),
        taxId,
      },
    });
  }
}
