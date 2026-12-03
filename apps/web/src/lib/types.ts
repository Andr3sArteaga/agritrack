export type Rol = "JEFE" | "CONTABILIDAD" | "OPERATIVO";

export type EstadoUsuario = "PENDIENTE" | "ACTIVO";

export type EstadoCampana = "PLANIFICADA" | "EN_CURSO" | "COSECHADA";

export type TipoActividad =
  | "SIEMBRA"
  | "FUMIGACION"
  | "FERTILIZACION"
  | "MEDICION_HUMEDAD_SUELO"
  | "MEDICION_HUMEDAD_GRANO"
  | "COSECHA";

export type TipoContacto =
  | "COMPRADOR"
  | "TRANSPORTISTA"
  | "MAQUINARIA"
  | "INSUMOS"
  | "SERVICIOS"
  | "OTRO";

export interface Usuario {
  id: string;
  nombre: string;
  apellido?: string | null;
  email: string;
  telefono?: string | null;
  rol: Rol;
  estado?: EstadoUsuario;
  createdAt: string;
}

export interface LoginResponse {
  accessToken: string;
  usuario: Usuario;
}

export interface PoligonoGeoJson {
  type: "Polygon";
  coordinates: number[][][];
}

export interface Parcela {
  id: string;
  nombre: string;
  hectareas: number;
  ubicacionTexto: string;
  lat: number | null;
  lng: number | null;
  disponibleParaPreventa: boolean;
  activa: boolean;
  poligono: PoligonoGeoJson | null;
  createdAt: string;
  updatedAt: string;
  advertencia?: string;
}

export interface Cultivo {
  id: string;
  nombre: string;
  createdAt: string;
}

export interface Campana {
  id: string;
  parcelaId: string;
  cultivoId: string;
  temporada: string;
  fechaInicio: string;
  fechaFin: string | null;
  estado: EstadoCampana;
  createdAt: string;
  updatedAt: string;
}

export interface Actividad {
  id: string;
  secuencia: number;
  campanaId: string;
  tipo: TipoActividad;
  fecha: string;
  descripcion: string;
  insumo: string | null;
  cantidad: number | null;
  unidad: string | null;
  responsableId: string;
  tercerizado: boolean;
  maquinariaUtilizada: string | null;
  rendimientoTnHa: number | null;
  correccionDeId: string | null;
  motivoCorreccion: string | null;
  hash: string;
  hashAnterior: string | null;
  createdAt: string;
  vigente: boolean;
}

