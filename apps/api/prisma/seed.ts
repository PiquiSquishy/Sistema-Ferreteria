import "dotenv/config";
import { randomBytes, scryptSync } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Define DATABASE_URL antes de ejecutar el seed.");
const username = process.env.ADMIN_USERNAME?.trim().toLowerCase();
const displayName = process.env.ADMIN_DISPLAY_NAME?.trim() || "Administrador";
const password = process.env.ADMIN_PASSWORD ?? "";
if (!username || password.length < 12 || password === "change-this-to-a-strong-password") throw new Error("Define ADMIN_USERNAME y un ADMIN_PASSWORD propio de al menos 12 caracteres antes de crear el usuario administrador.");
const salt = randomBytes(16).toString("hex");
const passwordHash = `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

try {
  await prisma.user.upsert({ where: { username }, create: { username, displayName, passwordHash, role: "ADMIN" }, update: { displayName, passwordHash, role: "ADMIN", active: true } });
  console.log(`Administrador de desarrollo listo: ${username}`);
} finally { await prisma.$disconnect(); }
