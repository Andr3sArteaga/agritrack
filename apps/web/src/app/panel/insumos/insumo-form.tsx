"use client";

import { useState, type FormEvent } from "react";
import { AccionesModal, Modal } from "@/components/modal";
import { CLASE_CAMPO, Field } from "@/components/ui/field";
import { InputMonto } from "@/components/ui/input-monto";
import { api, apiErrorMessage } from "@/lib/api";
import { parsearMonto } from "@/lib/format";
import { TIPO_INSUMO_LABEL, type Insumo, type TipoInsumo } from "@/lib/types";

const TIPOS_INSUMO = Object.keys(TIPO_INSUMO_LABEL) as TipoInsumo[];
const hoy = (): string => new Date().toLocaleDateString("en-CA");

export function InsumoForm({
  insumo,
  onClose,
  onSaved,
}: {
  insumo: Insumo | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [nombre, setNombre] = useState(insumo?.nombre ?? "");
  const [tipo, setTipo] = useState<TipoInsumo>(insumo?.tipo ?? "SEMILLA");
  const [unidad, setUnidad] = useState(insumo?.unidad ?? "kg");
  const [activo, setActivo] = useState(insumo?.activo ?? true);
  const [precioInicial, setPrecioInicial] = useState("");
  const [vigenteDesde, setVigenteDesde] = useState(hoy());
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    let precioValido: number | null = null;
    if (!insumo) {
      precioValido = parsearMonto(precioInicial);
      if (precioValido === null || precioValido <= 0) {
        setError("Ingresa un precio unitario válido mayor a 0.");
        return;
      }
    }
    setGuardando(true);
    try {
      if (insumo) {
        await api.patch(`/insumos/${insumo.id}`, {
          nombre: nombre.trim(),
          tipo,
          unidad: unidad.trim(),
          activo,
        });
      } else {
        await api.post("/insumos", {
          nombre: nombre.trim(),
          tipo,
          unidad: unidad.trim(),
          precioInicial: Math.round((precioValido ?? 0) * 100) / 100,
          vigenteDesde: vigenteDesde || undefined,
        });
      }
      onSaved();
    } catch (err) {
      setError(apiErrorMessage(err, "No se pudo guardar el insumo"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal titulo={insumo ? "Editar insumo" : "Nuevo insumo"} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field etiqueta="Nombre del insumo">
          {(props) => (
            <input
              {...props}
              required
              minLength={2}
              maxLength={120}
              placeholder="Ej. Semilla de soya 6410"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className={CLASE_CAMPO}
            />
          )}
        </Field>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field etiqueta="Tipo">
            {(props) => (
              <select
                {...props}
                value={tipo}
                onChange={(e) => setTipo(e.target.value as TipoInsumo)}
                className={CLASE_CAMPO}
              >
                {TIPOS_INSUMO.map((t) => (
                  <option key={t} value={t}>
                    {TIPO_INSUMO_LABEL[t]}
                  </option>
                ))}
              </select>
            )}
          </Field>

          <Field etiqueta="Unidad de medida">
            {(props) => (
              <input
                {...props}
                required
                minLength={1}
                maxLength={20}
                placeholder="Ej. kg, L, bolsa"
                value={unidad}
                onChange={(e) => setUnidad(e.target.value)}
                className={CLASE_CAMPO}
              />
            )}
          </Field>
        </div>

        {insumo ? (
          <>
            <p className="rounded-control border border-borde bg-fondo-suave px-3 py-2 text-xs text-tinta-suave">
              Los precios no se editan aquí para conservar el historial contable: usa el botón{" "}
              <strong>Historial de precios</strong> para registrar una actualización de tarifa.
            </p>
            <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-tinta">
              <input
                type="checkbox"
                checked={activo}
                onChange={(e) => setActivo(e.target.checked)}
              />
              Insumo activo en el catálogo
            </label>
          </>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field etiqueta="Precio unitario inicial (Bs)">
              {(props) => (
                <InputMonto
                  {...props}
                  required
                  placeholder="Ej. 20,00"
                  value={precioInicial}
                  onValueChange={setPrecioInicial}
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
        )}

        {error && (
          <p role="alert" className="text-sm font-medium text-critico-borde">
            {error}
          </p>
        )}

        <AccionesModal onCancelar={onClose} etiqueta="Guardar insumo" guardando={guardando} />
      </form>
    </Modal>
  );
}
