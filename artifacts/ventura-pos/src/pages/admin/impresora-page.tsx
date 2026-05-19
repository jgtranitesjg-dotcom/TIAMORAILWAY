import { useState, useCallback } from "react";
import { Navigation } from "@/components/navigation";
import {
  useGetImpresoraConfig,
  useSetImpresoraConfig,
  useGetImpresoraLogs,
  useImprimirPrueba,
  useLimpiarImpresoraLogs,
  getGetImpresoraConfigQueryKey,
  getGetImpresoraLogsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Printer, CheckCircle2, XCircle, Trash2, RefreshCw, Settings,
  FileText, Usb, Wifi, Globe, Zap, AlertTriangle, PlugZap
} from "lucide-react";
import { useEscPosPrinter, buildEscPosTicket } from "@/hooks/use-escpos-printer";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

export default function ImpresoraPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: config } = useGetImpresoraConfig({
    query: { queryKey: getGetImpresoraConfigQueryKey() },
  });
  const { data: logs } = useGetImpresoraLogs({
    query: { queryKey: getGetImpresoraLogsQueryKey(), refetchInterval: 8000 },
  });

  const configMutation = useSetImpresoraConfig();
  const pruebaMutation = useImprimirPrueba();
  const limpiarMutation = useLimpiarImpresoraLogs();

  const [modo, setModo] = useState<"simulado" | "usb" | "red">("simulado");
  const [ip, setIp] = useState("");
  const [puerto, setPuerto] = useState("9100");
  const [ticketPreview, setTicketPreview] = useState<string | null>(null);

  const { state: usbState, connect: connectUsb, disconnect: disconnectUsb, printRaw } = useEscPosPrinter();

  const handleGuardar = async () => {
    try {
      const apiModo = modo === "simulado" ? "simulado" : "real";
      await configMutation.mutateAsync({ data: { modo: apiModo, ip: ip || undefined, puerto: puerto ? parseInt(puerto) : undefined } });
      queryClient.invalidateQueries({ queryKey: getGetImpresoraConfigQueryKey() });
      toast({ title: "Configuración guardada" });
    } catch {
      toast({ title: "Error al guardar", variant: "destructive" });
    }
  };

  const handlePruebaSimulada = async () => {
    try {
      const r = await pruebaMutation.mutateAsync();
      queryClient.invalidateQueries({ queryKey: getGetImpresoraLogsQueryKey() });
      if (r.ticket) setTicketPreview(r.ticket);
      toast({ title: r.ok ? "Prueba completada" : "Error", description: r.mensaje ?? r.error ?? "", variant: r.ok ? "default" : "destructive" });
    } catch {
      toast({ title: "Error en prueba", variant: "destructive" });
    }
  };

  const handlePruebaUsb = useCallback(async () => {
    if (!usbState.isConnected) {
      toast({ title: "Impresora no conectada", description: "Conecta la impresora USB primero", variant: "destructive" });
      return;
    }
    try {
      const bytes = buildEscPosTicket({
        mesa: 1,
        pedidoId: 999,
        items: [
          { nombre: "Tiamo Burger", cantidad: 2, precio: 34000 },
          { nombre: "Coca-Cola Pet 400", cantidad: 2, precio: 5000 },
        ],
        subtotal: 78000,
        propina: 0,
        total: 78000,
        metodoPago: "efectivo",
        efectivoPagado: 100000,
        cambio: 22000,
        mesero: "Mesero Demo",
        fecha: new Date(),
      });
      await printRaw(bytes);
      toast({ title: "Ticket enviado a impresora USB", description: usbState.deviceName ?? "" });
    } catch (e: any) {
      toast({ title: "Error al imprimir", description: e.message, variant: "destructive" });
    }
  }, [usbState, printRaw, toast]);

  const handleLimpiar = async () => {
    await limpiarMutation.mutateAsync();
    queryClient.invalidateQueries({ queryKey: getGetImpresoraLogsQueryKey() });
    toast({ title: "Logs limpiados" });
  };

  const MODO_OPTIONS = [
    { id: "simulado", label: "Simulado", icon: FileText, desc: "Guarda tickets en logs internos, sin impresión física" },
    { id: "usb", label: "USB Directo", icon: Usb, desc: "Conecta directamente via Web USB (Chrome/Edge)" },
    { id: "red", label: "Red / IP", icon: Globe, desc: "Impresora con IP en la misma red (Ethernet/WiFi)" },
  ] as const;

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-white pb-20 md:pb-0">
      <Navigation />

      <main className="p-4 md:p-8 max-w-screen-xl mx-auto w-full">
        <div className="mb-8">
          <h1 className="text-3xl font-black text-white tracking-tight font-display">Impresora</h1>
          <p className="text-zinc-500 text-sm mt-1">Configura y prueba la impresora térmica JAL-P58 (58mm)</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          {/* Modo selector */}
          <div className="rounded-2xl border border-white/5 p-6 space-y-5" style={{ background: "rgba(255,255,255,0.02)" }}>
            <div className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-red-500" />
              <span className="font-bold text-sm">Modo de Conexión</span>
            </div>

            <div className="space-y-2">
              {MODO_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = modo === opt.id;
                return (
                  <button
                    key={opt.id}
                    onClick={() => setModo(opt.id)}
                    className={`w-full text-left px-4 py-3 rounded-xl border transition-all duration-150 ${
                      active ? "border-red-500/40 bg-red-500/8" : "border-white/5 bg-white/2 hover:border-white/10"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${active ? "bg-red-500/20" : "bg-white/5"}`}>
                        <Icon className={`w-4 h-4 ${active ? "text-red-400" : "text-zinc-500"}`} />
                      </div>
                      <div>
                        <div className={`text-sm font-bold ${active ? "text-white" : "text-zinc-400"}`}>{opt.label}</div>
                        <div className="text-xs text-zinc-600">{opt.desc}</div>
                      </div>
                      {active && <div className="ml-auto w-2 h-2 rounded-full bg-red-500" />}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* USB Status */}
            {modo === "usb" && (
              <div className="p-4 rounded-xl border space-y-3" style={{ background: usbState.isConnected ? "rgba(16,185,129,0.05)" : "rgba(255,255,255,0.03)", borderColor: usbState.isConnected ? "rgba(16,185,129,0.2)" : "rgba(255,255,255,0.05)" }}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className={`w-2 h-2 rounded-full ${usbState.isConnected ? "bg-emerald-500 animate-pulse" : "bg-zinc-600"}`} />
                    <span className="text-sm font-bold text-white">{usbState.isConnected ? usbState.deviceName : "Sin conexión"}</span>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={usbState.isConnected ? disconnectUsb : connectUsb}
                    disabled={usbState.isConnecting}
                    className={`text-xs font-bold border ${usbState.isConnected ? "border-red-500/30 text-red-400 hover:bg-red-500/10" : "border-white/10 text-zinc-400 hover:text-white"}`}
                  >
                    {usbState.isConnecting ? (
                      <div className="w-3 h-3 animate-spin rounded-full border border-white/30 border-t-white mr-1" />
                    ) : (
                      <PlugZap className="w-3 h-3 mr-1" />
                    )}
                    {usbState.isConnected ? "Desconectar" : "Conectar USB"}
                  </Button>
                </div>
                {usbState.error && (
                  <div className="flex items-center gap-2 text-amber-400 text-xs">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    {usbState.error}
                  </div>
                )}
                {!usbState.isConnected && !usbState.error && (
                  <p className="text-xs text-zinc-600">Haz clic en "Conectar USB" y selecciona la impresora JAL-P58 de la lista. Requiere Chrome o Edge.</p>
                )}
              </div>
            )}

            {/* Red / IP config */}
            {modo === "red" && (
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-zinc-500 uppercase tracking-wider block mb-1.5">IP de la impresora</label>
                  <Input value={ip} onChange={(e) => setIp(e.target.value)} placeholder="192.168.1.100" className="bg-white/5 border-white/10 text-white" />
                </div>
                <div>
                  <label className="text-xs font-bold text-zinc-500 uppercase tracking-wider block mb-1.5">Puerto</label>
                  <Input value={puerto} onChange={(e) => setPuerto(e.target.value)} placeholder="9100" className="bg-white/5 border-white/10 text-white" />
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <Button onClick={handleGuardar} disabled={configMutation.isPending} className="flex-1 font-bold text-sm" style={{ background: "linear-gradient(135deg,#FF2D2D,#CC0000)" }}>
                Guardar Config
              </Button>
              <Button
                onClick={modo === "usb" ? handlePruebaUsb : handlePruebaSimulada}
                disabled={pruebaMutation.isPending || (modo === "usb" && !usbState.isConnected)}
                variant="outline"
                className="flex-1 border-white/10 font-bold hover:bg-white/5 text-white text-sm gap-2"
              >
                <Zap className="w-3.5 h-3.5" />
                Imprimir Prueba
              </Button>
            </div>
          </div>

          {/* Ticket preview */}
          <div className="rounded-2xl border border-white/5 p-6" style={{ background: "rgba(255,255,255,0.02)" }}>
            <div className="flex items-center gap-2 mb-4">
              <FileText className="w-4 h-4 text-blue-400" />
              <span className="font-bold text-sm">Vista Previa del Ticket</span>
              <span className="ml-auto text-xs text-zinc-600">58mm · ESC/POS</span>
            </div>
            {ticketPreview ? (
              <div className="bg-white rounded-xl p-4 overflow-auto max-h-80 shadow-inner">
                <pre className="text-black font-mono text-[11px] whitespace-pre leading-tight">{ticketPreview}</pre>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <div className="w-14 h-14 rounded-2xl bg-white/3 flex items-center justify-center mb-3 border border-white/5">
                  <Printer className="w-7 h-7 text-zinc-700" />
                </div>
                <p className="text-zinc-600 text-sm">Presiona "Imprimir Prueba"</p>
                <p className="text-zinc-700 text-xs mt-1">para ver el formato del ticket</p>
              </div>
            )}

            {/* Printer info */}
            <div className="mt-4 p-3 rounded-xl bg-white/2 border border-white/5 space-y-1.5">
              <div className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Impresora detectada</div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-600">Modelo</span>
                <span className="text-white font-medium">JAL-P58 (58mm USB)</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-600">Protocolo</span>
                <span className="text-white font-medium">ESC/POS</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-600">Conexión</span>
                <span className="text-white font-medium">USB Tipo B → A</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-600">Estado</span>
                <span className={`font-bold ${usbState.isConnected ? "text-emerald-400" : config?.modo === "simulado" ? "text-blue-400" : "text-zinc-500"}`}>
                  {usbState.isConnected ? "Conectada (USB)" : config?.modo === "simulado" ? "Simulando" : "Desconectada"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Logs */}
        <div className="rounded-2xl border border-white/5 overflow-hidden" style={{ background: "rgba(255,255,255,0.02)" }}>
          <div className="px-5 py-4 flex items-center justify-between border-b border-white/5">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-zinc-500" />
              <span className="font-bold text-sm">Historial de impresiones</span>
              <span className="text-xs text-zinc-600 ml-1">({logs?.length ?? 0})</span>
            </div>
            <div className="flex gap-2">
              <button onClick={() => queryClient.invalidateQueries({ queryKey: getGetImpresoraLogsQueryKey() })} className="p-2 rounded-lg hover:bg-white/5 text-zinc-500 hover:text-white transition-colors">
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <button onClick={handleLimpiar} className="p-2 rounded-lg hover:bg-white/5 text-zinc-500 hover:text-red-400 transition-colors">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="divide-y divide-white/5 max-h-72 overflow-y-auto">
            {(logs ?? []).map((log: any, i: number) => (
              <div key={i} className="px-5 py-3 flex items-start gap-3 hover:bg-white/2 transition-colors">
                {log.exito
                  ? <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  : <XCircle className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="text-xs font-bold text-white capitalize">{log.tipo}</span>
                    <span className="text-[10px] text-zinc-600">{new Date(log.ts).toLocaleString("es-CO")}</span>
                    <span className={`ml-auto text-[10px] font-bold ${log.exito ? "text-emerald-500" : "text-red-500"}`}>
                      {log.exito ? "OK" : "ERROR"}
                    </span>
                  </div>
                  <pre className="text-[10px] text-zinc-500 truncate font-mono">{log.contenido.substring(0, 100)}…</pre>
                </div>
              </div>
            ))}
            {!logs?.length && (
              <div className="py-10 text-center text-zinc-700 text-sm">Sin registros de impresión</div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