export interface Contacto {
  id: string;
  tipo: TipoContacto;
  nombre: string;
  empresa: string | null;
  telefono: string | null;
  email: string | null;
  notas: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HistoricoItem {
  campanaId: string;
  parcelaId: string;
  parcelaNombre: string;
  cultivoId: string;
  cultivoNombre: string;
  temporada: string;
  rendimientoTnHa: number;
  fecha: string;
}

/** RF-42: actividad vigente dentro del periodo del reporte. */
export interface ActividadReporte {
  id: string;
  secuencia: number;
  tipo: TipoActividad;
  fecha: string;
  descripcion: string;
  insumo: string | null;
  cantidad: number | null;
  unidad: string | null;
  responsableNombre: string;
  tercerizado: boolean;
  rendimientoTnHa: number | null;
  correccionDeId: string | null;
}

/** RF-42: reporte por campana para el periodo consultado. */
export interface ReporteCampana {
  periodo: { desde: string; hasta: string; porDefecto: boolean };
  generadoEn: string;
  campana: {
    id: string;
    temporada: string;
    estado: EstadoCampana;
    fechaInicio: string;
    fechaFin: string | null;
  };
  parcela: { id: string; nombre: string; hectareas: number; ubicacionTexto: string };
  cultivo: { id: string; nombre: string };
  actividades: ActividadReporte[];
  cosecha: { rendimientoTnHa: number; fecha: string } | null;
  costos: {
    gastado: number;
    comprometido: number;
    presupuesto: number | null;
    ahorro: number | null;
    costoPorHa: number | null;
    costoPorTonelada: number | null;
  };
}

export interface ProximaCosecha {
  campanaId: string;
  parcelaNombre: string;
  cultivoNombre: string;
  fechaFin: string | null;
}

export interface PrediccionProximaCampana {
  campanaId: string;
  parcelaNombre: string;
  cultivoNombre: string;
  temporada: string;
  rendimientoEstimadoTnHa: number | null;
  campanasHistoricasUsadas: number;
}

export interface ResumenDashboard {
  hectareasTotales: number;
  campanasEnCurso: number;
  proximasCosechas: ProximaCosecha[];
  ultimaCosecha: HistoricoItem | null;
  historicoRendimiento: HistoricoItem[];
  prediccionProximaCampana: PrediccionProximaCampana | null;
}

export interface ResultadoVerificacion {
  valido: boolean;
  totalVerificadas: number;
  actividadAlteradaId: string | null;
  motivo: string | null;
}

export interface FotoParcela {
  id: string;
  parcelaId: string;
  imagenData: string;
  descripcion: string | null;
  visibleEnPreventa: boolean;
  subidaPorId: string;
  createdAt: string;
}

export interface FotoPublicaParcela {
  id: string;
  /** Ruta de la imagen en la API: usar con urlApi(). */
  url: string;
  descripcion: string | null;
  createdAt: string;
}

export interface CatalogoParcela {
  id: string;
  nombre: string;
  hectareas: number;
  cultivoActual: string | null;
  produccionEstimadaTn: number | null;
  /** Ruta de la imagen en la API: usar con urlApi(). */
  fotoPortada?: string | null;
  totalFotosPublicadas?: number;
  ubicacionTexto?: string;
  temporadaActual?: string | null;
  rendimientoEstimadoTnHa?: number | null;
  poligono?: PoligonoGeoJson | null;
}

export interface TimelineItem {
  tipo: TipoActividad;
  fecha: string;
  descripcion: string;
}

export interface HistoricoPublicoItem {
  temporada: string;
  rendimientoTnHa: number;
  fecha: string;
}

export interface DetalleParcelaPublico {
  id: string;
  nombre: string;
  hectareas: number;
  ubicacionTexto: string;
  poligono: PoligonoGeoJson | null;
  cultivoActual: string | null;
  temporadaActual: string | null;
  rendimientoEstimadoTnHa: number | null;
  produccionEstimadaTotalTn: number | null;
  historialCuidado: TimelineItem[];
  historicoRendimiento: HistoricoPublicoItem[];
  registrosVerificados: boolean;
  /** 0 = no hay registros que verificar: no se puede decir que esten protegidos. */
  registrosRevisados: number;
  fotos: FotoPublicaParcela[];
  contacto: {
    nombre: string | null;
    telefono: string | null;
    email: string | null;
  };
}

export const TIPO_ACTIVIDAD_LABEL: Record<TipoActividad, string> = {
  SIEMBRA: "Siembra",
  FUMIGACION: "Fumigación",
  FERTILIZACION: "Fertilización",
  MEDICION_HUMEDAD_SUELO: "Medición humedad de suelo",
  MEDICION_HUMEDAD_GRANO: "Medición humedad de grano",
  COSECHA: "Cosecha",
};

export const ESTADO_CAMPANA_LABEL: Record<EstadoCampana, string> = {
  PLANIFICADA: "Planificada",
  EN_CURSO: "En curso",
  COSECHADA: "Cosechada",
};

export const TIPO_CONTACTO_LABEL: Record<TipoContacto, string> = {
  COMPRADOR: "Comprador",
  TRANSPORTISTA: "Transportista",
  MAQUINARIA: "Maquinaria",
  INSUMOS: "Insumos",
  SERVICIOS: "Servicios",
  OTRO: "Otro",
};

export const ROL_LABEL: Record<Rol, string> = {
  JEFE: "Jefe",
  CONTABILIDAD: "Contabilidad",
  OPERATIVO: "Operativo",
};

export type CategoriaGasto =
  | "INSUMOS"
  | "SERVICIO_TERCERIZADO"
  | "MAQUINARIA"
  | "MANO_DE_OBRA"
  | "OTROS";

export type EstadoGasto = "PAGADO" | "COMPROMETIDO";

export interface Gasto {
  id: string;
  campanaId: string;
  categoria: CategoriaGasto;
  descripcion: string;
  monto: number;
  fecha: string;
  estado: EstadoGasto;
  insumoId: string | null;
  cantidad: number | null;
  precioUnitario: number | null;
  registradoPorId: string;
  anulado: boolean;
  motivoAnulacion: string | null;
  anuladoEn: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Presupuesto {
  id: string;
  campanaId: string;
  montoTotal: number;
  notas: string | null;
  createdAt: string;
  updatedAt: string;
}

export const CATEGORIA_GASTO_LABEL: Record<CategoriaGasto, string> = {
  INSUMOS: "Insumos",
  SERVICIO_TERCERIZADO: "Servicio tercerizado",
  MAQUINARIA: "Maquinaria",
  MANO_DE_OBRA: "Mano de obra",
  OTROS: "Otros",
};

export const ESTADO_GASTO_LABEL: Record<EstadoGasto, string> = {
  PAGADO: "Pagado",
  COMPROMETIDO: "Comprometido",
};

// ---------- Monitoreo de la parcela: suelo y clima (carga manual)

/** pH 0-14; nitrogeno, fosforo y potasio en ppm (mg/kg); materia organica en %. */
export interface AnalisisSuelo {
  id: string;
  parcelaId: string;
  fecha: string;
  ph: number | null;
  nitrogeno: number | null;
  fosforo: number | null;
  potasio: number | null;
  materiaOrganica: number | null;
  /** Humedad del suelo en %, medida en campo. */
  humedad: number | null;
  notas: string | null;
}

export type CondicionClima =
  | "SOLEADO"
  | "NUBLADO"
  | "LLUVIA_LIGERA"
  | "LLUVIA_FUERTE"
  | "HELADA"
  | "GRANIZO"
  | "VIENTO_FUERTE";

export const CONDICION_CLIMA_LABEL: Record<CondicionClima, string> = {
  SOLEADO: "Soleado",
  NUBLADO: "Nublado",
  LLUVIA_LIGERA: "Lluvia ligera",
  LLUVIA_FUERTE: "Lluvia fuerte",
  HELADA: "Helada",
  GRANIZO: "Granizo",
  VIENTO_FUERTE: "Viento fuerte",
};

export interface RegistroClima {
  id: string;
  parcelaId: string;
  fecha: string;
  condicion: CondicionClima;
  lluviaMm: number | null;
  notas: string | null;
}

/** Resumen de costos de una campaña (RF-30), calculado por la API. */
export interface ResumenCostos {
  gastado: number;
  comprometido: number;
  presupuesto: number | null;
  ahorro: number | null;
  costoPorHa: number | null;
  costoPorTonelada: number | null;
}

export type TipoInsumo = "SEMILLA" | "FERTILIZANTE" | "AGROQUIMICO" | "COMBUSTIBLE";

export const TIPO_INSUMO_LABEL: Record<TipoInsumo, string> = {
  SEMILLA: "Semilla",
  FERTILIZANTE: "Fertilizante",
  AGROQUIMICO: "Agroquímico",
  COMBUSTIBLE: "Combustible",
};

export interface Insumo {
  id: string;
  nombre: string;
  tipo: TipoInsumo;
  unidad: string;
  activo: boolean;
  precioVigente: number | null;
  precioVigenteDesde: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PrecioInsumo {
  id: string;
  insumoId: string;
  precio: number;
  vigenteDesde: string;
  createdAt: string;
}
