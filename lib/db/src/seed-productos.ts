import { db, productosTable } from "./index";

const productos = [
  // Burgers
  { nombre: "Tiamo Classic", descripcion: "Carne angus 180g, lechuga, tomate, cebolla caramelizada, salsa especial", precio: 18000, emoji: "🍔", categoria: "burgers", disponible: true, destacado: true, posicion: 1 },
  { nombre: "Double Tiamo", descripcion: "Doble carne angus, doble queso cheddar, bacon crocante, pepinillos", precio: 28000, emoji: "🍔", categoria: "burgers", disponible: true, destacado: true, posicion: 2 },
  { nombre: "Tiamo Crispy", descripcion: "Pechuga de pollo empanizada, coleslaw casero, jalapeños, mayo sriracha", precio: 22000, emoji: "🍗", categoria: "burgers", disponible: true, destacado: false, posicion: 3 },
  { nombre: "Tiamo BBQ Bacon", descripcion: "Carne angus, bacon ahumado, cebolla crispy, salsa BBQ premium", precio: 25000, emoji: "🍖", categoria: "burgers", disponible: true, destacado: true, posicion: 4 },
  { nombre: "Tiamo Veggie", descripcion: "Medallón de vegetales, aguacate, rúcula, tomate cherry, yogurt de hierbas", precio: 20000, emoji: "🥑", categoria: "burgers", disponible: true, destacado: false, posicion: 5 },
  { nombre: "Tiamo Mushroom", descripcion: "Carne angus, champiñones salteados, queso suizo, cebolla morada", precio: 23000, emoji: "🍄", categoria: "burgers", disponible: true, destacado: false, posicion: 6 },

  // Sides
  { nombre: "Papas Clásicas", descripcion: "Papas fritas doradas, sal de mar", precio: 8000, emoji: "🍟", categoria: "sides", disponible: true, destacado: false, posicion: 7 },
  { nombre: "Papas con Queso", descripcion: "Papas fritas con salsa de queso cheddar y jalapeños", precio: 12000, emoji: "🧀", categoria: "sides", disponible: true, destacado: true, posicion: 8 },
  { nombre: "Aros de Cebolla", descripcion: "Aros de cebolla empanizados con salsa ranch", precio: 10000, emoji: "🧅", categoria: "sides", disponible: true, destacado: false, posicion: 9 },
  { nombre: "Nuggets x8", descripcion: "Nuggets de pollo crujiente con salsa BBQ o miel mostaza", precio: 11000, emoji: "🍗", categoria: "sides", disponible: true, destacado: false, posicion: 10 },

  // Bebidas
  { nombre: "Gaseosa 400ml", descripcion: "Cola, Sprite, Fanta a elección", precio: 4000, emoji: "🥤", categoria: "bebidas", disponible: true, destacado: false, posicion: 11 },
  { nombre: "Limonada Natural", descripcion: "Limonada fresca con menta, preparada al momento", precio: 6000, emoji: "🍋", categoria: "bebidas", disponible: true, destacado: true, posicion: 12 },
  { nombre: "Milkshake", descripcion: "Vainilla, chocolate o fresa — preparado con helado artesanal", precio: 12000, emoji: "🥛", categoria: "bebidas", disponible: true, destacado: false, posicion: 13 },
  { nombre: "Cerveza Artesanal", descripcion: "Rubia o roja, selección local", precio: 9000, emoji: "🍺", categoria: "bebidas", disponible: true, destacado: false, posicion: 14 },
  { nombre: "Agua Mineral", descripcion: "Con o sin gas, 600ml", precio: 2500, emoji: "💧", categoria: "bebidas", disponible: true, destacado: false, posicion: 15 },

  // Postres
  { nombre: "Brownie con Helado", descripcion: "Brownie de chocolate caliente con dos bolas de helado de vainilla", precio: 9000, emoji: "🍫", categoria: "postres", disponible: true, destacado: true, posicion: 16 },
  { nombre: "Helado 2 Bolas", descripcion: "Selección de sabores: vainilla, chocolate, fresa", precio: 6000, emoji: "🍦", categoria: "postres", disponible: true, destacado: false, posicion: 17 },
  { nombre: "Cheesecake", descripcion: "Cheesecake NY con coulis de frutos rojos", precio: 10000, emoji: "🍰", categoria: "postres", disponible: true, destacado: false, posicion: 18 },
];

async function seed() {
  console.log("🍔 Seeding productos de TIAMO BURGER...");

  const existing = await db.select().from(productosTable);
  if (existing.length > 0) {
    console.log(`✅ Ya existen ${existing.length} productos en la base de datos. Saltando seed.`);
    process.exit(0);
  }

  await db.insert(productosTable).values(productos);
  console.log(`✅ ${productos.length} productos insertados exitosamente!`);
  process.exit(0);
}

seed().catch((e) => {
  console.error("❌ Error en seed:", e);
  process.exit(1);
});
