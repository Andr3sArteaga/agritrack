"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Archive,
  BrainCircuit,
  CheckCircle2,
  ChevronDown,
  FlaskConical,
  RefreshCw,
  Sprout,
  Trees,
} from "lucide-react";
import { EncabezadoPagina } from "@/components/encabezado-pagina";
import { Advertencia } from "@/components/estado/advertencia";
import { EtiquetaDemo } from "@/components/estado/datos-demo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CLASE_CAMPO } from "@/components/ui/field";
import { StatCard } from "@/components/ui/stat-card";
import { api, apiErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatearFechaHora } from "@/lib/format";
import type {
  ConclusionCorte,
  EstadoModeloIa,
  ModeloIaVersion,
} from "@/lib/prediccion";
import type { Cultivo } from "@/lib/types";

const ESTADO_MODELO_UI: Record<
  EstadoModeloIa,
  { etiqueta: string; clases: string; icono: typeof CheckCircle2 }
> = {
  activo: {
    etiqueta: "Oficial",
    clases: "border-bien-borde bg-bien-fondo text-bien-texto",
    icono: CheckCircle2,
  },
  experimental: {
    etiqueta: "Experimental",
    clases: "border-atencion-borde bg-atencion-fondo text-atencion-texto",
    icono: FlaskConical,
  },
  archivado: {
    etiqueta: "Archivado",
    clases: "border-dashed border-sindatos-borde bg-sindatos-fondo text-sindatos-texto",
    icono: Archive,
  },
};

const CONCLUSION_UI: Record<ConclusionCorte, { etiqueta: string; clases: string }> = {
  supera: {
    etiqueta: "Supera línea base",
    clases: "border-bien-borde bg-bien-fondo text-bien-texto",
  },
  no_concluyente: {
    etiqueta: "No concluyente",
    clases: "border-atencion-borde bg-atencion-fondo text-atencion-texto",
  },
  peor: {
    etiqueta: "Peor que línea base",
    clases: "border-critico-borde bg-critico-fondo text-critico-texto",
  },
  sin_linea_base: {
    etiqueta: "Sin línea base",
    clases: "border-dashed border-sindatos-borde bg-sindatos-fondo text-sindatos-texto",
  },
};

function formatoDelta(valor: number | null): string {
  if (valor === null) return "—";
  const signo = valor > 0 ? "+" : "";
  return `${signo}${valor.toFixed(3)} t/ha`;
}

function formatoNumero(valor: number | null, decimales = 3): string {
  if (valor === null || !Number.isFinite(valor)) return "—";
  return valor.toFixed(decimales);
}

