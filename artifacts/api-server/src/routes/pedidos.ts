import { Router, type IRouter } from "express";
import { eq, and, gte, sql, desc } from "drizzle-orm";
import { db, pedidosTable, updatePedidoSchema, itemPedidoSchema, mesasTable, cobrarPedidoSchema, configuracionTable } from "@workspace/db";
import { z } from "zod";
import { requireAuth } from "../middlewares/auth";
import { broadcast } from "../lib/broadcast";

const router: IRouter = Router();

const crearPedidoSchema = z.object({
  mesa: z.number().int().min(1),
  items: z.array(itemPedidoSchema).min(1),
  total: z.number().int().min(0),
  notas: z.string().optional(),
  meseroId: z.number().int().optional(),
});

function serializePedido(pedido: any) {
  return {
    ...pedido,
    creadoEn: pedido.creadoEn instanceof Date ? pedido.creadoEn.toISOString() : pedido.creadoEn,
    cobradoEn: pedido.cobradoEn instanceof Date ? pedido.cobradoEn.toISOString() : pedido.cobradoEn,
  };
}

router.get("/pedidos/resumen", requireAuth, async (req, res) => {
  try {
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);

    const [nuevo, preparando, listo, hoyRows] = await Promise.all([
      db.select({ count: sql<number>`cast(count(*) as int)` }).from(pedidosTable).where(eq(pedidosTable.estado, "nuevo")),
      db.select({ count: sql<number>`cast(count(*) as int)` }).from(pedidosTable).where(eq(pedidosTable.estado, "preparando")),
      db.select({ count: sql<number>`cast(count(*) as int)` }).from(pedidosTable).where(eq(pedidosTable.estado, "listo")),
      db.select({ count: sql<number>`cast(count(*) as int)`, ventas: sql<number>`cast(coalesce(sum(total), 0) as int)` })
        .from(pedidosTable)
        .where(gte(pedidosTable.creadoEn, hoy)),
    ]);

    res.json({
      nuevo: nuevo[0]?.count ?? 0,
      preparando: preparando[0]?.count ?? 0,
      listo: listo[0]?.count ?? 0,
      totalHoy: hoyRows[0]?.count ?? 0,
      ventasHoy: hoyRows[0]?.ventas ?? 0,
    });
  } catch (e) {
    req.log.error(e, "Error al obtener resumen");
    res.status(500).json({ error: "Error interno del servidor" });
  }
});

router.get("/pedidos", requireAuth, async (req, res) => {
  try {
    const conditions = [];

    if (req.query.estado) {
      const estadosValidos = ["nuevo", "preparando", "listo", "cobrado", "cancelado"];
      const estados = (req.query.estado as string).split(",").filter((e) => estadosValidos.includes(e));
      if (estados.length === 1) {
        conditions.push(eq(pedidosTable.estado, estados[0] as any));
      }
    }

    if (req.query.mesa) {
      const mesa = parseInt(req.query.mesa as string, 10);
      if (!isNaN(mesa)) {
        conditions.push(eq(pedidosTable.mesa, mesa));
      }
    }

    const limite = req.query.limite ? parseInt(req.query.limite as string, 10) : 100;

    let query = db.select().from(pedidosTable).orderBy(desc(pedidosTable.creadoEn)).limit(limite);
    if (conditions.length > 0) {
      query = db.select().from(pedidosTable).where(and(...conditions)).orderBy(desc(pedidosTable.creadoEn)).limit(limite) as any;
    }

    const pedidos = await query;
    res.json(pedidos.map(serializePedido));
  } catch (e) {
    req.log.error(e, "Error al obtener pedidos");
    res.status(500).json({ error: "Error interno del servidor" });
  }
});

