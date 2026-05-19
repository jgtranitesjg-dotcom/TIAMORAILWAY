import bcrypt from "bcryptjs";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { eq } from "drizzle-orm";
import { usuariosTable } from "./schema/usuarios";

const { Pool } = pg;

async function seedUsuarios() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool);

  const usuarios = [
    // ===== Super Admin Producción (Owner) =====
    {
      nombre: "Carlos Tiamo",
      usuario: "carlos.tiamo",
      contrasena: "Tiamo2026!",
      rol: "admin" as const,
    },
    // ===== Demo users =====
    {
      nombre: "Administrador Demo",
      usuario: "admin",
      contrasena: "admin123",
      rol: "admin" as const,
    },
    {
      nombre: "Carlos Mesa",
      usuario: "mesero1",
      contrasena: "mesa123",
      rol: "mesero" as const,
    },
    {
      nombre: "Laura Torres",
      usuario: "mesero2",
      contrasena: "mesa456",
      rol: "mesero" as const,
    },
    {
      nombre: "Miguel Cocina",
      usuario: "cocinero1",
      contrasena: "cocina123",
      rol: "cocinero" as const,
    },
    {
      nombre: "Ana Caja",
      usuario: "cajero1",
      contrasena: "admin123",
      rol: "caja" as const,
    },
  ];

  console.log("Seeding usuarios...");

  for (const u of usuarios) {
    const existentes = await db
      .select({ id: usuariosTable.id })
      .from(usuariosTable)
      .where(eq(usuariosTable.usuario, u.usuario));

    if (existentes.length > 0) {
      console.log(`  ✓ Usuario '${u.usuario}' ya existe, omitiendo`);
      continue;
    }

    const hash = await bcrypt.hash(u.contrasena, 10);
    await db.insert(usuariosTable).values({
      nombre: u.nombre,
      usuario: u.usuario,
      contrasenaHash: hash,
      rol: u.rol,
      activo: true,
    });
    console.log(`  ✓ Usuario '${u.usuario}' creado (${u.rol})`);
  }

  console.log("Done.");
  await pool.end();
}

seedUsuarios().catch(console.error);