export default function ModelosIaPage() {
  const { usuario } = useAuth();
  const esJefe = usuario?.rol === "JEFE";

  const [cultivos, setCultivos] = useState<Cultivo[]>([]);
  const [modelos, setModelos] = useState<ModeloIaVersion[]>([]);
  const [filtroCultivoId, setFiltroCultivoId] = useState("");
  const [cultivoEntrenarId, setCultivoEntrenarId] = useState("");
  const [cargando, setCargando] = useState(esJefe);
  const [versionDatos, setVersionDatos] = useState(0);
  const [entrenando, setEntrenando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tipo: "BIEN" | "ATENCION"; texto: string } | null>(
    null,
  );
  const [cortesAbiertos, setCortesAbiertos] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!esJefe) return;
    let cancelado = false;
    Promise.all([
      api.get<Cultivo[]>("/cultivos"),
      api.get<ModeloIaVersion[]>("/prediccion/modelos"),
    ])
      .then(([cultivosRes, modelosRes]) => {
        if (cancelado) return;
        setCultivos(cultivosRes.data);
        setModelos(modelosRes.data);
        setCultivoEntrenarId((actual) => actual || cultivosRes.data[0]?.id || "");
        setError(null);
      })
      .catch((err) => {
        if (!cancelado) {
          setError(apiErrorMessage(err, "No se pudieron cargar los modelos de predicción"));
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
  }, [esJefe, versionDatos]);

  const cultivoPorId = useMemo(
    () => new Map(cultivos.map((c) => [c.id, c.nombre])),
    [cultivos],
  );

  const modelosFiltrados = useMemo(() => {
    if (!filtroCultivoId) return modelos;
    return modelos.filter((m) => m.cultivoId === filtroCultivoId);
  }, [modelos, filtroCultivoId]);

  const resumen = useMemo(() => {
    const activos = modelosFiltrados.filter((m) => m.estado === "activo").length;
    const experimentales = modelosFiltrados.filter((m) => m.estado === "experimental").length;
    const cultivosUnicos = new Set(modelosFiltrados.map((m) => m.cultivoId)).size;
    return {
      total: modelosFiltrados.length,
      activos,
      experimentales,
      cultivosUnicos,
    };
  }, [modelosFiltrados]);

  const cultivoObjetivo = filtroCultivoId || cultivoEntrenarId;

  async function entrenarAhora() {
    if (!cultivoObjetivo || entrenando) return;
    setEntrenando(true);
    setError(null);
    setAviso(null);
    try {
      const { data } = await api.post<ModeloIaVersion>("/prediccion/entrenar", null, {
        params: { cultivo: cultivoObjetivo },
      });
      const nombreCultivo = cultivoPorId.get(cultivoObjetivo) ?? "cultivo";
      setAviso({
        tipo: data.estado === "activo" ? "BIEN" : "ATENCION",
        texto: `Se entrenó ${nombreCultivo} (${data.version}) con ${data.campanasUsadas.length} campañas · Estado: ${ESTADO_MODELO_UI[data.estado].etiqueta}.`,
      });
      setVersionDatos((v) => v + 1);
    } catch (err) {
      setError(apiErrorMessage(err, "No se pudo entrenar el modelo para este cultivo"));
    } finally {
      setEntrenando(false);
    }
  }

  function alternarCortes(id: string) {
    setCortesAbiertos((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  if (!esJefe) {
    return (
      <div className="space-y-6">
        <EncabezadoPagina
          icono={BrainCircuit}
          titulo="Modelos de predicción (IA)"
          descripcion="Gestión exclusiva del Jefe"
        />
        <Advertencia tipo="ATENCION" titulo="Acceso restringido">
          Solo el usuario con rol Jefe puede consultar métricas internas y entrenar modelos Random Forest.
        </Advertencia>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <EncabezadoPagina
          icono={BrainCircuit}
          titulo="Modelos de predicción (IA)"
          descripcion="Versiones Random Forest por cultivo, evaluación walk-forward frente a la línea base y reentrenamiento manual"
        />

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          {!filtroCultivoId && cultivos.length > 0 && (
            <select
              aria-label="Cultivo a entrenar"
              value={cultivoEntrenarId}
              onChange={(e) => setCultivoEntrenarId(e.target.value)}
              disabled={entrenando}
              className={`${CLASE_CAMPO} sm:w-44`}
            >
              {cultivos.map((cultivo) => (
                <option key={cultivo.id} value={cultivo.id}>
                  {cultivo.nombre}
                </option>
              ))}
            </select>
          )}
          <Button
            icono={RefreshCw}
            disabled={!cultivoObjetivo || entrenando}
            onClick={entrenarAhora}
          >
            {entrenando ? "Entrenando..." : "Entrenar ahora"}
          </Button>
        </div>
      </div>

      {aviso && (
        <Advertencia
          tipo={aviso.tipo}
          titulo={aviso.tipo === "BIEN" ? "Modelo activado" : "Modelo entrenado como experimental"}
          rol="status"
        >
          {aviso.texto}
        </Advertencia>
      )}

      {error && (
        <Advertencia tipo="CRITICO" titulo="No se pudo completar la operación" rol="alert">
          {error}
        </Advertencia>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icono={BrainCircuit}
          etiqueta="Versiones entrenadas"
          valor={resumen.total}
          nota="Historial guardado en PostgreSQL"
        />
        <StatCard
          icono={CheckCircle2}
          etiqueta="Modelos oficiales"
          valor={resumen.activos}
          tono={resumen.activos > 0 ? "positivo" : undefined}
          nota="Superan la línea base con ≥ 3 campañas reales"
        />
        <StatCard
          icono={FlaskConical}
          etiqueta="En experimental"
          valor={resumen.experimentales}
          nota="Se muestran aparte de la línea base"
        />
        <StatCard
          icono={Sprout}
          etiqueta="Cultivos con modelo"
          valor={resumen.cultivosUnicos}
          nota={`De ${cultivos.length} cultivos registrados`}
        />
      </div>

      <Card className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
            <label htmlFor="filtro-cultivo-modelos" className="text-sm font-semibold text-tinta">
              Filtrar por cultivo
            </label>
            <select
              id="filtro-cultivo-modelos"
              value={filtroCultivoId}
              onChange={(e) => setFiltroCultivoId(e.target.value)}
              className={`${CLASE_CAMPO} sm:w-56`}
            >
              <option value="">Todos los cultivos</option>
              {cultivos.map((cultivo) => (
                <option key={cultivo.id} value={cultivo.id}>
                  {cultivo.nombre}
                </option>
              ))}
            </select>
          </div>
          <p className="text-sm text-tinta-suave">
            Mostrando <strong>{modelosFiltrados.length}</strong>{" "}
            {modelosFiltrados.length === 1 ? "versión" : "versiones"}
          </p>
        </div>
      </Card>

      {cargando ? (
        <Card className="p-6 text-sm text-tinta-suave">Cargando versiones de modelos IA...</Card>
      ) : modelosFiltrados.length === 0 ? (
        <Card className="border-2 border-dashed border-sindatos-borde bg-fondo-suave p-8 text-center">
          <BrainCircuit className="mx-auto h-9 w-9 text-tinta-suave" aria-hidden />
          <h2 className="mt-3 text-base font-bold text-tinta">
            Todavía no hay modelos entrenados para este filtro
          </h2>
          <p className="mt-1 text-sm text-tinta-suave">
            Se necesitan al menos 2 campañas con cosecha registrada del cultivo para entrenar y
            validar el modelo Random Forest.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {modelosFiltrados.map((modelo) => {
            const estadoUi = ESTADO_MODELO_UI[modelo.estado];
            const IconoEstado = estadoUi.icono;
            const global = modelo.metricas.varianteA.global;
            const cortes = modelo.metricas.varianteA.cortes;
            const abierto = Boolean(cortesAbiertos[modelo.id]);
            const conclusionUi = global
              ? CONCLUSION_UI[global.conclusion]
              : CONCLUSION_UI.sin_linea_base;

            return (
              <Card key={modelo.id} className="space-y-4 p-5 sm:p-6">
                <div className="flex flex-col gap-3 border-b border-borde pb-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold text-tinta">
                        {cultivoPorId.get(modelo.cultivoId) ?? "Cultivo"} · {modelo.version}
                      </h2>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${estadoUi.clases}`}
                      >
                        <IconoEstado className="h-3.5 w-3.5 shrink-0" aria-hidden />
                        {estadoUi.etiqueta}
                      </span>
                      {modelo.origenDatos === "demo_enmascarado" ? (
                        <EtiquetaDemo />
                      ) : (
                        <span className="rounded-full border border-borde bg-fondo-suave px-2.5 py-0.5 text-xs font-semibold text-tinta">
                          Datos reales
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-tinta-suave">
                      Entrenado el {formatearFechaHora(modelo.fecha)} · Huella{" "}
                      <code className="rounded bg-fondo-suave px-1.5 py-0.5 font-mono text-[11px] text-tinta">
                        {modelo.hashDatos.slice(0, 12)}
                      </code>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-tinta-suave">
                    <span className="inline-flex items-center gap-1 rounded-control border border-borde bg-fondo-suave px-2.5 py-1 font-medium text-tinta">
                      <Trees className="h-3.5 w-3.5 text-marca" aria-hidden />
                      {modelo.metricas.parametros.arboles} árboles · semilla{" "}
                      {modelo.metricas.parametros.semillaModelo}
                    </span>
                  </div>
                </div>

                {global ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-control border border-borde bg-fondo-suave p-3">
                      <p className="text-xs font-medium text-tinta-suave">
                        MAE Modelo vs. Línea base
                      </p>
                      <p className="mt-1 text-base font-bold text-tinta">
                        {global.maeModelo.toFixed(3)} vs. {global.maeLineaBase.toFixed(3)} t/ha
                      </p>
                      <p className="mt-0.5 text-xs text-tinta-suave">
                        ΔMAE: <strong>{formatoDelta(global.diferencia)}</strong>
                      </p>
                    </div>

                    <div className="rounded-control border border-borde bg-fondo-suave p-3">
                      <p className="text-xs font-medium text-tinta-suave">
                        IC Bootstrap 95 % (ΔMAE)
                      </p>
                      <p className="mt-1 text-base font-bold text-tinta">
                        [{global.icDiferencia[0].toFixed(3)}, {global.icDiferencia[1].toFixed(3)}]
                      </p>
                      <p className="mt-0.5 text-xs text-tinta-suave">
                        {modelo.metricas.parametros.repeticionesBootstrap} repeticiones
                      </p>
                    </div>

                    <div className="rounded-control border border-borde bg-fondo-suave p-3">
                      <p className="text-xs font-medium text-tinta-suave">
                        RMSE y R² del modelo
                      </p>
                      <p className="mt-1 text-base font-bold text-tinta">
                        RMSE {global.rmseModelo.toFixed(3)} t/ha
                      </p>
                      <p className="mt-0.5 text-xs text-tinta-suave">
                        Línea base {global.rmseLineaBase.toFixed(3)} · R²{" "}
                        {formatoNumero(global.r2Modelo)}
                      </p>
                    </div>

                    <div className="rounded-control border border-borde bg-fondo-suave p-3">
                      <p className="text-xs font-medium text-tinta-suave">
                        Evaluación global ({global.filas} lotes)
                      </p>
                      <div className="mt-1.5">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${conclusionUi.clases}`}
                        >
                          {conclusionUi.etiqueta}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-tinta-suave">
                        {global.cortes.length}{" "}
                        {global.cortes.length === 1 ? "corte temporal" : "cortes temporales"}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-control border border-dashed border-sindatos-borde bg-sindatos-fondo p-3 text-sm text-sindatos-texto">
                    Sin evaluación global comparable contra línea base (se requieren cortes
                    posteriores con línea base disponible).
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="space-y-2 text-sm">
                    <p className="text-xs font-bold uppercase tracking-wide text-tinta-suave">
                      Campañas y predictores ({modelo.campanasUsadas.length} campañas)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {modelo.campanasUsadas.map((temp) => (
                        <span
                          key={temp}
                          className="rounded-control border border-borde bg-fondo-suave px-2 py-0.5 text-xs font-medium text-tinta"
                        >
                          {temp}
                        </span>
                      ))}
                    </div>
                    <p className="text-xs text-tinta-suave">
                      Variedades:{" "}
                      <strong className="text-tinta">
                        {modelo.categoriasVariedad.length > 0
                          ? modelo.categoriasVariedad.join(", ")
                          : "Ninguna"}
                      </strong>
                      {modelo.medianaDiasSiembra !== null
                        ? ` · Mediana siembra: ${modelo.medianaDiasSiembra} d desde 1 oct`
                        : ""}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-xs font-bold uppercase tracking-wide text-tinta-suave">
                      Motivos de estado ({estadoUi.etiqueta})
                    </p>
                    <ul className="list-disc space-y-1 pl-5 text-xs text-tinta-suave">
                      {modelo.metricas.activacion.motivos.map((motivo) => (
                        <li key={motivo}>{motivo}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {cortes.length > 0 && (
                  <div className="border-t border-borde pt-3">
                    <button
                      type="button"
                      onClick={() => alternarCortes(modelo.id)}
                      aria-expanded={abierto}
                      className="inline-flex min-h-11 items-center gap-2 rounded-control border border-borde bg-fondo-suave px-3.5 text-sm font-semibold text-tinta hover:bg-marca-suave hover:text-marca"
                    >
                      <ChevronDown
                        className={`h-4 w-4 transition-transform ${abierto ? "rotate-180" : ""}`}
                        aria-hidden
                      />
                      {abierto
                        ? `Ocultar cortes walk-forward (${cortes.length})`
                        : `Ver cortes walk-forward (${cortes.length})`}
                    </button>

                    {abierto && (
                      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {cortes.map((corte) => {
                          const conc = CONCLUSION_UI[corte.conclusion];
                          return (
                            <div
                              key={corte.campana}
                              className="rounded-control border border-borde bg-fondo-suave p-3 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-sm font-bold text-tinta">
                                  Corte: {corte.campana}
                                </span>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${conc.clases}`}
                                >
                                  {conc.etiqueta}
                                </span>
                              </div>
                              <p className="mt-1 text-tinta-suave">
                                Entrenó con {corte.filasEntrenamiento} filas · Probó con{" "}
                                {corte.filasPrueba} filas
                                {corte.filasImputadas > 0
                                  ? ` (${corte.filasImputadas} imputadas)`
                                  : ""}
                              </p>
                              <p className="mt-1 font-medium text-tinta">
                                MAE modelo: {corte.maeModelo.toFixed(3)} · MAE base:{" "}
                                {corte.maeLineaBase !== null
                                  ? corte.maeLineaBase.toFixed(3)
                                  : "—"}{" "}
                                · Δ: {formatoDelta(corte.diferencia)}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
