"use client";

import { useEffect, useState, type FormEvent } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { AccionesModal, Modal } from "@/components/modal";
import { CLASE_CAMPO, Field } from "@/components/ui/field";
import { InputMonto } from "@/components/ui/input-monto";
import { formatearBs, formatearMontoInput, parsearMonto } from "@/lib/format";
import {
  CATEGORIA_GASTO_LABEL,
  ESTADO_GASTO_LABEL,
  type CategoriaGasto,
  type EstadoGasto,
  type Gasto,
  type Insumo,
} from "@/lib/types";

const CATEGORIAS = Object.keys(CATEGORIA_GASTO_LABEL) as CategoriaGasto[];
const ESTADOS = Object.keys(ESTADO_GASTO_LABEL) as EstadoGasto[];
const hoy = (): string => new Date().toLocaleDateString("en-CA");

export function GastoForm({
  campanaId,
  gasto,
  onClose,
  onSaved,
}: {
  campanaId: string;
  gasto: Gasto | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  // Un gasto de insumo del catalogo no admite editar monto ni categoria.
  const montoBloqueado = gasto?.insumoId != null;

  const [categoria, setCategoria] = useState<CategoriaGasto>(
    gasto?.categoria ?? "OTROS",
  );
  const [descripcion, setDescripcion] = useState(gasto?.descripcion ?? "");
  const [fecha, setFecha] = useState(gasto?.fecha.slice(0, 10) ?? hoy());
  const [monto, setMonto] = useState(gasto ? formatearMontoInput(gasto.monto) : "");
  const [estado, setEstado] = useState<EstadoGasto>(gasto?.estado ?? "PAGADO");
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [insumoId, setInsumoId] = useState("");
  const [cantidad, setCantidad] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (gasto) return;
    let cancelado = false;
    api
      .get<Insumo[]>("/insumos", { params: { soloActivos: true } })
      .then((res) => {
        if (!cancelado) setInsumos(res.data);
      })
      .catch(() => {
        if (!cancelado) setInsumos([]);
      });
    return () => {
      cancelado = true;
    };
  }, [gasto]);

  const esCreacionInsumos = !gasto && categoria === "INSUMOS";
  const usaCatalogo = esCreacionInsumos && insumoId !== "";
  const insumoSeleccionado = usaCatalogo
    ? insumos.find((item) => item.id === insumoId) ?? null
    : null;
  const cantidadNum = parsearMonto(cantidad);
  const totalEstimado =
    insumoSeleccionado &&
    insumoSeleccionado.precioVigente !== null &&
    cantidadNum !== null &&
    cantidadNum > 0
      ? Math.round(cantidadNum * insumoSeleccionado.precioVigente * 100) / 100
      : null;

  function alCambiarCategoria(nuevaCategoria: CategoriaGasto) {
    setCategoria(nuevaCategoria);
    if (nuevaCategoria !== "INSUMOS") {
      setInsumoId("");
      setCantidad("");
    }
  }

  function alCambiarInsumo(nuevoInsumoId: string) {
    const anterior = insumos.find((i) => i.id === insumoId);
    const elegido = insumos.find((i) => i.id === nuevoInsumoId);
    setInsumoId(nuevoInsumoId);
    if (elegido && (descripcion.trim() === "" || descripcion.trim() === anterior?.nombre)) {
      setDescripcion(elegido.nombre);
    } else if (!nuevoInsumoId && anterior && descripcion.trim() === anterior.nombre) {
      setDescripcion("");
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    let montoNum: number | null = null;
    if (usaCatalogo) {
      if (cantidadNum === null || cantidadNum <= 0) {
        setError("Ingresa una cantidad válida mayor a 0.");
        return;
      }
    } else if (!montoBloqueado) {
      montoNum = parsearMonto(monto);
      if (montoNum === null || montoNum <= 0) {
        setError("Ingresa un monto válido mayor a 0.");
        return;
      }
    }
    setGuardando(true);
    try {
      if (gasto) {
        await api.patch(`/gastos/${gasto.id}`, {
          descripcion,
          fecha,
          estado,
          ...(montoBloqueado
            ? {}
            : { categoria, monto: Math.round((montoNum ?? 0) * 100) / 100 }),
        });
      } else if (usaCatalogo) {
        await api.post("/gastos", {
          campanaId,
          categoria,
          descripcion,
          fecha,
          estado,
          insumoId,
          cantidad: cantidadNum ?? 0,
        });
      } else {
        await api.post("/gastos", {
          campanaId,
          categoria,
          descripcion,
          fecha,
          estado,
          monto: Math.round((montoNum ?? 0) * 100) / 100,
        });
      }
      onSaved();
    } catch (err) {
      setError(apiErrorMessage(err, "No se pudo guardar el gasto"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal titulo={gasto ? "Editar gasto" : "Registrar gasto"} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        {montoBloqueado && (
          <p className="rounded-control bg-atencion-fondo px-3 py-2 text-sm text-atencion-texto">
            Este gasto proviene de un insumo del catálogo: el monto y la
            categoría no se editan. Anúlalo y registra uno nuevo si es necesario.
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field etiqueta="Categoría">
            {(props) => (
              <select
                {...props}
                value={categoria}
                disabled={montoBloqueado}
                onChange={(e) => alCambiarCategoria(e.target.value as CategoriaGasto)}
                className={`${CLASE_CAMPO} disabled:bg-fondo`}
              >
                {CATEGORIAS.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORIA_GASTO_LABEL[c]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field etiqueta="Estado">
            {(props) => (
              <select
                {...props}
                value={estado}
                onChange={(e) => setEstado(e.target.value as EstadoGasto)}
                className={CLASE_CAMPO}
              >
                {ESTADOS.map((s) => (
                  <option key={s} value={s}>
                    {ESTADO_GASTO_LABEL[s]}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>

        {esCreacionInsumos && (
          <Field etiqueta="Insumo del catálogo" opcional>
            {(props) => (
              <select
                {...props}
                value={insumoId}
                onChange={(e) => alCambiarInsumo(e.target.value)}
                className={CLASE_CAMPO}
              >
                <option value="">Monto manual (sin catálogo)</option>
                {insumos.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.nombre} ({item.unidad}) ·{" "}
                    {item.precioVigente !== null
                      ? `${formatearBs(item.precioVigente)}/${item.unidad}`
                      : "Sin precio vigente"}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}

        <Field etiqueta="Descripción">
          {(props) => (
            <input
              {...props}
              required
              minLength={3}
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              className={CLASE_CAMPO}
            />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field etiqueta="Fecha">
            {(props) => (
              <input
                {...props}
                required
                type="date"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className={CLASE_CAMPO}
              />
            )}
          </Field>
          {usaCatalogo ? (
            <Field etiqueta={`Cantidad (${insumoSeleccionado?.unidad ?? "unidad"})`}>
              {(props) => (
                <input
                  {...props}
                  required
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Ej. 500"
                  value={cantidad}
                  onChange={(e) => {
                    if (/^[0-9.,\s]*$/.test(e.target.value)) {
                      setCantidad(e.target.value);
                    }
                  }}
                  className={CLASE_CAMPO}
                />
              )}
            </Field>
          ) : (
            <Field etiqueta="Monto (Bs)">
              {(props) => (
                <InputMonto
                  {...props}
                  required
                  placeholder="Ej. 250,00"
                  value={monto}
                  disabled={montoBloqueado}
                  onValueChange={setMonto}
                  className={`${CLASE_CAMPO} disabled:bg-fondo`}
                />
              )}
            </Field>
          )}
        </div>

        {usaCatalogo && (
          <div className="rounded-control border border-marca/40 bg-marca-suave px-3.5 py-2.5 text-sm text-tinta">
            {totalEstimado !== null ? (
              <p className="font-semibold">
                Total estimado (tarifa actual):{" "}
                <span className="text-marca">{formatearBs(totalEstimado)}</span>
              </p>
            ) : (
              <p className="font-medium">
                {insumoSeleccionado?.precioVigente === null
                  ? "Este insumo no tiene precio vigente hoy; si tiene tarifa histórica en la fecha elegida, la API la aplicará."
                  : "Ingresa la cantidad para calcular el total estimado."}
              </p>
            )}
            <p className="mt-0.5 text-xs text-tinta-suave">
              Al guardar, la API aplica el precio unitario vigente a la fecha del gasto.
            </p>
          </div>
        )}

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
