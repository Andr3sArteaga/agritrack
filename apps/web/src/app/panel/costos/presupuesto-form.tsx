"use client";

import { useState, type FormEvent } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { AccionesModal, Modal } from "@/components/modal";
import { CLASE_CAMPO, Field } from "@/components/ui/field";
import { InputMonto } from "@/components/ui/input-monto";
import { formatearMontoInput, parsearMonto } from "@/lib/format";
import type { Presupuesto } from "@/lib/types";

export function PresupuestoForm({
  campanaId,
  presupuesto,
  onClose,
  onSaved,
}: {
  campanaId: string;
  presupuesto: Presupuesto | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [montoTotal, setMontoTotal] = useState(
    presupuesto ? formatearMontoInput(presupuesto.montoTotal) : "",
  );
  const [notas, setNotas] = useState(presupuesto?.notas ?? "");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const total = parsearMonto(montoTotal);
    if (total === null || total <= 0) {
      setError("Ingresa un presupuesto válido mayor a 0.");
      return;
    }
    setGuardando(true);
    try {
      await api.put(`/presupuestos/campana/${campanaId}`, {
        montoTotal: Math.round(total * 100) / 100,
        notas: notas.trim() || undefined,
      });
      onSaved();
    } catch (err) {
      setError(apiErrorMessage(err, "No se pudo guardar el presupuesto"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal
      titulo={presupuesto ? "Cambiar presupuesto" : "Definir presupuesto"}
      onClose={onClose}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Field etiqueta="Presupuesto total (Bs)">
          {(props) => (
            <InputMonto
              {...props}
              required
              placeholder="Ej. 20.000,00"
              value={montoTotal}
              onValueChange={setMontoTotal}
            />
          )}
        </Field>
        <Field etiqueta="Notas" opcional>
          {(props) => (
            <textarea
              {...props}
              rows={2}
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              className={`${CLASE_CAMPO} py-2`}
            />
          )}
        </Field>

        {error && (
          <p role="alert" className="text-sm font-medium text-critico-borde">
            {error}
          </p>
        )}

        <AccionesModal onCancelar={onClose} etiqueta="Guardar" guardando={guardando} />
      </form>
    </Modal>
  );
}
