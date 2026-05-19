import { Router, type IRouter } from "express";
import { requireAuth, requireRol } from "../middlewares/auth";

const router: IRouter = Router();

interface ConfigImpresora {
  modo: "simulado" | "real";
  ip?: string;
  puerto?: number;
}

let config: ConfigImpresora = { modo: "simulado" };

const logs: Array<{ ts: string; tipo: string; contenido: string; exito: boolean }> = [];
const MAX_LOGS = 50;

function agregarLog(tipo: string, contenido: string, exito: boolean) {
  logs.unshift({ ts: new Date().toISOString(), tipo, contenido, exito });
  if (logs.length > MAX_LOGS) logs.pop();
}

router.get("/impresora/config", requireAuth, requireRol("admin"), (req, res) => {
  res.json(config);
});

router.post("/impresora/config", requireAuth, requireRol("admin"), (req, res) => {
  const { modo, ip, puerto } = req.body;
  if (!["simulado", "real"].includes(modo)) {
    res.status(400).json({ error: "Modo inválido. Use 'simulado' o 'real'" });
    return;
  }
  config = { modo, ip, puerto };
  res.json({ ok: true, config });
});

router.post("/impresora/imprimir", requireAuth, async (req, res) => {
  const { ticket, tipo = "pedido" } = req.body;
  if (!ticket || typeof ticket !== "string") {
    res.status(400).json({ error: "Ticket inválido" });
    return;
  }

  if (config.modo === "simulado") {
    req.log.info({ ticket: ticket.substring(0, 200) }, "IMPRESORA SIMULADA");
    agregarLog(tipo, ticket, true);
    res.json({ ok: true, modo: "simulado", mensaje: "Ticket registrado en modo simulado" });
    return;
  }

  agregarLog(tipo, ticket, false);
  res.status(501).json({ ok: false, error: "Modo real no implementado. Configure la IP de la impresora." });
});

router.post("/impresora/prueba", requireAuth, requireRol("admin"), (req, res) => {
  const ticketPrueba = `
================================
         TIAMO BURGER
      Sistema POS — v3.0
================================
         TICKET DE PRUEBA
--------------------------------
Fecha: ${new Date().toLocaleString("es-CO")}
--------------------------------
2x Tiamo Classic         $36.000
1x Coca-Cola             $5.000
1x Papas Fritas          $9.000
--------------------------------
TOTAL:                  $50.000
Efectivo:               $50.000
Cambio:                     $0
================================
     ¡Gracias por su visita!
================================
`;

  if (config.modo === "simulado") {
    req.log.info("PRUEBA DE IMPRESIÓN SIMULADA");
    agregarLog("prueba", ticketPrueba, true);
    res.json({ ok: true, modo: "simulado", ticket: ticketPrueba });
    return;
  }

  agregarLog("prueba", ticketPrueba, false);
  res.status(501).json({ ok: false, error: "Modo real no implementado" });
});

router.get("/impresora/logs", requireAuth, requireRol("admin"), (req, res) => {
  res.json(logs);
});

router.delete("/impresora/logs", requireAuth, requireRol("admin"), (req, res) => {
  logs.length = 0;
  res.json({ ok: true });
});

export default router;
