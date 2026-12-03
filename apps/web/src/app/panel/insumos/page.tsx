"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  Archive,
  CheckCircle2,
  History,
  Package,
  Pencil,
  Plus,
  Search,
  Tag,
} from "lucide-react";
import { EncabezadoPagina } from "@/components/encabezado-pagina";
import { Advertencia } from "@/components/estado/advertencia";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CLASE_CAMPO } from "@/components/ui/field";
import { StatCard } from "@/components/ui/stat-card";
import { api, apiErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatearBs, formatearFecha } from "@/lib/format";
import { TIPO_INSUMO_LABEL, type Insumo, type TipoInsumo } from "@/lib/types";
import { InsumoForm } from "./insumo-form";
import { PrecioInsumoModal } from "./precio-insumo-modal";

const TIPOS_INSUMO = Object.keys(TIPO_INSUMO_LABEL) as TipoInsumo[];

export default function InsumosPage() {
  const { usuario } = useAuth();
  const router = useRouter();
  const permitido = usuario?.rol === "JEFE" || usuario?.rol === "CONTABILIDAD";

  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [busqueda, setBusqueda] = useState("");
  const [filtroTipo, setFiltroTipo] = useState<TipoInsumo | "">("");
  const [incluirDescontinuados, setIncluirDescontinuados] = useState(true);
  const [cargando, setCargando] = useState(true);
  const [versionDatos, setVersionDatos] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [modalInsumo, setModalInsumo] = useState<{ insumo: Insumo | null } | null>(null);
  const [insumoPrecios, setInsumoPrecios] = useState<Insumo | null>(null);

  useEffect(() => {
    if (usuario?.rol === "OPERATIVO") {
      router.replace("/panel/parcelas");
    }
  }, [usuario, router]);

  useEffect(() => {
    if (!permitido) return;
    let cancelado = false;
    api
      .get<Insumo[]>("/insumos")
      .then((res) => {
        if (cancelado) return;
        setInsumos(res.data);
        setError(null);
      })
      .catch((err) => {
        if (!cancelado) {
          setError(apiErrorMessage(err, "No se pudo cargar el catálogo de insumos"));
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
  }, [permitido, versionDatos]);

  const resumen = useMemo(() => {
    const activos = insumos.filter((i) => i.activo).length;
    const descontinuados = insumos.length - activos;
    const conPrecio = insumos.filter((i) => i.precioVigente !== null).length;
    return {
      total: insumos.length,
      activos,
      descontinuados,
      conPrecio,
    };
  }, [insumos]);

  const insumosFiltrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    return insumos.filter((item) => {
      if (!incluirDescontinuados && !item.activo) return false;
      if (filtroTipo && item.tipo !== filtroTipo) return false;
      if (texto && !item.nombre.toLowerCase().includes(texto)) return false;
      return true;
    });
  }, [insumos, incluirDescontinuados, filtroTipo, busqueda]);

  if (!permitido) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <EncabezadoPagina
          icono={Package}
          titulo="Catálogo de insumos"
          descripcion="Semillas, fertilizantes, agroquímicos y combustibles con su historial de precios en Bs"
        />
        <Button icono={Plus} onClick={() => setModalInsumo({ insumo: null })}>
          Nuevo insumo
        </Button>
      </div>

      {error && (
        <Advertencia tipo="CRITICO" titulo="Error al cargar insumos" rol="alert">
          {error}
        </Advertencia>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icono={Package} etiqueta="Total insumos" valor={resumen.total} />
        <StatCard
          icono={CheckCircle2}
          etiqueta="Activos"
          valor={resumen.activos}
          tono="positivo"
        />
        <StatCard icono={Archive} etiqueta="Descontinuados" valor={resumen.descontinuados} />
        <StatCard
          icono={Tag}
          etiqueta="Con precio vigente"
          valor={resumen.conPrecio}
          nota="Usados para calcular costos"
        />
      </div>

      <Card className="p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-center">
          <div className="relative md:col-span-5">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-suave"
              aria-hidden
            />
            <input
              type="search"
              aria-label="Buscar insumo por nombre"
              placeholder="Buscar insumo..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className={`${CLASE_CAMPO} pl-9`}
            />
          </div>

          <div className="md:col-span-4">
            <select
              aria-label="Filtrar por tipo de insumo"
              value={filtroTipo}
              onChange={(e) => setFiltroTipo(e.target.value as TipoInsumo | "")}
              className={CLASE_CAMPO}
            >
              <option value="">Todos los tipos</option>
              {TIPOS_INSUMO.map((t) => (
                <option key={t} value={t}>
                  {TIPO_INSUMO_LABEL[t]}
                </option>
              ))}
            </select>
          </div>

          <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-tinta md:col-span-3 md:justify-end">
            <input
              type="checkbox"
              checked={incluirDescontinuados}
              onChange={(e) => setIncluirDescontinuados(e.target.checked)}
            />
            Incluir descontinuados
          </label>
        </div>
      </Card>

      {cargando ? (
        <Card className="p-6 text-sm text-tinta-suave">Cargando catálogo de insumos...</Card>
      ) : insumosFiltrados.length === 0 ? (
        <Card className="border-2 border-dashed border-sindatos-borde bg-fondo-suave p-8 text-center">
          <Package className="mx-auto h-9 w-9 text-tinta-suave" aria-hidden />
          <h2 className="mt-3 text-base font-bold text-tinta">
            No se encontraron insumos con ese filtro
          </h2>
          <p className="mt-1 text-sm text-tinta-suave">
            Ajusta los filtros de búsqueda o registra un nuevo insumo con su precio inicial.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {insumosFiltrados.map((item) => {
            const sinPrecio = item.precioVigente === null;
            return (
              <Card
                key={item.id}
                className={`flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between ${
                  !item.activo ? "opacity-80" : ""
                }`}
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-tinta">{item.nombre}</h2>
                    <span className="rounded-full border border-borde bg-fondo-suave px-2.5 py-0.5 text-xs font-semibold text-tinta">
                      {TIPO_INSUMO_LABEL[item.tipo]}
                    </span>
                    <span className="rounded-full border border-borde bg-superficie px-2.5 py-0.5 text-xs font-medium text-tinta-suave">
                      Unidad: {item.unidad}
                    </span>
                    {item.activo ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-bien-borde bg-bien-fondo px-2.5 py-0.5 text-xs font-bold text-bien-texto">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                        Activo
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-sindatos-borde bg-sindatos-fondo px-2.5 py-0.5 text-xs font-bold text-sindatos-texto">
                        <Archive className="h-3.5 w-3.5" aria-hidden />
                        Descontinuado
                      </span>
                    )}
                  </div>

                  {sinPrecio ? (
                    <p className="inline-block rounded-control border border-dashed border-sindatos-borde bg-sindatos-fondo px-2.5 py-1 text-xs font-semibold text-sindatos-texto">
                      Sin precio vigente hoy
                    </p>
                  ) : (
                    <p className="text-sm text-tinta-suave">
                      Precio vigente:{" "}
                      <strong className="font-bold text-tinta">
                        {formatearBs(item.precioVigente)} / {item.unidad}
                      </strong>{" "}
                      · desde {formatearFecha(item.precioVigenteDesde)}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    variante="secundario"
                    icono={History}
                    onClick={() => setInsumoPrecios(item)}
                  >
                    Historial de precios
                  </Button>
                  <Button
                    variante="secundario"
                    icono={Pencil}
                    onClick={() => setModalInsumo({ insumo: item })}
                  >
                    Editar
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {modalInsumo && (
        <InsumoForm
          insumo={modalInsumo.insumo}
          onClose={() => setModalInsumo(null)}
          onSaved={() => {
            setModalInsumo(null);
            setVersionDatos((v) => v + 1);
          }}
        />
      )}

      {insumoPrecios && (
        <PrecioInsumoModal
          insumo={insumoPrecios}
          onClose={() => setInsumoPrecios(null)}
          onUpdated={() => setVersionDatos((v) => v + 1)}
        />
      )}
    </div>
  );
}
