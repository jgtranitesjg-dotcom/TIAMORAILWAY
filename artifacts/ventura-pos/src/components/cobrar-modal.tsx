import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCobrarPedido, getGetPedidosQueryKey, getGetMesasQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { formatPrice } from "@/lib/constants";
import { Banknote, CreditCard, Split, Check, AlertCircle } from "lucide-react";

type MetodoPago = "efectivo" | "transferencia" | "mixto";

interface CobrarModalProps {
  pedido: {
    id: number;
    mesa: number;
    total: number;
    items?: any[];
  } | null;
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const PROPINAS_SUGERIDAS = [
  { label: "Sin propina", valor: 0 },
  { label: "5%", pct: 5 },
  { label: "10%", pct: 10 },
  { label: "15%", pct: 15 },
];

const BILLETES_COMUNES = [1000, 2000, 5000, 10000, 20000, 50000, 100000];

export function CobrarModal({ pedido, open, onClose, onSuccess }: CobrarModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const cobrarMutation = useCobrarPedido();

  const [metodo, setMetodo] = useState<MetodoPago>("efectivo");
  const [propinaPct, setPropinaPct] = useState<number | null>(0);
  const [propinaCustom, setPropinaCustom] = useState("");
  const [efectivoStr, setEfectivoStr] = useState("");
  const [transferenciaStr, setTransferenciaStr] = useState("");
  const [resultado, setResultado] = useState<{ cambio: number } | null>(null);
  const [exito, setExito] = useState(false);

  const total = pedido?.total ?? 0;

  const propina = (() => {
    if (propinaPct !== null) return Math.round(total * propinaPct / 100);
    const v = parseInt(propinaCustom.replace(/\D/g, "") || "0");
    return isNaN(v) ? 0 : v;
  })();

  const totalConPropina = total + propina;

  const efectivo = parseInt(efectivoStr.replace(/\D/g, "") || "0") || 0;
  const transferencia = parseInt(transferenciaStr.replace(/\D/g, "") || "0") || 0;

  const montoPagado = metodo === "efectivo" ? efectivo
    : metodo === "transferencia" ? transferencia
    : efectivo + transferencia;

  const cambio = metodo === "efectivo" ? Math.max(0, efectivo - totalConPropina) : 0;
  const faltante = Math.max(0, totalConPropina - montoPagado);

  useEffect(() => {
    if (!open) {
      setMetodo("efectivo");
      setPropinaPct(0);
      setPropinaCustom("");
      setEfectivoStr("");
      setTransferenciaStr("");
      setResultado(null);
      setExito(false);
    }
  }, [open]);

  const formatInput = (val: string) => {
    const num = val.replace(/\D/g, "");
    return num ? parseInt(num).toLocaleString("es-CO") : "";
  };

  const handleCobrar = async () => {
    if (!pedido) return;
    if (faltante > 0) {
      toast({ title: "Monto insuficiente", description: `Faltan ${formatPrice(faltante)}`, variant: "destructive" });
      return;
    }

    const pagos = metodo === "efectivo"
      ? [{ metodo: "efectivo" as const, monto: Math.min(efectivo, totalConPropina) }]
      : metodo === "transferencia"
      ? [{ metodo: "transferencia" as const, monto: totalConPropina }]
      : [
          ...(efectivo > 0 ? [{ metodo: "efectivo" as const, monto: efectivo }] : []),
          ...(transferencia > 0 ? [{ metodo: "transferencia" as const, monto: transferencia }] : []),
        ];

    try {
      const r = await cobrarMutation.mutateAsync({ id: pedido.id, data: { pagos, propina, nota: `Cobrado en caja` } });
      setResultado({ cambio: r.cambio ?? 0 });
      setExito(true);
      queryClient.invalidateQueries({ queryKey: getGetPedidosQueryKey() });
      queryClient.invalidateQueries({ queryKey: getGetMesasQueryKey() });
      toast({ title: "¡Cobrado con éxito!", description: `Mesa ${pedido.mesa} — ${formatPrice(totalConPropina)}` });
      onSuccess?.();
    } catch (e: any) {
      toast({ title: "Error al cobrar", description: e?.message ?? "Error desconocido", variant: "destructive" });
    }
  };

  if (!pedido) return null;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-lg bg-[#111] border-white/10 text-white p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-0">
          <DialogTitle className="text-xl font-black flex items-center gap-2">
            <Banknote className="w-5 h-5" style={{ color: "#FF2D2D" }} />
            Cobrar — Mesa {pedido.mesa}
          </DialogTitle>
        </DialogHeader>

        {exito ? (
          <div className="flex flex-col items-center justify-center py-10 px-6 gap-4">
            <div className="w-16 h-16 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <Check className="w-8 h-8 text-emerald-400" />
            </div>
            <div className="text-center">
              <div className="text-2xl font-black text-white mb-1">¡Pago registrado!</div>
              <div className="text-zinc-400 text-sm">Mesa {pedido.mesa} liberada</div>
            </div>
            {cambio > 0 && (
              <div className="w-full p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 text-center">
                <div className="text-xs text-emerald-400/70 font-bold uppercase tracking-wider mb-1">Cambio a entregar</div>
                <div className="text-3xl font-black font-mono text-emerald-400">{formatPrice(cambio)}</div>
              </div>
            )}
            <Button className="w-full h-12 font-bold" onClick={onClose} style={{ background: "linear-gradient(135deg,#FF2D2D,#CC0000)" }}>
              Cerrar
            </Button>
          </div>
        ) : (
          <div className="px-6 pb-6 pt-4 space-y-4">
            {/* Total */}
            <div className="flex justify-between items-center py-3 px-4 rounded-xl border border-white/5 bg-white/3">
              <span className="text-zinc-400 font-semibold text-sm">Total pedido</span>
              <span className="text-2xl font-black font-mono text-white">{formatPrice(total)}</span>
            </div>

            {/* Propina */}
            <div>
              <div className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Propina</div>
              <div className="grid grid-cols-4 gap-2 mb-2">
                {PROPINAS_SUGERIDAS.map((p) => (
                  <button
                    key={p.label}
                    onClick={() => { setPropinaPct(p.pct ?? 0); setPropinaCustom(""); }}
                    className={`h-9 rounded-lg text-xs font-bold border transition-all ${
                      propinaPct === (p.pct ?? 0)
                        ? "border-red-500/50 bg-red-500/10 text-red-400"
                        : "border-white/10 bg-white/3 text-zinc-400 hover:border-white/20"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <Input
                placeholder="Monto manual propina"
                value={propinaCustom}
                onChange={(e) => { setPropinaCustom(formatInput(e.target.value)); setPropinaPct(null); }}
                className="bg-white/3 border-white/10 text-white placeholder:text-zinc-600 h-9"
              />
              {propina > 0 && (
                <div className="text-xs text-emerald-400 mt-1.5 font-semibold">Propina: {formatPrice(propina)}</div>
              )}
            </div>

            {/* Método */}
            <div>
              <div className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Forma de pago</div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { key: "efectivo", label: "Efectivo", icon: Banknote },
                  { key: "transferencia", label: "Transferencia", icon: CreditCard },
                  { key: "mixto", label: "Mixto", icon: Split },
                ].map(({ key, label, icon: Icon }) => (
                  <button
                    key={key}
                    onClick={() => setMetodo(key as MetodoPago)}
                    className={`flex flex-col items-center gap-1.5 py-3 rounded-xl border text-xs font-bold transition-all ${
                      metodo === key
                        ? "border-red-500/50 bg-red-500/10 text-red-400"
                        : "border-white/10 bg-white/3 text-zinc-400 hover:border-white/20"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Monto */}
            {(metodo === "efectivo" || metodo === "mixto") && (
              <div>
                <div className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Efectivo recibido</div>
                <Input
                  placeholder="Monto efectivo"
                  value={efectivoStr}
                  onChange={(e) => setEfectivoStr(formatInput(e.target.value))}
                  className="bg-white/3 border-white/10 text-white placeholder:text-zinc-600"
                />
                {metodo === "efectivo" && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {BILLETES_COMUNES.filter((b) => b >= totalConPropina && b <= totalConPropina * 2.5).slice(0, 4).map((b) => (
                      <button
                        key={b}
                        onClick={() => setEfectivoStr(b.toLocaleString("es-CO"))}
                        className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs font-bold text-zinc-300 hover:bg-white/10 transition-colors"
                      >
                        {formatPrice(b)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {(metodo === "transferencia" || metodo === "mixto") && (
              <div>
                <div className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Transferencia</div>
                <Input
                  placeholder="Monto transferencia"
                  value={transferenciaStr}
                  onChange={(e) => setTransferenciaStr(formatInput(e.target.value))}
                  className="bg-white/3 border-white/10 text-white placeholder:text-zinc-600"
                />
              </div>
            )}

            {/* Resumen */}
            <div className="rounded-xl border border-white/5 p-4 space-y-2 bg-white/2">
              <div className="flex justify-between text-sm">
                <span className="text-zinc-500">Subtotal</span>
                <span className="font-mono font-bold">{formatPrice(total)}</span>
              </div>
              {propina > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-zinc-500">Propina</span>
                  <span className="font-mono font-bold text-emerald-400">+{formatPrice(propina)}</span>
                </div>
              )}
              <div className="border-t border-white/5 pt-2 flex justify-between">
                <span className="font-bold text-white">Total a cobrar</span>
                <span className="font-black text-xl font-mono" style={{ color: "#FF2D2D" }}>{formatPrice(totalConPropina)}</span>
              </div>
              {montoPagado > 0 && metodo === "efectivo" && cambio > 0 && (
                <div className="flex justify-between text-sm text-emerald-400 font-bold">
                  <span>Cambio</span>
                  <span className="font-mono">{formatPrice(cambio)}</span>
                </div>
              )}
              {faltante > 0 && montoPagado > 0 && (
                <div className="flex items-center gap-2 text-red-400 text-xs font-bold">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Faltan {formatPrice(faltante)}
                </div>
              )}
            </div>

            <Button
              onClick={handleCobrar}
              disabled={cobrarMutation.isPending || (montoPagado < totalConPropina && (metodo !== "transferencia"))}
              className="w-full h-12 font-black text-base"
              style={{ background: "linear-gradient(135deg,#FF2D2D 0%,#CC0000 100%)" }}
            >
              {cobrarMutation.isPending ? "Procesando..." : `Cobrar ${formatPrice(totalConPropina)}`}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