router.post("/pedidos", requireAuth, async (req, res) => {
  const parsed = crearPedidoSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Datos inválidos", detalles: parsed.error.issues });
    return;
  }

  try {
    const usuario = (req as any).usuario;
    const ahora = new Date().toISOString();
    const historialInicial = [{ estado: "nuevo", usuarioId: usuario?.id, usuarioNombre: usuario?.nombre, ts: ahora }];

    const [pedido] = await db
      .insert(pedidosTable)
      .values({
        mesa: parsed.data.mesa,
        items: parsed.data.items,
        total: parsed.data.total,
        notas: parsed.data.notas ?? null,
        meseroId: parsed.data.meseroId ?? null,
        estado: "nuevo",
        metodoPago: "pendiente",
        pagos: [],
        propina: 0,
        historialEstados: historialInicial,
      })
      .returning();

    await db
      .update(mesasTable)
      .set({ estado: "ocupada", actualizadoEn: new Date() })
      .where(eq(mesasTable.numero, parsed.data.mesa));

    const result = serializePedido(pedido);
    broadcast("pedido_nuevo", result);
    broadcast("mesas_actualizadas", {});
    res.status(201).json(result);
  } catch (e) {
    req.log.error(e, "Error al crear pedido");
    res.status(500).json({ error: "Error interno del servidor" });
  }
});

router.get("/pedidos/:id", requireAuth, async (req, res) => {
  const id = parseInt(req.params.id as string, 10);
  if (isNaN(id)) { res.status(400).json({ error: "ID inválido" }); return; }

  try {
    const [pedido] = await db.select().from(pedidosTable).where(eq(pedidosTable.id, id));
    if (!pedido) { res.status(404).json({ error: "Pedido no encontrado" }); return; }
    res.json(serializePedido(pedido));
  } catch (e) {
    req.log.error(e, "Error al obtener pedido");
    res.status(500).json({ error: "Error interno del servidor" });
  }
});

router.patch("/pedidos/:id", requireAuth, async (req, res) => {
  const id = parseInt(req.params.id as string, 10);
  if (isNaN(id)) { res.status(400).json({ error: "ID inválido" }); return; }

  const parsed = updatePedidoSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Datos inválidos" }); return; }

  try {
    const usuario = (req as any).usuario;
    const [pedidoActual] = await db.select().from(pedidosTable).where(eq(pedidosTable.id, id));
    if (!pedidoActual) { res.status(404).json({ error: "Pedido no encontrado" }); return; }

    const historialPrev = Array.isArray(pedidoActual.historialEstados) ? pedidoActual.historialEstados : [];
    const nuevoHistorial = parsed.data.estado ? [
      ...historialPrev,
      { estado: parsed.data.estado, usuarioId: usuario?.id, usuarioNombre: usuario?.nombre, ts: new Date().toISOString(), nota: parsed.data.nota }
    ] : historialPrev;

    const [pedido] = await db
      .update(pedidosTable)
      .set({
        ...(parsed.data.estado ? { estado: parsed.data.estado } : {}),
        ...(parsed.data.notas !== undefined ? { notas: parsed.data.notas } : {}),
        historialEstados: nuevoHistorial,
      })
      .where(eq(pedidosTable.id, id))
      .returning();

    if (!pedido) { res.status(404).json({ error: "Pedido no encontrado" }); return; }

    if (parsed.data.estado === "listo" || parsed.data.estado === "cobrado" || parsed.data.estado === "cancelado") {
      const pedidosActivos = await db
        .select({ count: sql<number>`cast(count(*) as int)` })
        .from(pedidosTable)
        .where(and(
          eq(pedidosTable.mesa, pedido.mesa),
          sql`${pedidosTable.estado} in ('nuevo', 'preparando')`,
        ));

      if ((pedidosActivos[0]?.count ?? 0) === 0) {
        await db.update(mesasTable).set({ estado: "libre", personas: 0, actualizadoEn: new Date() }).where(eq(mesasTable.numero, pedido.mesa));
        broadcast("mesas_actualizadas", {});
      }
    }

    const result = serializePedido(pedido);
    broadcast("pedido_actualizado", result);
    res.json(result);
  } catch (e) {
    req.log.error(e, "Error al actualizar pedido");
    res.status(500).json({ error: "Error interno del servidor" });
  }
});

