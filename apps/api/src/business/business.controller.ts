import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { AccessGuard, CurrentUser, RoleGuard, Roles, type Principal } from "../auth/auth.js";
import { BusinessService } from "./business.service.js";

@ApiTags("operaciones")
@ApiBearerAuth()
@UseGuards(AccessGuard, RoleGuard)
@Roles("ADMIN", "PROMOTER", "CLERK")
@Controller()
export class BusinessController {
  constructor(private readonly business: BusinessService) {}

  @Get("products") products(@Query("search") search?: string) { return this.business.listProducts(search); }
  @Roles("ADMIN", "CLERK")
  @Post("products") createProduct(@Body() body: Record<string, unknown>, @CurrentUser() user: Principal) { return this.business.createProduct(body, user); }
  @Get("suppliers") suppliers(@Query("search") search?: string) { return this.business.listSuppliers(search); }
  @Roles("ADMIN", "CLERK")
  @Post("suppliers") createSupplier(@Body() body: Record<string, unknown>) { return this.business.createSupplier(body); }

  @Get("orders") orders() { return this.business.listOrders(); }
  @Post("orders") createOrder(@Body() body: Record<string, unknown>) { return this.business.createOrder(body); }
  @Get("sales") sales(@CurrentUser() user: Principal, @Query("from") from?: string, @Query("to") to?: string, @Query("customerId") customerId?: string, @Query("responsibleId") responsibleId?: string) { return this.business.listSales({ from, to, customerId, responsibleId }, user); }
  @Get("sales/pending") pendingSales() { return this.business.listPendingSales(); }
  @Post("sales") createSale(@Body() body: Record<string, unknown>, @CurrentUser() user: Principal) { return this.business.createSale(body, user); }
  @Post("sales/:id/payments") payment(@Param("id") id: string, @Body() body: Record<string, unknown>, @CurrentUser() user: Principal) { return this.business.createPayment(id, body, user); }
  @Post("sales/:id/note") salesNote(@Param("id") id: string, @Body() body: Record<string, unknown>) { return this.business.createSalesNote(id, body); }
  @Roles("ADMIN")
  @Get("payments") payments(@Query("customerId") customerId?: string) { return this.business.listPayments(customerId); }

  @Roles("ADMIN", "CLERK")
  @Put("products/:id/stock") adjustStock(@Param("id") id: string, @Body() body: Record<string, unknown>, @CurrentUser() user: Principal) { return this.business.adjustInventory(id, body, user); }
  @Get("inventory/movements") movements(@Query("productId") productId?: string) { return this.business.listMovements(productId); }

  // HU-C03/HU-C04: el Encargado necesita ver los pedidos para vincular y verificar la recepción.
  @Roles("ADMIN", "CLERK")
  @Get("purchase-orders") purchaseOrders(@Query("supplierId") supplierId?: string, @Query("from") from?: string, @Query("to") to?: string) { return this.business.listPurchaseOrders({ supplierId, from, to }); }
  @Roles("ADMIN")
  @Post("purchase-orders") createPurchaseOrder(@Body() body: Record<string, unknown>) { return this.business.createPurchaseOrder(body); }
  @Roles("ADMIN", "CLERK")
  @Post("receipts") createReceipt(@Body() body: Record<string, unknown>, @CurrentUser() user: Principal) { return this.business.createReceipt(body, user); }
  @Roles("ADMIN", "CLERK")
  @Post("receipts/:id/document") purchaseDocument(@Param("id") id: string, @Body() body: Record<string, unknown>) { return this.business.createPurchaseDocument(id, body); }
  @Roles("ADMIN", "CLERK")
  @Get("receipts") receipts(@Query("supplierId") supplierId?: string, @Query("from") from?: string, @Query("to") to?: string) { return this.business.listReceipts({ supplierId, from, to }); }

  @Roles("ADMIN")
  @Get("reports/sales") salesReport(@Query("from") from?: string, @Query("to") to?: string) { return this.business.salesReport({ from, to }); }
  @Roles("ADMIN")
  @Get("reports/inventory") inventoryReport() { return this.business.inventoryReport(); }
}
