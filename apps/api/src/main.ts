import "dotenv/config";
import "reflect-metadata";
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module.js";
import { SpanishErrorsFilter, validationExceptionFactory } from "./errors.js";

async function bootstrap() {
  const production = process.env.NODE_ENV === "production";
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.disable("x-powered-by");
  app.useBodyParser("json", { limit: "100kb" });
  app.setGlobalPrefix("api");
  app.enableCors({ origin: (process.env.WEB_ORIGIN ?? "http://localhost:5173").split(",").map((origin) => origin.trim()) });
  app.use((_request: unknown, response: { setHeader: (name: string, value: string) => void }, next: () => void) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    response.setHeader("X-Frame-Options", "DENY");
    if (production) response.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
    next();
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, exceptionFactory: validationExceptionFactory }));
  app.useGlobalFilters(new SpanishErrorsFilter());

  // RNF-12: Swagger solo en desarrollo, salvo que se habilite explícitamente.
  if (!production || process.env.SWAGGER_ENABLED === "true") {
    const swagger = new DocumentBuilder()
      .setTitle("Sistema Ferretería API")
      .setDescription("API del sistema de ventas, compras, inventario y cobranzas")
      .setVersion("0.2.0")
      .addBearerAuth()
      .build();
    SwaggerModule.setup("api/docs", app, SwaggerModule.createDocument(app, swagger));
  }

  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT ?? 3000), production ? "0.0.0.0" : "127.0.0.1");
}

void bootstrap();