router.post("/pedidos/:id/cobrar", requireAuth, async (req, res) => {
  const id = parseInt(req.params.id as string, 10);
  if (isNaN(id)) { res.status(400).json({ error: "ID inválido" }); return; }

  const parsed = cobrarPedidoSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Datos de pago inválidos", detalles: parsed.error.issues }); return; }

  try {
    const usuario = (req as any).usuario;
    const [pedidoActual] = await db.select().from(pedidosTable).where(eq(pedidosTable.id, id));
    if (!pedidoActual) { res.status(404).json({ error: "Pedido no encontrado" }); return; }
    if (pedidoActual.estado === "cobrado") { res.status(400).json({ error: "El pedido ya fue cobrado" }); return; }
    if (pedidoActual.estado === "cancelado") { res.status(400).json({ error: "El pedido fue cancelado" }); return; }

    const { pagos, propina = 0, nota } = parsed.data;
    const totalPagado = pagos.reduce((sum, p) => sum + p.monto, 0);
    const totalConPropina = pedidoActual.total + propina;

    if (totalPagado < totalConPropina) {
      res.status(400).json({ error: `Monto insuficiente. Total: ${totalConPropina}, pagado: ${totalPagado}` });
      return;
    }

    const metodoPago = pagos.length === 1 ? pagos[0].metodo : "mixto";

    const historialPrev = Array.isArray(pedidoActual.historialEstados) ? pedidoActual.historialEstados : [];
    const nuevoHistorial = [
      ...historialPrev,
      { estado: "cobrado", usuarioId: usuario?.id, usuarioNombre: usuario?.nombre, ts: new Date().toISOString(), nota: nota ?? `Cobrado: ${pagos.map((p) => `${p.metodo} $${p.monto.toLocaleString("es-CO")}`).join(" + ")}` }
    ];

    const [pedido] = await db.update(pedidosTable).set({
      estado: "cobrado",
      metodoPago: metodoPago as any,
      pagos,
      propina,
      cobradoEn: new Date(),
      cobradoPor: usuario?.id ?? null,
      historialEstados: nuevoHistorial,
    }).where(eq(pedidosTable.id, id)).returning();

    await db.update(mesasTable).set({ estado: "libre", personas: 0, actualizadoEn: new Date() }).where(eq(mesasTable.numero, pedidoActual.mesa));

    const result = serializePedido(pedido);
    broadcast("pedido_actualizado", result);
    broadcast("mesas_actualizadas", {});
    res.json({ ...result, cambio: Math.max(0, totalPagado - totalConPropina) });
  } catch (e) {
    req.log.error(e, "Error al cobrar pedido");
    res.status(500).json({ error: "Error interno del servidor" });
  }
});

