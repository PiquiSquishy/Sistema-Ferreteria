import "dotenv/config";

const datasourceUrl = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!datasourceUrl) throw new Error("Define DATABASE_URL o DIRECT_URL para las migraciones.");

export default {
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: datasourceUrl },
};
