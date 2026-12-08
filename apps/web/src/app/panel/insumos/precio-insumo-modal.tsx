"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Calendar, Plus } from "lucide-react";
import { Advertencia } from "@/components/estado/advertencia";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui/button";
import { CLASE_CAMPO, Field } from "@/components/ui/field";
import { InputMonto } from "@/components/ui/input-monto";
import { api, apiErrorMessage } from "@/lib/api";
import { formatearBs, formatearFecha, parsearMonto } from "@/lib/format";
import type { Insumo, PrecioInsumo } from "@/lib/types";

const hoy = (): string => new Date().toLocaleDateString("en-CA");

export function PrecioInsumoModal({
  insumo,
  onClose,
  onUpdated,
}: {
  insumo: Insumo;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [precios, setPrecios] = useState<PrecioInsumo[]>([]);
  const [cargando, setCargando] = useState(true);
  const [versionHistorial, setVersionHistorial] = useState(0);
  const [precio, setPrecio] = useState("");
  const [vigenteDesde, setVigenteDesde] = useState(hoy());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelado = false;
    api
      .get<PrecioInsumo[]>(`/insumos/${insumo.id}/precios`)
      .then((res) => {
        if (cancelado) return;
        setPrecios(res.data);
        setError(null);
      })
      .catch((err) => {
        if (!cancelado) {
          setError(apiErrorMessage(err, "No se pudo cargar el historial de precios"));
        }
      })
      .finally(() => {
        if (!cancelado) {
          setCargando(false);
        }
      });
    return () => {
      cancelado = true;
    };
  }, [insumo.id, versionHistorial]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const valorPrecio = parsearMonto(precio);
    if (valorPrecio === null || valorPrecio <= 0) {
      setError("Ingresa un precio válido mayor a 0.");
      return;
    }
    setGuardando(true);
    try {
      await api.post(`/insumos/${insumo.id}/precios`, {
        precio: Math.round(valorPrecio * 100) / 100,
        vigenteDesde: vigenteDesde || undefined,
      });
      setPrecio("");
      setVersionHistorial((v) => v + 1);
      onUpdated();
    } catch (err) {
      setError(apiErrorMessage(err, "No se pudo registrar el nuevo precio"));
    } finally {
      setGuardando(false);
    }
  }

  const hoyIso = hoy();

  return (
    <Modal titulo={`Precios · ${insumo.nombre} (${insumo.unidad})`} ancho="2xl" onClose={onClose}>
      <div className="space-y-5 pb-4">
        <form
          onSubmit={onSubmit}
          className="space-y-3 rounded-tarjeta border border-borde bg-fondo-suave p-4"
        >
          <p className="text-sm font-bold text-tinta">Registrar nuevo precio unitario</p>
          <p className="text-xs text-tinta-suave">
            El historial es de solo agregado: los gastos anteriores conservan el precio vigente a su
            fecha.
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field etiqueta={`Precio por ${insumo.unidad} (Bs)`}>
              {(props) => (
                <InputMonto
                  {...props}
                  required
                  placeholder="Ej. 20,00"
                  value={precio}
                  onValueChange={setPrecio}
                />
              )}
            </Field>

            <Field etiqueta="Vigente desde" opcional>
              {(props) => (
                <input
                  {...props}
                  type="date"
                  value={vigenteDesde}
                  onChange={(e) => setVigenteDesde(e.target.value)}
                  className={CLASE_CAMPO}
                />
              )}
            </Field>
          </div>

          <div className="flex justify-end">
            <Button type="submit" icono={Plus} disabled={guardando || !precio.trim()}>
              {guardando ? "Guardando..." : "Agregar precio"}
            </Button>
          </div>
        </form>

        {error && (
          <Advertencia tipo="CRITICO" titulo="Error" rol="alert">
            {error}
          </Advertencia>
        )}

        <div className="space-y-2.5">
          <h3 className="text-sm font-bold text-tinta">
            Historial registrado ({precios.length})
          </h3>
          {cargando ? (
            <p className="text-sm text-tinta-suave">Cargando historial de precios...</p>
          ) : precios.length === 0 ? (
            <p className="rounded-control border border-dashed border-sindatos-borde bg-fondo-suave p-4 text-sm text-sindatos-texto">
              Este insumo todavía no tiene precios registrados.
            </p>
          ) : (
            <ul className="divide-y divide-borde rounded-tarjeta border border-borde bg-superficie">
              {precios.map((item, indice) => {
                const fechaItem = item.vigenteDesde.slice(0, 10);
                const esFuturo = fechaItem > hoyIso;
                const esVigenteActual =
                  !esFuturo &&
                  precios.findIndex((p) => p.vigenteDesde.slice(0, 10) <= hoyIso) === indice;

                return (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                  >
                    <div className="flex items-center gap-2.5">
                      <Calendar className="h-4 w-4 shrink-0 text-marca" aria-hidden />
                      <div>
                        <p className="font-bold text-tinta">
                          {formatearBs(item.precio)} / {insumo.unidad}
                        </p>
                        <p className="text-xs text-tinta-suave">
                          Vigente desde {formatearFecha(item.vigenteDesde)}
                        </p>
                      </div>
                    </div>

                    {esVigenteActual ? (
                      <span className="rounded-full border border-bien-borde bg-bien-fondo px-2.5 py-0.5 text-xs font-bold text-bien-texto">
                        Vigente hoy
                      </span>
                    ) : esFuturo ? (
                      <span className="rounded-full border border-atencion-borde bg-atencion-fondo px-2.5 py-0.5 text-xs font-bold text-atencion-texto">
                        Programado
                      </span>
                    ) : (
                      <span className="rounded-full border border-borde bg-fondo-suave px-2.5 py-0.5 text-xs font-medium text-tinta-suave">
                        Histórico
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
}