router.get("/pedidos/:id/factura", requireAuth, async (req, res) => {
  const id = parseInt(req.params.id as string, 10);
  if (isNaN(id)) { res.status(400).json({ error: "ID inválido" }); return; }
  try {
    const [pedido] = await db.select().from(pedidosTable).where(eq(pedidosTable.id, id));
    if (!pedido) { res.status(404).json({ error: "Pedido no encontrado" }); return; }

    const cfgRows = await db.select().from(configuracionTable).limit(1);
    const cfgRaw = cfgRows[0] ?? {
      nombreNegocio: "TIAMO BURGER", slogan: "La hamburguesa que te enamora", logoUrl: null as string | null,
      ruc: "", direccion: "", telefono: "", email: "", instagram: "", moneda: "COP", mensajeFactura: "¡Gracias por tu visita!",
    };
    const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    const cfg = {
      nombreNegocio: esc(cfgRaw.nombreNegocio), slogan: esc(cfgRaw.slogan), logoUrl: cfgRaw.logoUrl,
      ruc: esc(cfgRaw.ruc), direccion: esc(cfgRaw.direccion), telefono: esc(cfgRaw.telefono),
      email: esc(cfgRaw.email), instagram: esc(cfgRaw.instagram), moneda: cfgRaw.moneda || "COP",
      mensajeFactura: esc(cfgRaw.mensajeFactura),
    };
    const items = Array.isArray(pedido.items) ? (pedido.items as any[]) : [];
    const pagos = Array.isArray(pedido.pagos) ? (pedido.pagos as any[]) : [];
    const fecha = new Date(pedido.creadoEn).toLocaleString("es-CO", { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" });
    const formatCOP = (n: number) => new Intl.NumberFormat("es-CO", { style: "currency", currency: cfg.moneda, minimumFractionDigits: 0 }).format(n);

    const itemsHtml = items.map((item: any) => `
      <tr>
        <td style="padding:8px 4px;border-bottom:1px solid #eee;">${esc(item.emoji ?? "🍔")} ${esc(item.nombre)}</td>
        <td style="padding:8px 4px;border-bottom:1px solid #eee;text-align:center;">${Number(item.cantidad) || 0}</td>
        <td style="padding:8px 4px;border-bottom:1px solid #eee;text-align:right;">${formatCOP(item.precio)}</td>
        <td style="padding:8px 4px;border-bottom:1px solid #eee;text-align:right;">${formatCOP(item.precio * item.cantidad)}</td>
      </tr>
      ${item.observaciones ? `<tr><td colspan="4" style="padding:2px 4px 6px;font-size:11px;color:#888;border-bottom:1px solid #eee;">Obs: ${esc(item.observaciones)}</td></tr>` : ""}
    `).join("");

    const pagosHtml = pagos.length > 0 ? pagos.map((p: any) => `
      <tr>
        <td style="padding:4px;text-align:right;text-transform:capitalize;">${esc(p.metodo)}</td>
        <td style="padding:4px;text-align:right;font-weight:700;">${formatCOP(p.monto)}</td>
      </tr>`).join("") : "";

    const html = `<!DOCTYPE html>
<html lang="es"><head>
  <meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">
  <title>Factura #${pedido.id} — ${cfg.nombreNegocio}</title>
  <style>
    *{margin:0;padding:0;box-sizing:border-box}
    body{font-family:'Courier New',monospace;max-width:380px;margin:0 auto;padding:20px;color:#1a1a1a;background:#fff}
    .header{text-align:center;padding:16px 0 20px;border-bottom:2px dashed #333;margin-bottom:16px}
    .logo{font-size:40px;margin-bottom:4px}.brand{font-size:22px;font-weight:900;letter-spacing:2px;color:#CC0000}
    .tagline{font-size:10px;color:#666;margin-top:2px}.meta{font-size:11px;color:#555;margin:12px 0;line-height:1.7}
    .meta span{font-weight:700;color:#1a1a1a}
    table{width:100%;border-collapse:collapse;margin-bottom:12px;font-size:12px}
    thead th{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;padding:6px 4px;border-bottom:2px solid #333;color:#555}
    .total-row{font-weight:900;font-size:16px}.total-row td{padding:12px 4px 4px;border-top:2px solid #333}
    .footer{text-align:center;margin-top:20px;padding-top:16px;border-top:2px dashed #333}
    .footer p{font-size:10px;color:#888;line-height:1.8}
    .footer .thanks{font-size:14px;font-weight:900;color:#CC0000;margin-bottom:6px}
    @media print{@page{margin:10mm}body{max-width:100%}.no-print{display:none}}
  </style>
</head><body>
  <div class="header">${cfg.logoUrl ? `<img src="${cfg.logoUrl}" alt="logo" style="max-width:80px;max-height:80px;margin:0 auto 6px;display:block;border-radius:8px;" />` : `<div class="logo">🍔</div>`}<div class="brand">${cfg.nombreNegocio}</div>${cfg.slogan ? `<div class="tagline">${cfg.slogan}</div>` : ""}</div>
  <div style="text-align:center;margin-bottom:12px;"><strong style="font-size:18px;">FACTURA # ${String(pedido.id).padStart(4, "0")}</strong></div>
  <div class="meta">
    Mesa: <span>${pedido.mesa}</span><br>
    Estado: <span style="text-transform:uppercase;font-weight:700;">${pedido.estado}</span><br>
    Fecha: <span>${fecha}</span><br>
    ${pedido.notas ? `Notas: <span>${pedido.notas}</span><br>` : ""}
  </div>
  <table><thead><tr>
    <th style="text-align:left;">Producto</th><th style="text-align:center;">Cant</th>
    <th style="text-align:right;">P.Unit</th><th style="text-align:right;">Total</th>
  </tr></thead><tbody>${itemsHtml}</tbody>
  <tfoot>
    <tr class="total-row"><td colspan="3" style="text-align:right;">SUBTOTAL</td><td style="text-align:right;">${formatCOP(pedido.total)}</td></tr>
    ${pedido.propina > 0 ? `<tr><td colspan="3" style="text-align:right;font-size:13px;">Propina</td><td style="text-align:right;font-size:13px;">${formatCOP(pedido.propina)}</td></tr>` : ""}
    ${pedido.propina > 0 ? `<tr class="total-row"><td colspan="3" style="text-align:right;">TOTAL</td><td style="text-align:right;">${formatCOP(pedido.total + pedido.propina)}</td></tr>` : ""}
  </tfoot></table>
  ${pagosHtml ? `<div style="margin-bottom:12px;"><strong style="font-size:10px;text-transform:uppercase;letter-spacing:.5px;color:#555;">Forma de pago</strong><table style="margin-top:4px;">${pagosHtml}</table></div>` : ""}
  <div class="footer">
    <p class="thanks">${cfg.mensajeFactura || "¡Gracias por tu visita!"}</p>
    <p>${cfg.ruc ? `NIT/RUC: ${cfg.ruc}<br>` : ""}${cfg.direccion ? `Dirección: ${cfg.direccion}<br>` : ""}${cfg.telefono ? `Tel: ${cfg.telefono}<br>` : ""}${cfg.email ? `${cfg.email}<br>` : ""}${cfg.instagram ? `IG: @${cfg.instagram.replace(/^@/, "")}` : ""}</p>
    <p style="margin-top:8px;font-size:9px;">${new Date().getFullYear()} ${cfg.nombreNegocio}</p>
  </div>
  <div class="no-print" style="text-align:center;margin-top:24px;">
    <button onclick="window.print()" style="background:#CC0000;color:#fff;border:none;padding:10px 28px;border-radius:8px;font-size:14px;font-weight:700;cursor:pointer;">🖨️ Imprimir / Guardar PDF</button>
  </div>
  <script>if(new URLSearchParams(window.location.search).get('autoprint')==='1')window.onload=()=>window.print();</script>
</body></html>`;

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(html);
  } catch (e) {
    req.log.error(e, "Error al generar factura");
    res.status(500).json({ error: "Error interno del servidor" });
  }
});

router.delete("/pedidos/:id", requireAuth, async (req, res) => {
  const id = parseInt(req.params.id as string, 10);
  if (isNaN(id)) { res.status(400).json({ error: "ID inválido" }); return; }

  try {
    const [pedidoActual] = await db.select().from(pedidosTable).where(eq(pedidosTable.id, id));
    if (!pedidoActual) { res.status(404).json({ error: "Pedido no encontrado" }); return; }

    const usuario = (req as any).usuario;
    const historialPrev = Array.isArray(pedidoActual.historialEstados) ? pedidoActual.historialEstados : [];
    await db.update(pedidosTable).set({
      estado: "cancelado",
      historialEstados: [...historialPrev, { estado: "cancelado", usuarioId: usuario?.id, usuarioNombre: usuario?.nombre, ts: new Date().toISOString() }]
    }).where(eq(pedidosTable.id, id));

    broadcast("pedido_eliminado", { id });
    broadcast("mesas_actualizadas", {});
    res.json({ ok: true });
  } catch (e) {
    req.log.error(e, "Error al cancelar pedido");
    res.status(500).json({ error: "Error interno del servidor" });
  }
});

export default router;
