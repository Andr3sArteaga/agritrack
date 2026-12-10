# AUDITORIA-RESULTADOS — AgriTrack (Backend)

- **Fecha de auditoría:** 2026-12-09
- **Rama auditada:** `fix/input-precios-montos`
- **Alcance:** Revisión estática de solo lectura de los 12 módulos de `apps/api/src/modules/`, `apps/api/src/main.ts`, `apps/api/src/app.module.ts`, `apps/api/api/index.mjs`, `apps/api/vercel.json`, `apps/api/prisma/schema.prisma`, las 9 migraciones SQL, `apps/api/prisma/seed.ts`, `apps/api/prisma/seeds/demo/`, `docs/GUIA_ESTUDIO_SISTEMA_AGRITRACK.md` y referencias cruzadas en `apps/web/src/lib/` y `apps/web/src/app/panel/dashboard/page.tsx`.
- **Reglas cumplidas:** No se modificó ningún archivo fuente, esquema, migración ni base de datos; no se realizó ningún `commit`, `push` ni cambio de rama.

> ### Estado de remediación — Lote 1 (`fixes/auditoria-lote-1`)
> - **RESUELTO (14):** `AUD-001`, `AUD-002`, `AUD-004`, `AUD-007`, `AUD-008`, `AUD-009`, `AUD-010` *(sin reapertura de `COSECHADA` + `Logger.warn`; timeout en Vercel documentado)*, `AUD-011`, `AUD-015`, `AUD-019`, `AUD-024`, `AUD-025`, `AUD-030`, `AUD-034`.
> - **RESUELTO PARCIAL (2):** `AUD-013` *(resuelto en `campanas` y labores nuevas de `actividades` con D7; pendiente en `monitoreo`, `registro-cosecha`, `fotos`)*, `AUD-016` *(bloqueada segunda `COSECHA` no-corrección; pendiente ciclo/fechas)*.
> - **Pendientes para Lote 2+:** `AUD-003`, `AUD-005`, `AUD-006`, `AUD-012`, `AUD-014`, `AUD-017`, `AUD-018`, `AUD-020`–`AUD-023`, `AUD-026`–`AUD-029`, `AUD-031`–`AUD-033`, `AUD-035`–`AUD-047`.

---

## 0. Revisión crítica del documento de auditoría (qué tiene sentido y qué NO aplica al sistema)

Antes de detallar los hallazgos, se contrastó cada punto del checklist propuesto contra el código real de AgriTrack y el alcance definido en `CLAUDE.md` y `docs/GUIA_ESTUDIO_SISTEMA_AGRITRACK.md`.

### A. Ítems que NO aplican al sistema actual (`NO APLICA`)

| Ítem del checklist | Motivo exacto en el código actual | Observación / Preparación existente |
|---|---|---|
| Usuario desactivado, cambio de rol o auto-degradación de `JEFE` / dejar 0 `JEFE` (§2.1, §3.1) | `EstadoUsuario` (`schema.prisma:26-29`) solo tiene `PENDIENTE \| ACTIVO`. No existen endpoints para listar usuarios activos, cambiar rol, desactivar o eliminar usuarios (pendiente T1.5). | **Buena defensa anticipada:** `JwtStrategy.validate` (`jwt.strategy.ts:31-56`) consulta la BD en cada request, verifica `estado === ACTIVO` y toma `rol` desde BD, por lo que quedará protegido automáticamente cuando se implemente T1.5. |
| Cambio de contraseña autenticado e invalidación de sesión (§3.1) | No existe endpoint `change-password` ni `logout`. Solo existe recuperación por correo (`POST /auth/recuperar-password` y `POST /auth/restablecer-password`). | Sí aplica documentar que `restablecer-password` no invalida JWTs previos emitidos antes del reset (ver `AUD-040`). |
| Rechazar solicitud de usuario con registros asociados / FK rota (§3.1, Escenario 5) | `rechazarSolicitud` (`auth.service.ts:118-134`) bloquea con `400` si `estado === ACTIVO`. Un usuario `PENDIENTE` no puede hacer login (`403`) ni pasar `JwtStrategy` (`401`), por lo que en flujo normal no puede crear actividades ni gastos. | Solo podría fallar si alguien insertara FKs manualmente por SQL para un usuario `PENDIENTE`, o en una carrera concurrente de aprobar/rechazar (ver `AUD-032`). |
| Parámetros `:id` UUID/int causando 500 por cast de Prisma (§2.2) | Todas las PK en `schema.prisma` son `cuid()` (`TEXT` en PostgreSQL). Un `:id` arbitrario nunca falla por tipo de dato; `findUnique` retorna `null` → `404`. | Las excepciones reales son `GET /integridad/parcela/:parcelaId` (retorna `200` con `0` verificadas sin chequear si existe) y `GET /actividades` sin `campanaId` (`undefined` → `500`, ver `AUD-015`). |
| Estado `CERRADA` de campaña y huella al cierre (§1, §3.6, §3.7, §5) | `EstadoCampana` (`schema.prisma:31-35`) solo tiene `PLANIFICADA \| EN_CURSO \| COSECHADA`. El estado `CERRADA` y `cierres_campana` son tareas pendientes (T1.3 / T2.1). | El placeholder `campanaPermiteGastos` (`campana-permite-gastos.ts:12-15`) ya existe y hoy siempre retorna `true` (reportado como `AUD-012`). |

### B. Premisas imprecisas o desactualizadas en el documento de auditoría

| Premisa del MD | Realidad verificada en el código |
|---|---|
| *"Overflow del tipo `Decimal` en `Gasto.monto`"* (§3.7) | `schema.prisma` (`L261, 277, 284, 285, 305`) **no usa `Decimal`**, usa `Float` (`DOUBLE PRECISION`). El riesgo real es imprecisión IEEE-754 (`redondear(1.005) === 1`) y falta de `@Max(...)` (ver `AUD-028`). |
| *"¿`asegurarSinEnCursoActiva` es solo de aplicación o hay índice único en BD?"* (§2.4) | El índice único parcial **SÍ existe** en `apps/api/prisma/migrations/20260927050053_init/migration.sql:161`: `CREATE UNIQUE INDEX "campanas_parcela_en_curso_unica" ON "campanas"("parcelaId") WHERE "estado" = 'EN_CURSO';` (aunque el comentario en `schema.prisma:168-169` dice lo contrario). Lo que falta es capturar `P2002` para responder `409` en vez de `500` (`AUD-029`). |
| *"Campos específicos por tipo en `Actividad`: `MEDICION_HUMEDAD_SUELO` sin valor de humedad"* (§3.6) | `Actividad` (`schema.prisma:176-219`) **no tiene columna `humedad`** (esa columna vive en `AnalisisSuelo.humedad`); en `Actividad` el valor numérico se guarda en `cantidad` + `unidad`, y de hecho `seed.ts:426-434` registra `MEDICION_HUMEDAD_SUELO` sin `cantidad`. |
| *"Separadores que permitan ambigüedad (`\"ab|c\"` vs `\"a|bc\"`) en `canonicalizarActividad`"* (§3.6) | **Ya resuelto por diseño (`OK`)**: `canonicalizar-actividad.ts:27-43` usa `JSON.stringify([...])`, que escapa comillas/delimitadores y separa cada campo inequívocamente. |
| *"¿Se puede enviar `origen` en `RegistroCosecha`, `responsableId`/`registradoPorId`, o cambiar `cultivoId`/`parcelaId`/`campanaId` en `PATCH`?"* (§3.4–§3.8) | **Ya bloqueado (`OK`)**: el `ValidationPipe` global en `main.ts:37-43` usa `whitelist: true, forbidNonWhitelisted: true` (activo también en el `handler` serverless de Vercel), y esos campos no existen en los DTOs correspondientes (`400`). *(Sí existe el bug inverso: `PUT /registro-cosecha` sobre una campaña demo la sobreescribe como `'real'`, ver `AUD-005`).* |
| *"¿Hay `$queryRaw`/`$executeRaw` con interpolación de strings?"* (§2.2) | **No (`OK`)**: solo existe un `tx.$executeRaw\`SELECT pg_advisory_xact_lock(${LOCK_KEY_CADENA_ACTIVIDADES})\`` en `actividad.prisma.repository.ts:63` usando plantilla etiquetada parametrizada y constante entera (`851204`). |
| *"Endpoint `/costos/campanas/:id/resumen`"* (§3.7 / `CLAUDE.md` T4.1) | En `modules/costos` no existe esa ruta; en la rama actual el resumen vive en **`GET /reportes/campanas/:id/costos`** (`reportes.controller.ts:43-49`). |
| *"`entrenarAlCerrarCampana` nadie lo llama"* (`CLAUDE.md` §7 T3.2 y comentario en `entrenamiento.service.ts:131-132`) | **Desactualizado:** en el código actual **sí se llama** de forma síncrona desde `CampanasService.update` (`campanas.service.ts:127-135`), con riesgos de timeout y spam (`AUD-010`). |

### C. Puntos fuera de alcance de tesis (`CLAUDE.md` §1 y §6.3) o sobre-ingeniería para la escala actual

- **Reglas agronómicas por cultivo (umbrales de pH, N, P, K o ventanas de siembra por cultivo, §3.4, §3.8):** Fuera de alcance explícito (`CLAUDE.md` §1 y §6.3); AgroAn no entregó umbrales validados y no deben inventarse para la defensa. Solo corresponden límites **físicamente imposibles** (`ph` 0–14, `%` 0–100, negativos).
- **Borrado/privacidad GDPR en `Contactos` (§3.11):** Es un directorio operativo B2B interno de AgroAn (compradores, transportistas, maquinaria); no es prioridad crítica de tesis, aunque conviene documentar que no existe `DELETE` ni `activo: false`.
- **Escala de 100 000 actividades / infraestructura distribuida (§3.6, §3.12):** `CLAUDE.md` §1 descarta explícitamente colas, caché distribuido y microservicios. No tiene sentido re-arquitecturar a workers/Redis para la defensa, pero **sí** tiene sentido corregir el `include: { correcciones }` innecesario en `Integridad` (`AUD-035`) y evitar timeouts síncronos en Vercel al entrenar el Random Forest (`AUD-010`).

> **Nota positiva de avance:** La rama `fix/input-precios-montos` ya incluye funcionalidades que en `CLAUDE.md` figuraban como pendientes: `RegistroCosecha` (`GET/PUT /campanas/:id/registro-cosecha`), `FotoParcela` (subida, edición, borrado y endpoint público), solicitudes de acceso / perfil / recuperación de contraseña, exportación a PDF y Excel, `GET /reportes/campanas/:id/costos`, `GET /prediccion/impacto` y disparo automático `entrenarAlCerrarCampana`.

---

## 1. Resumen ejecutivo

### Conteo de hallazgos confirmados por severidad y módulo

| Módulo | CRÍTICA | ALTA | MEDIA | BAJA | Total |
|---|---:|---:|---:|---:|---:|
| **Transversal** | 1 | 0 | 0 | 1 | **2** |
| **Auth y usuarios** | 0 | 2 | 2 | 0 | **4** |
| **Parcelas y fotos** | 0 | 2 | 3 | 1 | **6** |
| **Cultivos** | 0 | 1 | 0 | 0 | **1** |
| **Campañas** | 0 | 4 | 0 | 0 | **4** |
| **Actividades** | 2 | 2 | 1 | 0 | **5** |
| **Integridad / Public** | 1 | 0 | 1 | 0 | **2** |
| **Costos (insumos/gastos/presup.)** | 1 | 1 | 3 | 1 | **6** |
| **Monitoreo (suelo/clima)** | 0 | 2 | 1 | 0 | **3** |
| **Predicción / Cosecha** | 2 | 5 | 1 | 0 | **8** |
| **Reportes** | 0 | 2 | 1 | 1 | **4** |
| **Contactos** | 0 | 1 | 0 | 1 | **2** |
| **TOTAL** | **7** | **22** | **13** | **5** | **47** |

*(Las 47 fichas `AUD-001` a `AUD-047` consolidan todos los casos verificados en el backend, agrupando en algunas fichas sub-casos del mismo componente.)*

### Estado técnico general verificado

| Verificación | Resultado | Detalle |
|---|---|---|
| **Pruebas unitarias API (`npm run test`)** | **PASS** | 31/31 suites, **281/281 tests** aprobados (`118.6 s`). |
| **Linter API (`npm run lint` / `oxlint`)** | **PASS** | **0 warnings, 0 errors** sobre 202 archivos (`src/` y `test/`). |
| **Linter Web (`npm run lint` / `eslint`)** | **PASS** | Ejecutado en `apps/web`, salió con código `0` sin errores reportados. |
| **Matriz RBAC (15 controllers / 12 módulos)** | **OK** | Coincide con `docs/GUIA_ESTUDIO_SISTEMA_AGRITRACK.md` (sin brechas de escalada de rol). |
| **Inyección SQL (`$queryRaw` / `$executeRaw`)** | **OK** | Único `$executeRaw` parametrizado con constante `851204`. |

---

## 2. Top 10 más urgente de corregir antes de la defensa

1. **AUD-004 (`costos` — CRÍTICA):** Desfase de hora el mismo día entre `InsumosService` (`vigenteDesde = new Date()`, con hora UTC) y `GastosService` (`fecha: "YYYY-MM-DD"` → `00:00:00.000Z`). **Rompe la demo en vivo** si se crea un insumo o se actualiza su precio e inmediatamente se registra un gasto con la fecha de hoy.
2. **AUD-007 (`transversal` — CRÍTICA):** Ausencia de `ExceptionFilter` global para Prisma (`P2002`, `P2003`, `P2025`, `PrismaClientValidationError`), provocando **HTTP 500** en múltiples rutas y respuestas `404` falsas en `catch` genéricos de repositorios.
3. **AUD-008 (`campanas` — ALTA):** `DELETE /campanas/:id` solo verifica `actividades`; si la campaña tiene `Gasto`, `Presupuesto` o `RegistroCosecha` falla con **HTTP 500 (`P2003`)**, y permite borrar campañas `EN_CURSO` o `COSECHADA`.
4. **AUD-001 & AUD-002 (`actividades` — CRÍTICA):** Una corrección de actividad permite apuntar a una actividad de **otra campaña/parcela**, cambiar el `tipo` de labor y bifurcar múltiples correcciones sobre la misma original (`vigente: true` duplicado en reportes).
5. **AUD-015, AUD-024 & AUD-025 (`actividades` / `contactos` / `prediccion` — ALTA):** Cinco caminos triviales hacia **HTTP 500**: `GET /actividades` sin `campanaId`, `POST /actividades` con `correccionDeId: ""`, tipos inválidos tras `@ValidateIf`, `GET /contactos?tipo=INVALIDO` y fechas cortas `"2026"` en `/registro-cosecha` o `/prediccion/impacto`.
6. **AUD-011 & AUD-030 (`campanas` / `parcelas` — ALTA/MEDIA):** Enviar `null` en campos de `PATCH` (`fechaFin: null` → `1970-01-01`, `nombre: null` → `500`, otros → falso `404`), y coordenadas `null`/no numéricas en `poligono` → **HTTP 500**.
7. **AUD-003 (`integridad` / `public` — CRÍTICA):** `verificarPorParcela` (usado en `GET /public/parcelas/:id`) no detecta `DELETE` de actividades ni falsificación consistente de `hashAnterior`, y devuelve `registrosVerificados: true` con `0` actividades o filas borradas.
8. **AUD-005 & AUD-006 (`prediccion` — CRÍTICA):** `PUT /campanas/:id/registro-cosecha` sobre una campaña demo convierte el registro en `origen: 'real'`, y `POST /prediccion/entrenar` concurrente falla con `500 P2002` y carece de índice único parcial para un único modelo `activo`.
9. **AUD-009, AUD-010 & AUD-022 (`campanas` / `prediccion` / `reportes` — ALTA):** Transiciones libres de estado en campaña (incluso reabrir/editar `COSECHADA` y saltar directo de `PLANIFICADA` a `COSECHADA`), entrenamiento RF síncrono en cada `PATCH` (timeout Vercel), y desalineación de totales entre `/costos` y `/reportes/campanas/:id` ("Campaña completa").
10. **AUD-023 & AUD-019 (`reportes` / `prediccion` — ALTA):** `GET /reportes/dashboard` incluye las **42 parcelas `demo_enmascarado`** en `hectareasTotales` (y no filtra demo/inactivas en contadores), y `GET /prediccion` sin `cultivoId` promedia todas las cosechas de todos los cultivos de la BD.

---

## 3. Lista completa de hallazgos (ordenados por severidad)

### Severidad CRÍTICA

```
ID: AUD-001
Módulo: actividades
Severidad: CRÍTICA
Caso: Registrar una corrección apuntando a una actividad de otra campaña/parcela o cambiando el tipo de actividad.
Comportamiento actual: ActividadesService.crear (apps/api/src/modules/actividades/application/actividades.service.ts:54-78) solo verifica que `correccionDeId` exista (`findById`), pero nunca valida `original.campanaId === dto.campanaId` ni `original.tipo === dto.tipo`.
Comportamiento esperado: Rechazar si la actividad original pertenece a otra campaña/parcela o si la corrección intenta cambiar `tipo`.
Código HTTP esperado: 400 (o 409)
Cómo reproducir: POST /actividades con `{ campanaId: "<campana_B>", correccionDeId: "<actividad_de_campana_A>", tipo: "SIEMBRA", ... }` donde la original era `COSECHA` en Campaña A.
Corrección sugerida: Validar en `ActividadesService.crear` que `original.campanaId === dto.campanaId` y `original.tipo === dto.tipo` antes de llamar a `crearConIntegridad`.
Estado: RESUELTO (Lote 1 — Fase 5, regla `errorCorreccionActividad` / D5)
```

```
ID: AUD-002
Módulo: actividades
Severidad: CRÍTICA
Caso: Crear dos o más correcciones apuntando a la misma actividad original (bifurcación de correcciones).
Comportamiento actual: ActividadesService.crear (actividades.service.ts:54-61) no valida `original.vigente`, ni existe `@unique` en `Actividad.correccionDeId` (schema.prisma:196). La vigencia se evalúa por `correcciones.length === 0` (`actividad.prisma.repository.ts:123`; `reportes-prisma.query.ts:26,82`). Si B y C corrigen ambas a A, tanto B como C quedan `vigente: true`, duplicando cosechas o labores en reportes y vista pública.
Comportamiento esperado: Impedir corregir una actividad que ya tiene una corrección apuntándole (se debe corregir la corrección vigente, formando una cadena lineal).
Código HTTP esperado: 409
Cómo reproducir: Ejecutar dos `POST /actividades` (secuenciales o en paralelo) con el mismo `correccionDeId` de la actividad A.
Corrección sugerida: Agregar `UNIQUE` parcial/normal sobre `actividades("correccionDeId")` y validar `original.vigente` dentro de la transacción protegida por `pg_advisory_xact_lock(851204)`.
Estado: RESUELTO (Lote 1 — Fase 5, chequeo bajo lock + migración `actividades_correccion_unica`)
```

```
ID: AUD-003
Módulo: integridad / public
Severidad: CRÍTICA
Caso: Verificar integridad por parcela en portal público y endpoint de integridad tras borrado de actividades en BD.
Comportamiento actual: IntegridadService.verificarPorParcela (integridad.service.ts:26-36) solo recalcula `hashCoincide(actividad)` usando el `hashAnterior` almacenado en cada fila, sin verificar continuidad de secuencia ni enlazar contra la cadena global; además devuelve `{ valido: true, totalVerificadas: 0 }` para parcelas sin actividades o inexistentes. PublicService.obtenerDetalle (public.service.ts:114,130-131) expone ese `valido` como `registrosVerificados`.
Comportamiento esperado: Si faltan eslabones en la cadena o hay 0 registros, no reportar verificación positiva (`registrosVerificados: false` o `null` cuando `totalVerificadas === 0`, y detección de huecos globales o verificación enlazada).
Código HTTP esperado: 200 (con `valido: false` si hubo alteración; `404` en `/integridad/parcela/:parcelaId` si la parcela no existe)
Cómo reproducir: Eliminar una actividad de una parcela directamente en PostgreSQL y consultar `GET /integridad/parcela/:parcelaId` o `GET /public/parcelas/:id`: ambos responden `valido: true` / `registrosVerificados: true`.
Corrección sugerida: Validar existencia de la parcela en `verificarPorParcela`, marcar `registrosVerificados: false` cuando `registrosRevisados === 0`, y advertir claramente (o validar contra `verificarGlobal` en segundo plano/resumen) que la verificación por parcela sin cadena global no detecta borrados.
Estado: CONFIRMADO
```

```
ID: AUD-004
Módulo: costos (insumos / gastos)
Severidad: CRÍTICA
Caso: Crear un insumo (o actualizar su precio) sin `vigenteDesde` y registrar un gasto de ese insumo el mismo día.
Comportamiento actual: InsumosService.create (`insumos.service.ts:41`) y `agregarPrecio` (`insumos.service.ts:69`) guardan `new Date()` con hora actual UTC cuando se omite `vigenteDesde` (ej. `2026-12-09T18:30:00.000Z`). En cambio, `POST /gastos` con `fecha: "2026-12-09"` (`gastos.service.ts:62`) construye `new Date("2026-12-09")` = `2026-12-09T00:00:00.000Z`. Luego `InsumoPrismaRepository.findPrecioVigente` (`insumo.prisma.repository.ts:90-99`) busca `vigenteDesde <= 2026-12-09T00:00:00.000Z`, no encuentra el precio recién creado y falla con 400 o toma un precio viejo.
Comportamiento esperado: Un precio creado hoy sin fecha explícita debe aplicar desde el inicio del día (o `findPrecioVigente` debe comparar hasta el fin del día de `fecha`).
Código HTTP esperado: 201 (permitir el gasto con el precio vigente del día)
Cómo reproducir: 1) `POST /insumos` con `{ nombre: "Glifosato", tipo: "AGROQUIMICO", unidad: "L", precioInicial: 50 }` (sin `vigenteDesde`). 2) En el mismo día, `POST /gastos` con `{ ..., categoria: "INSUMOS", insumoId, cantidad: 2, fecha: "<YYYY-MM-DD de hoy>" }` → responde `400 "El insumo no tiene un precio vigente a la fecha del gasto"`.
Corrección sugerida: Normalizar `vigenteDesde` al inicio del día en zona `America/La_Paz` (o al comparar en `findPrecioVigente`, usar `<= finDeDia(fecha)` cuando la fecha viene sin hora).
Estado: RESUELTO (Lote 1 — Fase 2, `shared/fechas.ts` + `findPrecioVigente` + `InsumosService`)
```

```
ID: AUD-005
Módulo: prediccion (registro-cosecha)
Severidad: CRÍTICA
Caso: Ejecutar `PUT /campanas/:id/registro-cosecha` apuntando al `id` de una campaña `demo_enmascarado`.
Comportamiento actual: DatosRendimientoPrismaRepository.guardarSiembra (`datos-rendimiento.prisma.repository.ts:223`) y `guardarCosecha` (`239`) escriben `origen: 'real'` incondicionalmente en el `update` sin verificar si la campaña/registro existente pertenece a `demo_enmascarado`.
Comportamiento esperado: Bloquear la modificación de campañas o registros con `origen === 'demo_enmascarado'` (o impedir su mutación a `'real'`).
Código HTTP esperado: 409 (o 403)
Cómo reproducir: Obtener el `campanaId` de uno de los 42 lotes semilla de `seed:demo` y enviar `PUT /campanas/:id/registro-cosecha` con datos nuevos: la fila pasa de `'demo_enmascarado'` a `'real'` y contamina el entrenamiento real.
Corrección sugerida: Consultar el `RegistroCosecha` existente (y/o marcador de parcela/campaña demo) en `EstimacionService.guardarRegistroCosecha` y rechazar con `409 ConflictException` si `existente?.origen === 'demo_enmascarado'`.
Estado: CONFIRMADO
```

```
ID: AUD-006
Módulo: prediccion
Severidad: CRÍTICA
Caso: Entrenamiento concurrente del modelo Random Forest (`POST /prediccion/entrenar`) para el mismo cultivo.
Comportamiento actual: ModeloIaPrismaRepository.crearVersion (`modelo-ia.prisma.repository.ts:40-70`) consulta `_max.version`, archiva los activos y crea `version: max + 1` dentro de una `$transaction` en aislamiento default (`READ COMMITTED`) sin `pg_advisory_xact_lock`, sin `FOR UPDATE` y sin índice único parcial en `modelos_ia(cultivoId) WHERE estado = 'activo'` (`schema.prisma:374-376`). Dos requests simultáneos leen la misma versión máxima y chocan con `P2002` en `@@unique([cultivoId, version])` (HTTP 500). Además, la BD no garantiza que no coexistan dos modelos `activo` en caso de escrituras paralelas.
Comportamiento esperado: Serializar el versionado o manejar la contención devolviendo `409` (y garantizar en BD un único modelo `activo` por cultivo).
Código HTTP esperado: 201 (serializado) o 409
Cómo reproducir: Lanzar dos `POST /prediccion/entrenar` en paralelo (`Promise.all`) para el mismo `cultivoId` como `JEFE`.
Corrección sugerida: Serializar `crearVersion` con `pg_advisory_xact_lock` por `cultivoId` (o capturar `P2002` → `409`) y agregar índice único parcial `CREATE UNIQUE INDEX ... ON "modelos_ia"("cultivoId") WHERE "estado" = 'activo'`.
Estado: CONFIRMADO
```

```
ID: AUD-007
Módulo: transversal
Severidad: CRÍTICA
Caso: Errores de Prisma (`P2002`, `P2003`, `P2025`, `PrismaClientValidationError`) no controlados y bloques `catch` genéricos en repositorios.
Comportamiento actual: No existe ningún `ExceptionFilter` global en `apps/api/src/main.ts` ni en `app.module.ts`. Solo `UsuarioPrismaRepository.create` (`usuario.prisma.repository.ts:42`) captura `P2002`. En el resto de repositorios (`Cultivo`, `Insumo`, `Campana`, `ModeloIa`, `Contacto`), cualquier violación única concurrente (`P2002`), FK restringida (`P2003`), registro ausente (`P2025`) o query inválida (`PrismaClientValidationError`) propaga como **HTTP 500**. Adicionalmente, `ParcelaPrismaRepository.{update,actualizarFoto,eliminarFoto}` (`parcela.prisma.repository.ts:57,123,131`) y `ContactoPrismaRepository.update` (`contacto.prisma.repository.ts:60`) tienen `catch {}` vacíos que transforman cualquier error de BD/validación en `404 NotFoundException`.
Comportamiento esperado: Un `ExceptionFilter` global debe mapear `P2002 → 409`, `P2003 → 409`, `P2025 → 404` y `PrismaClientValidationError → 400`, sin ocultar errores reales bajo falsos 404.
Código HTTP esperado: 400 / 404 / 409 (nunca 500)
Cómo reproducir: Llamar a `DELETE /campanas/:id` de una campaña con presupuesto (`P2003 → 500`) o `PATCH /parcelas/:id` con `{ "hectareas": null }` (Prisma error oculto como `404 "Parcela no encontrada"`).
Corrección sugerida: Registrar un `PrismaExceptionFilter` global con `app.useGlobalFilters(...)` en `crearApp()` (`main.ts`) y restringir los `catch` de repositorios únicamente a `err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025'`.
Estado: RESUELTO (Lote 1 — Fase 1, `PrismaExceptionFilter` + repositorios)
```

---

### Severidad ALTA

```
ID: AUD-008
Módulo: campanas
Severidad: ALTA
Caso: Eliminar una campaña (`DELETE /campanas/:id`) que tiene presupuesto, gastos, registro de cosecha, o estado `EN_CURSO`/`COSECHADA`.
Comportamiento actual: CampanasService.remove (`campanas.service.ts:139-153`) únicamente verifica `countActividades(id) > 0`. No verifica `Gasto`, `Presupuesto` ni `RegistroCosecha` (todos tienen `onDelete: Restrict` en `schema.prisma:274,304,323`), ni restringe borrar campañas `EN_CURSO` o `COSECHADA`. Si la campaña tiene 0 actividades pero tiene un presupuesto o gasto, `campanaRepository.delete` (`campana.prisma.repository.ts:67`) falla con `P2003` (HTTP 500).
Comportamiento esperado: Solo permitir eliminar campañas en estado `PLANIFICADA` sin actividades, gastos, presupuesto ni registro de cosecha asociados; de lo contrario responder `409 Conflict`.
Código HTTP esperado: 409
Cómo reproducir: Crear campaña → asignar presupuesto (`PUT /presupuestos/campana/:id`) → `DELETE /campanas/:id` → HTTP 500.
Corrección sugerida: Verificar estado `PLANIFICADA` y conteo de actividades, gastos (incluidos anulados), presupuesto y registro de cosecha en `CampanasService.remove` lanzando `ConflictException`.
Estado: RESUELTO (Lote 1 — Fase 4, `contarDependencias` + estado `PLANIFICADA`)
```

```
ID: AUD-009
Módulo: campanas
Severidad: ALTA
Caso: Transiciones ilegales de estado de campaña y edición libre de campañas `COSECHADA`.
Comportamiento actual: CampanasService.update (`campanas.service.ts:92-136`) no tiene matriz de transiciones ni bloqueo de inmutabilidad para `COSECHADA`. Permite: `PLANIFICADA → COSECHADA` (saltando `EN_CURSO` y disparando ML sin datos), `EN_CURSO → PLANIFICADA` (retroceso con actividades ya cargadas), `COSECHADA → EN_CURSO` o `PLANIFICADA` (reapertura silenciosa) y editar fechas/temporada de una campaña ya `COSECHADA` (incluso dejando actividades existentes fuera del nuevo rango).
Comportamiento esperado: Permitir solo `PLANIFICADA → EN_CURSO` y `EN_CURSO → COSECHADA`; bloquear la edición de fechas/estado de campañas `COSECHADA` (o exigir mecanismo explícito) y no pasar a `COSECHADA` manualmente sin datos de cosecha/actividad.
Código HTTP esperado: 400 / 409
Cómo reproducir: `PATCH /campanas/:id` sobre una campaña `COSECHADA` con `{ estado: "PLANIFICADA", fechaInicio: "2020-01-01" }` → responde `200 OK`.
Corrección sugerida: Implementar `validarTransicionEstadoCampana` en `campanas/domain/rules/` y bloquear cambios en `COSECHADA`; además validar que nuevas fechas no dejen actividades/registros existentes fuera de rango.
Estado: RESUELTO (Lote 1 — Fase 4, `errorTransicionEstadoCampana` / D3; edición de fechas en `COSECHADA` sin 4.5 opcional queda acotada)
```

```
ID: AUD-010
Módulo: campanas / prediccion
Severidad: ALTA
Caso: Disparo síncrono e ilimitado de reentrenamiento Random Forest al cambiar estado a `COSECHADA` (y omisión al cosechar vía `Actividad`).
Comportamiento actual: `CampanasService.update` (`campanas.service.ts:127-135`) ejecuta `await this.entrenamientoService.entrenarAlCerrarCampana(actual.cultivoId).catch(() => undefined)` de forma síncrona dentro del request HTTP. Además: (a) alternar `COSECHADA ↔ EN_CURSO` permite spammear entrenamientos idénticos creando versiones duplicadas en `modelos_ia`; (b) el entrenamiento corre 11 × 300 árboles + 1000 resamples bootstrap en el event loop, arriesgando timeout en Vercel (sin `maxDuration` en `vercel.json`); (c) los errores se silencian por completo; (d) cuando una campaña pasa a `COSECHADA` al registrar `Actividad(COSECHA)` (`actividades.service.ts:80-84`), se llama directo a `campanaRepository.update` y nunca se invoca `entrenarAlCerrarCampana`.
Comportamiento esperado: No permitir reapertura/spam, verificar `hashDatos` para no reentrenar si no hay datos nuevos, y alinear el flujo de cierre entre `CampanasService` y `ActividadesService` (o disparar solo cuando existe `RegistroCosecha` nuevo).
Código HTTP esperado: 409 (si se intenta reabrir) / 200 sin reentrenamiento duplicado
Cómo reproducir: Con ≥ 2 campañas reales en `RegistroCosecha`, alternar `PATCH /campanas/:id` entre `EN_CURSO` y `COSECHADA` 3 veces seguidas: inserta 3 versiones nuevas en `modelos_ia` con el mismo `hashDatos`.
Corrección sugerida: Comprobar en `EntrenamientoService.entrenar` si el `hashDatos` ya coincide con la última versión del mismo `origenDatos` antes de reentrenar, impedir `COSECHADA → EN_CURSO` y registrar errores con `Logger`.
Estado: RESUELTO (Lote 1 — Fase 4 mínimo: sin reapertura + `Logger.warn`; timeout síncrono Vercel documentado)
```

```
ID: AUD-011
Módulo: campanas
Severidad: ALTA
Caso: Enviar `null` en campos opcionales de `PATCH /campanas/:id` (en especial `fechaFin: null`).
Comportamiento actual: En `UpdateCampanaDto` (`update-campana.dto.ts:5-25`), `@IsOptional()` omite la validación cuando llega `null`. En `CampanasService.update` (`campanas.service.ts:104-105,123-124`), `dto.fechaFin === undefined` es `false` para `null`, por lo que ejecuta `new Date(null)` = **`1970-01-01T00:00:00.000Z`** (bloqueando absurdamente con `"fechaFin no puede ser anterior a fechaInicio"` o guardando año 1970). Enviar `temporada: null` o `estado: null` lanza HTTP 500 de Prisma.
Comportamiento esperado: Permitir explícitamente `fechaFin: null` si el negocio admite limpiar la fecha de fin (sin convertirlo a `1970-01-01`), y rechazar `null` en `temporada`, `fechaInicio` y `estado`.
Código HTTP esperado: 200 (para limpiar `fechaFin`) / 400 (para `null` en obligatorios)
Cómo reproducir: `PATCH /campanas/:id` con `{ "fechaFin": null }` o `{ "estado": null }`.
Corrección sugerida: Usar `ValidateIf` / `@NotEquals(null)` en obligatorios, y manejar `dto.fechaFin === null` explícitamente en `CampanasService.update`.
Estado: RESUELTO (Lote 1 — Fase 4, `UpdateCampanaDto` + defensa en `CampanasService.update` / D4)
```

```
ID: AUD-012
Módulo: costos
Severidad: ALTA
Caso: Registrar, editar o anular gastos y presupuestos en campañas `COSECHADA` o de parcelas desactivadas.
Comportamiento actual: `campanaPermiteGastos` (`apps/api/src/modules/costos/domain/rules/campana-permite-gastos.ts:12-15`) es un stub que siempre devuelve `true` (`void campana; return true;`), y `GastosService`/`PresupuestosService` tampoco verifican `parcela.activa`.
Comportamiento esperado: Mientras no exista `CERRADA`, definir si `COSECHADA` congela presupuestos/gastos (o solo permite ajustes de `JEFE`), y bloquear siempre campañas de parcelas inactivas.
Código HTTP esperado: 409 (o 400)
Cómo reproducir: Sobre una campaña `COSECHADA` (o de una parcela `activa: false`), llamar a `POST /gastos` o `PUT /presupuestos/campana/:id`: devuelve `201`/`200` alterando costos históricos.
Corrección sugerida: Implementar `campanaPermiteGastos` (y bloquear `parcela.activa === false`), alineándolo con T1.3 si se agrega `CERRADA`.
Estado: CONFIRMADO
```

```
ID: AUD-013
Módulo: parcelas / campanas / actividades / monitoreo / prediccion
Severidad: ALTA
Caso: Crear campañas, actividades, monitoreo o registros de cosecha sobre una parcela desactivada (`activa = false`).
Comportamiento actual: `CampanasService.create` (`campanas.service.ts:59-62`), `ActividadesService.crear` (`actividades.service.ts:49-52`), `MonitoreoService.exigirParcela` (`monitoreo.service.ts:97-101`) y `EstimacionService.guardarRegistroCosecha` (`estimacion.service.ts:118`) solo validan existencia por ID, sin verificar `parcela.activa`. Incluso se puede crear una campaña `EN_CURSO` en una parcela desactivada.
Comportamiento esperado: Impedir crear nuevas campañas, labores, monitoreo o cosechas en parcelas desactivadas.
Código HTTP esperado: 409 (o 400)
Cómo reproducir: Desactivar una parcela (`DELETE /parcelas/:id`) y luego ejecutar `POST /campanas` con `{ parcelaId, estado: "EN_CURSO", ... }` o `POST /monitoreo/suelo` con ese `parcelaId`.
Corrección sugerida: Verificar `parcela.activa === true` en los servicios de creación de `campanas`, `actividades`, `monitoreo`, `registro-cosecha` y subida de fotos.
Estado: RESUELTO PARCIAL (Lote 1 — Fase 4/5: resuelto en `campanas` y labores nuevas de `actividades` con D7; pendiente `monitoreo`, `registro-cosecha` y `fotos`)
```

```
ID: AUD-014
Módulo: parcelas
Severidad: ALTA
Caso: Desincronizar `parcela.hectareas` del polígono en `PATCH` y aceptar nombres vacíos/espacios en parcelas.
Comportamiento actual: (1) En `UpdateParcelaDto` (`update-parcela.dto.ts:21-25`) y `ParcelasService.update` (`parcelas.service.ts:117-136`), enviar `{ "hectareas": 999 }` sin `poligono` en una parcela que ya tiene polígono sobreescribe `hectareas` directamente (contradiciendo el comentario en `schema.prisma:120-121` y alterando `costoPorHa` histórico). (2) `CreateParcelaDto`/`UpdateParcelaDto` (`nombre`, `ubicacionTexto`) carecen de `@IsNotEmpty()` y trim antes de validar; `validar-parcela.ts:18` retorna `false` para string vacío, permitiendo guardar parcelas con `nombre: ""` o `"   "`.
Comportamiento esperado: Si la parcela tiene (o recibe) polígono, ignorar o rechazar `hectareas` manual y derivar siempre del polígono; rechazar `nombre` y `ubicacionTexto` vacíos o de solo espacios.
Código HTTP esperado: 400
Cómo reproducir: `PATCH /parcelas/:id` con `{ "hectareas": 500 }` (sin `poligono`) o `POST /parcelas` con `{ "nombre": "   ", "ubicacionTexto": "   ", "hectareas": 10 }`.
Corrección sugerida: Recalcular/preservar `hectareas` desde `actual.poligono` cuando no se envíe nuevo polígono (o rechazar `hectareas` si ya existe polígono) y añadir `@Transform` trim + `@IsNotEmpty()` + `@MaxLength()`.
Estado: CONFIRMADO
```

```
ID: AUD-015
Módulo: actividades
Severidad: ALTA
Caso: Errores HTTP 500 en `actividades` por `GET /actividades` sin `campanaId`, `correccionDeId: ""` y `@ValidateIf` sin validación de tipo.
Comportamiento actual: (1) `ActividadesController.findAllPorCampana` (`actividades.controller.ts:29-34`) no valida `@Query('campanaId')`; al omitirlo, `campanaRepository.findById(undefined)` lanza `PrismaClientValidationError` (500). (2) En `CreateActividadDto` (`create-actividad.dto.ts:68-78`), enviar `correccionDeId: ""` pasa `@IsString()`, hace falsy el `if (dto.correccionDeId)` (`actividades.service.ts:54`) saltando el 404, y `dto.correccionDeId ?? null` (`L75`) manda `""` a Prisma violando la FK con `P2003` (500). (3) Cuando `tipo !== COSECHA`, `@ValidateIf` desactiva `@IsNumber()` en `rendimientoTnHa`, aceptando `"texto"` (500 en Prisma) o `-5` (se persiste); igual ocurre con `motivoCorreccion: 123` cuando no hay `correccionDeId`.
Comportamiento esperado: Devolver `400 Bad Request` en todos estos casos.
Código HTTP esperado: 400
Cómo reproducir: `GET /actividades` sin query params; o `POST /actividades` con `{ ..., correccionDeId: "" }`; o `{ ..., tipo: "SIEMBRA", rendimientoTnHa: "abc" }`.
Corrección sugerida: Usar DTO de query con `@IsNotEmpty()` para `GET /actividades`, añadir `@IsNotEmpty()` en `correccionDeId` y separar `@IsOptional() @IsNumber()` de la obligatoriedad condicional (`@ValidateIf`) en `CreateActividadDto`.
Estado: RESUELTO (Lote 1 — Fase 3, `ListarActividadesQueryDto` + `CreateActividadDto`)
```

```
ID: AUD-016
Módulo: actividades
Severidad: ALTA
Caso: Registrar segunda actividad `COSECHA` en una campaña ya `COSECHADA`, en `PLANIFICADA`, o sin `SIEMBRA` previa y con fecha futura/fuera de campaña.
Comportamiento actual: `ActividadesService.crear` (`actividades.service.ts:45-87`) nunca valida `campana.estado`, las fechas de la campaña, fechas futuras ni actividades previas. Una segunda `COSECHA` no-corrección se guarda como `vigente: true`, duplicando la campaña en `ReportesPrismaQuery.historicoRendimiento` (`reportes-prisma.query.ts:22-34`) y `PublicService` (`public.service.ts:102-111`). Además, `campanaRepository.update({ estado: COSECHADA })` (`L80-84`) corre fuera de la transacción de `crearConIntegridad`: si falla, la actividad queda grabada en la cadena SHA-256 sin actualizar la campaña.
Comportamiento esperado: Impedir segunda `COSECHA` no-corrección cuando ya existe una vigente (usar corrección), validar fecha no futura y coherente, y ejecutar el cambio de estado dentro de una transacción o manejo atómico. *(Nota: permitir `PLANIFICADA` o labores pre-siembra requiere cuidar compatibilidad con `seed.ts:208-251`.)*
Código HTTP esperado: 400 / 409
Cómo reproducir: Registrar dos `POST /actividades` con `tipo: "COSECHA"` en la misma campaña y consultar `GET /reportes/historico`.
Corrección sugerida: Bloquear segunda `COSECHA` no-corrección (debe hacerse como corrección de la anterior), validar fecha no futura y rango de campaña (ajustando `seed.ts` si aplica).
Estado: RESUELTO PARCIAL (Lote 1 — Fase 5: bloqueada segunda `COSECHA` no-corrección con `existeCosechaVigente`; pendiente validar orden de ciclo/fechas)
```

```
ID: AUD-017
Módulo: cultivos
Severidad: ALTA
Caso: Duplicar cultivos por mayúsculas/espacios/acentos o crear cultivos con nombre vacío/solo espacios (y 500 en concurrencia).
Comportamiento actual: `CreateCultivoDto.nombre` (`create-cultivo.dto.ts:4-8`) solo tiene `@IsString()` (sin `@IsNotEmpty()`, `@MaxLength()`, ni trim). `CultivoPrismaRepository.findByNombre` (`cultivo.prisma.repository.ts:26-31`) busca por igualdad exacta (`{ where: { nombre } }`), permitiendo `"Soya"`, `"soya"`, `" Soya "`, `"Sóya"`, `""` y `"   "`. Además, dos `POST /cultivos` idénticos concurrentes disparan `P2002` (500).
Comportamiento esperado: Rechazar nombres vacíos/espacios (`400`), normalizar al comparar duplicados (`409`) y manejar `P2002` como `409`.
Código HTTP esperado: 400 (vacío) / 409 (duplicado)
Cómo reproducir: `POST /cultivos` con `{ "nombre": "   " }` → `201`; luego `{ "nombre": "soya" }` teniendo `"Soya"` → `201`.
Corrección sugerida: Añadir `@Transform` trim + `@IsNotEmpty()` + `@MaxLength(100)` en `CreateCultivoDto`, comparar con normalización (trim/insensitive/sin acentos) y mapear `P2002` → `409`.
Estado: CONFIRMADO
```

```
ID: AUD-018
Módulo: prediccion
Severidad: ALTA
Caso: Mezcla de datos `real` y `demo_enmascarado` en `/prediccion/impacto` y metadato engañoso en `/prediccion/estimacion`.
Comportamiento actual: Cuando un cultivo tiene al menos 1 cosecha real (`contexto.origen === 'real'`) pero todavía no tiene modelo RF real propio, `RandomForestAdapter.estimar` (`random-forest.adapter.ts:78-81`) y `EstimacionService.analizarImpacto` (`estimacion.service.ts:195-201`) caen en fallback al modelo `'demo_enmascarado'`. En `analizarImpacto`, se compara una `lineaBase_t_ha` calculada con datos reales contra un Random Forest entrenado con datos demo para calcular `diferencia_t_ha` y `efectoGlobal`. En `estimar` (`estimacion.service.ts:88-89`), además devuelve `origen_datos: 'real'` y `etiqueta_datos: null` ocultando que el modelo usado es demo.
Comportamiento esperado: Nunca mezclar línea base real con predicciones de modelo demo ni ocultar `origen_datos: 'demo_enmascarado'` cuando el modelo es demo.
Código HTTP esperado: 200 (sin mezcla; con `experimental` / `null` o etiqueta explícita de origen del modelo)
Cómo reproducir: Con 1 campaña real cosechada de Soya (y el seed demo cargado), llamar a `GET /prediccion/estimacion` y `GET /prediccion/impacto`.
Corrección sugerida: Si `contexto.origen === 'real'`, usar únicamente modelos `'real'` (sin fallback a `'demo_enmascarado'`), y en `datos-rendimiento.prisma.repository.ts:157-160` filtrar también `inicioCampana` por `origen`.
Estado: CONFIRMADO
```

```
ID: AUD-019
Módulo: prediccion
Severidad: ALTA
Caso: Endpoint legacy `GET /prediccion` sin validación de query params promedia todos los cultivos si se omite `cultivoId`.
Comportamiento actual: `PrediccionController.predecir` (`prediccion.controller.ts:41-47`) recibe `@Query('parcelaId')` y `@Query('cultivoId')` sin DTO ni validación. En `PromedioHistoricoPredictor.predecir` (`promedio-historico.predictor.ts:20-48`), si `cultivoId` es `undefined`, Prisma ejecuta `where: { campana: { cultivoId: undefined } }` y promedia todas las actividades `COSECHA` de **todos los cultivos** de la base de datos.
Comportamiento esperado: Requerir `parcelaId` y `cultivoId` válidos (y verificar que existan en BD).
Código HTTP esperado: 400 (faltantes) / 404 (inexistentes)
Cómo reproducir: `GET /prediccion` sin query params con token válido → responde `200` con promedio mezclado de soya, sorgo, trigo, etc.
Corrección sugerida: Crear un `QueryDto` con `@IsString() @IsNotEmpty()` para `parcelaId` y `cultivoId` y validar existencia en el servicio/adaptador.
Estado: RESUELTO (Lote 1 — Fase 3, `PredecirQueryDto` en `GET /prediccion`)
```

```
ID: AUD-020
Módulo: prediccion (registro-cosecha)
Severidad: ALTA
Caso: Guardar `haSembradas` mayor al área de la parcela, rendimiento imposible, fechas fuera de campaña y falla parcial al actualizar siembra+cosecha juntas.
Comportamiento actual: En `EstimacionService.guardarRegistroCosecha` (`estimacion.service.ts:118-180`): (1) no se consulta `parcela.hectareas` ni `campana.fechaInicio/fechaFin`, aceptando `haSembradas: 99999` en una parcela de 25 ha o fechas de 1990/años fuera de campaña; (2) no hay cota de plausibilidad/máximo en `toneladas` ni advertencia para `toneladas === 0` con `haCosechadas > 0` (`@Type(() => Number)` en `registro-cosecha.dto.ts:41` además convierte `null` o `""` a `0`); (3) si se envían `siembra` y `cosecha` juntas, `errorDatosSiembra` compara la nueva siembra contra la cosecha *anterior* (rechazando desplazamientos válidos de ambas fechas) y `guardarSiembra` se persiste fuera de transacción aunque luego falle `errorDatosCosecha`.
Comportamiento esperado: Validar `haSembradas <= parcela.hectareas`, envolver siembra+cosecha en `$transaction` validando el estado combinado final, rechazar fechas fuera de campaña (o extremas) y advertir rendimientos atípicos.
Código HTTP esperado: 400 / 200 con `advertencia` (según caso)
Cómo reproducir: `PUT /campanas/:id/registro-cosecha` con `{ siembra: { fechaSiembra: "2020-01-01", haSembradas: 50000 } }` sobre una parcela de 20 ha.
Corrección sugerida: Cargar `campana` + `parcela.hectareas`, validar el objeto combinado en memoria antes de persistir en una sola transacción, y agregar validación de rango máximo plausible (advertencia) y `fechaSiembra` coherente.
Estado: CONFIRMADO
```

```
ID: AUD-021
Módulo: prediccion (registro-cosecha)
Severidad: ALTA
Caso: Inconsistencia de normalización de `variedad` (duplicación en one-hot y discrepancia entre `/estimacion` e `/impacto`) y doble fuente de verdad con `Actividad`.
Comportamiento actual: (1) `estimacion.service.ts:141-142` solo hace `.trim()`, permitiendo `"Intacta"` e `"intacta"` como categorías one-hot separadas en `variables.ts:162-168`. Además, `RandomForestAdapter.estimar` (`random-forest.adapter.ts:122`) busca `variedad` con igualdad exacta case-sensitive, mientras `calcularImpactoPrediccion` (`impacto-prediccion.ts:40-50`) normaliza case-insensitive → ambos endpoints devuelven resultados distintos para el mismo lote si difiere una mayúscula. (2) `RegistroCosecha` y `Actividad(SIEMBRA/COSECHA)` no tienen validación cruzada ni sincronización.
Comportamiento esperado: Normalizar `variedad` de forma uniforme (case-insensitive) en escritura, entrenamiento, `/estimacion` e `/impacto`, y documentar/validar la coherencia con `Actividad`.
Código HTTP esperado: 200 (resultados consistentes)
Cómo reproducir: Guardar `variedad: "intacta"` en `RegistroCosecha` cuando el modelo tiene `"Intacta"` y comparar `GET /prediccion/estimacion` vs `GET /prediccion/impacto`.
Corrección sugerida: Reutilizar `resolverVariedadCanonica` en `RandomForestAdapter.estimar` y normalizar casing/espacios en `variables.ts` y `guardarRegistroCosecha`.
Estado: CONFIRMADO
```

```
ID: AUD-022
Módulo: reportes
Severidad: ALTA
Caso: Totales incoherentes entre `/reportes/campanas/:id/costos` y `/reportes/campanas/:id` ("Campaña completa"), y cálculo de `costoPorTonelada` usando área total de parcela.
Comportamiento actual: (1) `ReportesService.resumenCostosCampana` (`reportes.service.ts:93-96`) suma gastos en `[1970, +∞)`, mientras `reporteCampana` sin filtro (`reportes.service.ts:121-150`, JSON/PDF/Excel) recorta con `resolverPeriodo` (`periodo-reporte.ts:38-49`) a `[campana.fechaInicio, campana.fechaFin ?? max(hoy, fechaInicio)]`. Un gasto previo al inicio de la campaña (ej. compra anticipada de semilla) aparece en Costos pero desaparece del Reporte de Campaña completo. (2) `calcularResumenCostos` (`calcular-resumen-costos.ts:43-46`) estima `produccionTn = rendimientoTnHa * campana.parcela.hectareas` usando `Actividad(COSECHA)` y la superficie total de la parcela en vez de `RegistroCosecha.toneladas` / `haCosechadas`.
Comportamiento esperado: Cuando el reporte es "Campaña completa" (`porDefecto: true`), los totales de costos deben coincidir exactamente con el módulo de Costos; y si existe `RegistroCosecha.toneladas`, usar la producción real cosechada para `costoPorTonelada`.
Código HTTP esperado: 200 (cifras consistentes)
Cómo reproducir: Registrar un gasto con `fecha` 5 días antes de `campana.fechaInicio` y comparar `GET /reportes/campanas/:id/costos` vs `GET /reportes/campanas/:id`.
Corrección sugerida: No truncar `movimientosDelPeriodo` por `fechaInicio` cuando `porDefecto === true` (o incluir una sección clara de gastos pre-campaña) y priorizar `RegistroCosecha.toneladas` sobre `rendimiento * parcela.hectareas`.
Estado: CONFIRMADO
```

```
ID: AUD-023
Módulo: reportes
Severidad: ALTA
Caso: `GET /reportes/dashboard` incluye las 42 parcelas `demo_enmascarado` en `hectareasTotales` y no filtra demo/inactivas en contadores del dashboard.
Comportamiento actual: `datos-demo.ts:113-121` crea las 42 parcelas demo con `activa: true`. `ReportesPrismaQuery.hectareasTotalesActivas` (`reportes-prisma.query.ts:48-54`) suma todas las `parcelas` con `activa: true` sin excluir las demo. Además, `contarCampanasEnCurso`, `proximasCosechas`, `ultimaCosecha`, `proximaCampanaPlanificada` e `historicoRendimiento` (`reportes-prisma.query.ts:19-120`) no filtran `parcela: { activa: true }` ni `origen != 'demo_enmascarado'`. Como resultado, la web (`dashboard/page.tsx:367-370`) descarta `resumen.hectareasTotales` pero sí muestra `resumen.campanasEnCurso` junto a `conCampanaEnCurso` local, produciendo conteos contradictorios si hay parcelas inactivas o filtros.
Comportamiento esperado: Excluir parcelas/registros `demo_enmascarado` y parcelas inactivas en las métricas operativas del dashboard backend.
Código HTTP esperado: 200 (cifras reales consistentes con el frontend)
Cómo reproducir: Correr `npm run seed:demo` y consultar `GET /reportes/dashboard`: `hectareasTotales` incluye las hectáreas enmascaradas de los 42 lotes demo.
Corrección sugerida: Filtrar campañas/parcelas vinculadas exclusivamente a `demo_enmascarado` y exigir `parcela: { activa: true }` en las consultas del dashboard.
Estado: CONFIRMADO
```

```
ID: AUD-024
Módulo: prediccion
Severidad: ALTA
Caso: Fechas ISO cortas (ej. `"2026"`) provocan `HTTP 500` en `PUT /campanas/:id/registro-cosecha` y `GET /prediccion/impacto`.
Comportamiento actual: `GuardarRegistroCosechaDto` (`registro-cosecha.dto.ts:30,47`) y `ImpactoQueryDto` (`impacto-prediccion.dto.ts:34-36`) usan `@IsDateString()` sin `{ strict: true }` ni regex `YYYY-MM-DD`. Una cadena como `"2026"` pasa el DTO; luego `aDia("2026")` (`estimacion.service.ts:42-43`) hace `new Date("2026T00:00:00.000Z")` → `Invalid Date` (`NaN`). En `registro-cosecha` evade `esFechaFutura` (`NaN > x === false`) y falla en Prisma con **500**; en `/impacto`, `construirFactorFecha` (`impacto-prediccion.ts:365,375`) llama `fechaSiembra.toISOString()` lanzando `RangeError: Invalid time value` (**500**).
Comportamiento esperado: Rechazar cualquier fecha que no cumpla formato `YYYY-MM-DD` válido.
Código HTTP esperado: 400
Cómo reproducir: `GET /prediccion/impacto?lote=<id>&campana=<id>&fechaSiembra=2026` → `500 Internal Server Error`.
Corrección sugerida: Aplicar `@Matches(/^\d{4}-\d{2}-\d{2}$/)` + `@IsISO8601({ strict: true })` como ya hace `ReporteCampanaQueryDto`.
Estado: RESUELTO (Lote 1 — Fase 3, `registro-cosecha.dto.ts`, `impacto-prediccion.dto.ts` y `aDia()`)
```

```
ID: AUD-025
Módulo: contactos
Severidad: ALTA
Caso: Parámetro `?tipo=` inválido causa `HTTP 500` y se permiten contactos con `nombre` vacío o solo espacios.
Comportamiento actual: (1) `ContactosController.findAll` (`contactos.controller.ts:29-33`) recibe `@Query('tipo') tipo?: TipoContacto` sin DTO ni `ParseEnumPipe`, pasándolo directo a Prisma (`contacto.prisma.repository.ts:19`), que lanza `PrismaClientValidationError` (500). (2) `CreateContactoDto` (`create-contacto.dto.ts:10-12`) y `UpdateContactoDto` (`update-contacto.dto.ts:11-14`) solo tienen `@IsString()` en `nombre` (sin `@IsNotEmpty()`, `@MaxLength()` ni trim), permitiendo crear contactos con `nombre: ""` o `"   "`.
Comportamiento esperado: Devolver `400` ante `tipo` fuera de `TipoContacto` y ante `nombre` vacío/solo espacios.
Código HTTP esperado: 400
Cómo reproducir: `GET /contactos?tipo=INVALIDO` → `500`; `POST /contactos` con `{ "tipo": "OTRO", "nombre": "   " }` → `201`.
Corrección sugerida: Usar un `ListarContactosQueryDto` con `@IsOptional() @IsEnum(TipoContacto)`, y añadir trim + `@IsNotEmpty()` + `@MaxLength()` en los DTOs de contacto.
Estado: RESUELTO (Lote 1 — Fase 3, `ListarContactosQueryDto` + `Create/UpdateContactoDto`)
```

```
ID: AUD-026
Módulo: monitoreo
Severidad: ALTA
Caso: Desfase de zona horaria UTC vs `America/La_Paz` (UTC-4) al validar "fecha futura" y truncar fecha en suelo/clima.
Comportamiento actual: `MonitoreoService.aDia` (`monitoreo.service.ts:28-29`) toma `texto.slice(0, 10) + 'T00:00:00.000Z'` y `esFechaFutura` (`validar-monitoreo.ts:50-54`) compara contra `new Date()` en UTC. Entre las **20:00 y 23:59 hora de Bolivia (UTC-4)**, el servidor ya está en el día siguiente en UTC: (a) permite registrar monitoreo para el día siguiente local sin bloquearlo como futuro; (b) si el cliente manda `new Date().toISOString()` a las 22:00 hora local, los primeros 10 caracteres corresponden a mañana y el registro queda guardado en el día equivocado. Además `@IsDateString()` sin `{ strict: true }` convierte `"2026-02-30"` en `2026-03-02`. *(El mismo desfase UTC aplica a `validar-registro-cosecha.ts:14-16` y `validar-fechas-campana.ts:4-5`.)*
Comportamiento esperado: Evaluar "hoy" en zona `America/La_Paz` (`UTC-4`) al comparar fechas calendario y validar calendario estricto `YYYY-MM-DD`.
Código HTTP esperado: 400 (cuando es fecha futura local o fecha inexistente como `2026-02-30`)
Cómo reproducir: A las 22:00 hora Bolivia del 14/11, enviar `POST /monitoreo/clima` con `fecha: "2026-11-15"` → lo acepta (`201`) pese a ser mañana localmente.
Corrección sugerida: Calcular el día actual en `America/La_Paz` (UTC-4 fijo en Bolivia, sin DST) para `esFechaFutura`, y validar fechas con `@IsISO8601({ strict: true })`.
Estado: CONFIRMADO
```

```
ID: AUD-027
Módulo: monitoreo
Severidad: ALTA
Caso: Sobreescritura silenciosa de registros de clima (`upsert`) borrando la autoría original sin historial.
Comportamiento actual: `MonitoreoPrismaRepository.guardarClima` (`monitoreo.prisma.repository.ts:33-40`) hace `upsert` por `(parcelaId, fecha)` sobreescribiendo `condicion`, `lluviaMm`, `notas` **y `registradoPorId`** (`schema.prisma:408-422` no tiene `updatedAt` ni bitácora). Cualquier `OPERATIVO` o `JEFE` puede pisar un registro de clima cargado por otro usuario sin dejar rastro, y el endpoint devuelve `201 Created` incluso al actualizar.
Comportamiento esperado: Conservar el registro de quién y cuándo modificó (o exigir endpoint explícito de edición con motivo, alineado con T1.8).
Código HTTP esperado: 200 (en actualización) o trazabilidad de cambios
Cómo reproducir: Usuario A hace `POST /monitoreo/clima` para hoy; Usuario B hace `POST /monitoreo/clima` para hoy: `registradoPorId` pasa a ser Usuario B y el valor previo se pierde sin rastro.
Corrección sugerida: Agregar `actualizadoPorId`/`updatedAt` (o bitácora / historial) y documentar/restringir la sobreescritura.
Estado: CONFIRMADO
```

```
ID: AUD-028
Módulo: auth
Severidad: ALTA
Caso: Fuga de enumeración de usuarios en `POST /auth/recuperar-password` y ausencia de rate limiting global en endpoints públicos de auth.
Comportamiento actual: (1) `AuthService.solicitarRecuperacionPassword` (`auth.service.ts:172-201`) retorna `{ mensaje }` cuando el email no existe o está `PENDIENTE`, pero retorna `{ mensaje, proveedor: 'gmail' | 'supabase' | 'desarrollo' }` cuando la cuenta existe y está `ACTIVO`, permitiendo enumerar correos válidos en producción. (2) No existe `@nestjs/throttler` ni `express-rate-limit` en `apps/api/package.json`: `/auth/login`, `/auth/solicitar-acceso` y `/auth/recuperar-password` admiten fuerza bruta ilimitada. (3) En `notificacion-correo.service.ts:337-371` + `auth.service.ts:228-257`, el flujo con token de Supabase no verifica un uso único (`huella`), por lo que un token de recuperación de Supabase puede reutilizarse mientras no expire.
Comportamiento esperado: Respuesta idéntica independientemente de si el email existe, rate limiting en endpoints sensibles de auth y un solo uso en ambos flujos de reset.
Código HTTP esperado: 200 (respuesta homogénea) / 429 (ante abuso)
Cómo reproducir: `POST /auth/recuperar-password` con un correo registrado vs uno inexistente y comparar la presencia de la propiedad `proveedor` en el JSON.
Corrección sugerida: Eliminar `proveedor` de la respuesta pública de `recuperar-password` (salvo en `NODE_ENV === 'development'`), aplicar `@nestjs/throttler` en rutas públicas de auth y revocar/invalidar tras el primer uso en el camino Supabase.
Estado: CONFIRMADO
```

```
ID: AUD-029
Módulo: auth
Severidad: ALTA
Caso: Política de contraseñas sin límite máximo (`bcrypt` 72 bytes / DoS), contraseñas de solo espacios y `nombre` vacío en registro/perfil.
Comportamiento actual: (1) `RegisterDto` (`register.dto.ts:15-16`), `SolicitarAccesoDto` (`solicitar-acceso.dto.ts:25-26`) y `RestablecerPasswordDto` (`recuperar-password.dto.ts:17-18`) solo exigen `@IsString() @MinLength(6)`: permiten `"      "` (6 espacios) y payloads de hasta varios MB que saturan CPU en `bcrypt` (además `bcrypt` trunca silenciosamente a 72 bytes). (2) `RegisterDto.nombre` (`register.dto.ts:7-8`) no tiene `@IsNotEmpty()`, y `SolicitarAccesoDto`/`ActualizarPerfilDto` no hacen trim previo, guardando `nombre: ""` al pasar `"   "`. (3) `NotificacionCorreoService.enviarCorreoAprobacion` (`notificacion-correo.service.ts:223`) interpola `nombreCompleto` en HTML sin escapar etiquetas.
Comportamiento esperado: Limitar contraseña a 6–72 caracteres sin ser solo espacios, exigir `nombre` no vacío tras trim y escapar HTML en correos.
Código HTTP esperado: 400
Cómo reproducir: `POST /auth/solicitar-acceso` con `{ nombre: "   ", email: "a@b.com", password: "      " }`.
Corrección sugerida: Añadir `@MaxLength(72)` y validación no-solo-espacios a contraseñas, `@Transform` trim + `@IsNotEmpty()` + `@MaxLength(100)` a nombres, y escape HTML en plantillas de correo.
Estado: CONFIRMADO
```

---

### Severidad MEDIA

```
ID: AUD-030
Módulo: parcelas
Severidad: MEDIA
Caso: Coordenadas de polígono `null`, no numéricas, fuera de rango geográfico (`[-180,180] x [-90,90]`), invertidas `[lat, lng]`, sin límite de vértices ni área máxima.
Comportamiento actual: `PoligonoDto` (`poligono.dto.ts:26-27`) solo valida `@IsArray() coordinates`. `ParcelasService.construirYValidarPoligono` (`parcelas.service.ts:214-254`) no valida que cada vértice tenga 2 números finitos dentro de `lng ∈ [-180, 180]`, `lat ∈ [-90, 90]`, ni limita `anillo.length` o área máxima (y `turf.kinks`/`turf.intersect` no están en `try/catch`). Enviar `coordinates: [[null, null, null, null]]` o vértices interiores string provoca **HTTP 500** (`TypeError` o `NaN` en `hectareas`, pues `NaN <= 0` es `false` en `L58,123`).
Comportamiento esperado: Validar estructura estricta `[lng, lat]` finitos en rango válido, limitar cantidad razonable de vértices/área y devolver `400` ante geometría inválida.
Código HTTP esperado: 400
Cómo reproducir: `POST /parcelas` con `poligono: { type: "Polygon", coordinates: [[null, null, null, null]] }` → `500`.
Corrección sugerida: Validar cada par `[lng, lat]` con `Number.isFinite` y límites geográficos en `construirYValidarPoligono`, envolver llamadas Turf en `try/catch` → `400` y fijar tope de vértices/hectáreas.
Estado: RESUELTO (Lote 1 — Fase 3, `validarCoordenadasPoligono` con tope `MAX_VERTICES_POLIGONO = 1000` / D6)
```

```
ID: AUD-031
Módulo: parcelas
Severidad: MEDIA
Caso: Reactivar una parcela desactivada omite la detección de superposición, y modificar polígono altera métricas históricas de campañas cerradas.
Comportamiento actual: (1) En `ParcelasService.update` (`parcelas.service.ts:120-129`), `detectarSuperposicion` solo corre cuando llega `dto.poligono`; si se reactiva (`{ activa: true }`) sin reenviar polígono, no advierte superposiciones con parcelas creadas mientras estuvo inactiva. (2) Editar el polígono de una parcela que ya tiene campañas/cosechas cambia `parcela.hectareas`, modificando retroactivamente `costoPorHa`, `produccionTn` y `costoPorTonelada` en `reportes` (`calcular-resumen-costos.ts:45,57`) y `public` (`public.service.ts:86,171`).
Comportamiento esperado: Re-ejecutar `detectarSuperposicion` al reactivar una parcela y advertir (o congelar/restringir) el cambio de polígono cuando existen campañas `EN_CURSO` o `COSECHADA`.
Código HTTP esperado: 200 con `advertencia` (reactivación) / 409 o `advertencia` (edición de polígono con historial)
Cómo reproducir: Desactivar Parcela A, crear Parcela B superpuesta, reactivar Parcela A con `PATCH { activa: true }`: no devuelve `advertencia`.
Corrección sugerida: Ejecutar `detectarSuperposicion` también cuando `!actual.activa && seraActiva && actual.poligono`, y advertir si la parcela tiene campañas históricas al redibujar polígono.
Estado: CONFIRMADO
```

```
ID: AUD-032
Módulo: parcelas
Severidad: MEDIA
Caso: Subir/editar fotos en parcelas inactivas, verificación débil de contenido Base64/magic bytes y conteo no atómico del límite de 8 fotos.
Comportamiento actual: (1) `ParcelasService.{agregarFoto,actualizarFoto,eliminarFoto}` (`parcelas.service.ts:163-212`) permiten operar sobre parcelas con `activa: false` (aunque `PublicService` las oculta). (2) `validar-foto-parcela.ts:4-5` solo comprueba prefijo `data:image/(jpeg|jpg|png|webp);base64,` y caracteres `[A-Za-z0-9+/=]+` sin magic bytes ni longitud múltiplo de 4 (acepta `====`). (3) `agregarFoto` (`L169`) descarga todas las imágenes completas (`listarFotos`) solo para hacer `.length >= 8`, sin lock/transacción.
Comportamiento esperado: Bloquear carga de fotos en parcelas inactivas, usar `count` en BD y verificar magic bytes mínimos del buffer decodificado.
Código HTTP esperado: 400 / 409
Cómo reproducir: `POST /parcelas/:id/fotos` con `imagenData: "data:image/png;base64,===="` en una parcela inactiva → `201`.
Corrección sugerida: Comprobar magic bytes JPEG/PNG/WEBP al decodificar, exigir `parcela.activa` y usar `count` para el límite de fotos.
Estado: CONFIRMADO
```

```
ID: AUD-033
Módulo: auth
Severidad: MEDIA
Caso: Carrera TOCTOU en `aprobarSolicitud` / `rechazarSolicitud` y falta de `@Transform` trim en DTOs de email.
Comportamiento actual: (1) `UsuarioPrismaRepository.{aprobar,eliminarPorId}` (`usuario.prisma.repository.ts:49-59`) filtran solo por `{ id }` sin `estado: PENDIENTE` y sin capturar `P2025`, pudiendo lanzar `500` ante dos aprobaciones/rechazos concurrentes. (2) Los DTOs de login/register/solicitud/recuperación no hacen `.trim()` en `email` antes de `@IsEmail()`, devolviendo `400` si el usuario deja un espacio al final al copiar/pegar.
Comportamiento esperado: Filtrar actualización/borrado por `{ id, estado: PENDIENTE }` devolviendo `409`/`404`, y recortar espacios en `email` en el DTO.
Código HTTP esperado: 409 / 404 (concurrencia); 200/201 (email con espacios)
Cómo reproducir: `POST /auth/login` con `{ email: " jefe@agroan.com ", password: "..." }` → `400`.
Corrección sugerida: Añadir `@Transform` trim en `email` y restringir `where: { id, estado: PENDIENTE }` manejando `P2025`.
Estado: CONFIRMADO
```

```
ID: AUD-034
Módulo: actividades
Severidad: MEDIA
Caso: Textos vacíos/espacios, ausencia de `@MaxLength`, `motivoCorreccion` permitido en no-correcciones y falta de restricción de rol/propiedad al corregir.
Comportamiento actual: `CreateActividadDto` (`create-actividad.dto.ts`) no tiene `@IsNotEmpty()`, trim ni `@MaxLength()` en `descripcion`, `insumo`, `unidad`, `maquinariaUtilizada` ni `motivoCorreccion`. Acepta `descripcion: "   "`, `motivoCorreccion: "   "` en una corrección, o `motivoCorreccion` en una actividad normal. Además, cualquier `OPERATIVO` puede corregir actividades registradas por otro usuario o por el `JEFE`.
Comportamiento esperado: Exigir `descripcion` no vacía, rechazar `motivoCorreccion` vacío o fuera de correcciones, acotar largos con `@MaxLength`, y definir si `OPERATIVO` puede corregir actividades del `JEFE`.
Código HTTP esperado: 400 / 403
Cómo reproducir: `POST /actividades` con `{ ..., descripcion: "   ", motivoCorreccion: "no soy correccion" }` → `201`.
Corrección sugerida: Añadir `@Transform` trim, `@IsNotEmpty()` y `@MaxLength` en `CreateActividadDto`, validar coherencia mutua entre `correccionDeId` y `motivoCorreccion`, y confirmar regla de corrección por rol.
Estado: RESUELTO (Lote 1 — Fase 5: límites `@MaxLength`, trim, `@IsNotEmpty()` y cruce `motivoCorreccion`/`correccionDeId`; pendiente regla de rol `OPERATIVO` vs `JEFE`)
```

```
ID: AUD-035
Módulo: integridad
Severidad: MEDIA
Caso: `verificarGlobal` carga todas las filas con `include: { correcciones }` sin índice ni batching, y faltan índices/constraints defensivos en `actividades`.
Comportamiento actual: (1) `ActividadPrismaRepository.findTodasOrdenadas` (`actividad.prisma.repository.ts:40-46`) trae 100% de filas en memoria con `include: { correcciones: { select: { id: true } } }` aunque `IntegridadService` no usa `vigente`, y `actividades.correccionDeId` no tiene índice en BD (`schema.prisma:196`). (2) `actividades.hashAnterior` tampoco tiene índice/restricción única de apoyo en BD, y `id`/`createdAt` no forman parte de los 15 campos hasheados (no detectable si se alteran en SQL, aunque documentado).
Comportamiento esperado: Omitir `include: { correcciones }` en las consultas de `IntegridadService` (o procesar por lotes con cursor) y agregar índices en `correccionDeId` y `hashAnterior`.
Código HTTP esperado: 200 (con menor consumo de memoria/latencia)
Cómo reproducir: Inspección de `actividad.prisma.repository.ts:40-46` y `schema.prisma:196-219`.
Corrección sugerida: Agregar un método ligero `findTodasParaIntegridad` sin `include: { correcciones }` (o paginado por `secuencia`) y crear índices sobre `correccionDeId` y `hashAnterior`.
Estado: CONFIRMADO
```

```
ID: AUD-036
Módulo: costos
Severidad: MEDIA
Caso: Modificar `unidad` o `tipo` de un insumo con gastos ya registrados, y agregar precios a insumos inactivos.
Comportamiento actual: `InsumosService.update` (`insumos.service.ts:46-53`) permite cambiar `unidad` (ej. de `kg` a `bolsa 50kg`) y `tipo` aunque existan precios y gastos históricos (`Gasto` no guarda copia de `unidad`). Asimismo, `agregarPrecio` (`L61-72`) permite agregar precios a un insumo `activo: false`.
Comportamiento esperado: Bloquear el cambio de `unidad`/`tipo` una vez que el insumo tiene gastos o precios asociados (o advertir/versionar), y bloquear nuevos precios en insumos inactivos.
Código HTTP esperado: 409
Cómo reproducir: Crear insumo en `kg` → registrar un gasto → `PATCH /insumos/:id` con `{ unidad: "L" }` → `200`, distorsionando la unidad de los gastos previos.
Corrección sugerida: Comprobar en `InsumosService.update` si el insumo tiene gastos/precios antes de permitir cambiar `unidad` o `tipo`, y validar `insumo.activo` en `agregarPrecio`.
Estado: CONFIRMADO
```

```
ID: AUD-037
Módulo: costos
Severidad: MEDIA
Caso: `PATCH /gastos/:id` de un gasto de catálogo permite cambiar `fecha` sin recalcular precio, y dualidad `monto` + `insumoId` omite validadores.
Comportamiento actual: (1) En `GastosService.editar` (`gastos.service.ts:84-100`), si un gasto viene de catálogo (`insumoId !== null`), se bloquea editar `monto` y `categoria`, pero **sí permite cambiar `fecha`** sin verificar si el insumo tenía precio vigente en la nueva fecha ni actualizar `precioUnitario`/`monto`. (2) En `CreateGastoDto` (`create-gasto.dto.ts:49-56`), enviar simultáneamente `insumoId` y `monto` (incluso `monto: -100` o `"abc"`) no se rechaza sino que se ignora silenciosamente. (3) Enviar `insumoId: ""` cae en la rama manual por ser falsy.
Comportamiento esperado: Rechazar `fecha` en `PATCH` si cambia la vigencia de precio (o recalcular), y rechazar cuando se envíen ambos `insumoId` y `monto` (o `insumoId: ""`).
Código HTTP esperado: 400
Cómo reproducir: `POST /gastos` con `{ insumoId: "<id>", cantidad: 2, monto: -999, categoria: "INSUMOS", ... }` → se ignora `monto: -999` y devuelve `201`.
Corrección sugerida: Validar exclusión mutua entre `insumoId` y `monto` en `GastosService.crear`, añadir `@IsNotEmpty()` a `insumoId` y recalcular o bloquear cambio de `fecha` en gastos vinculados a insumo.
Estado: CONFIRMADO
```

```
ID: AUD-038
Módulo: costos
Severidad: MEDIA
Caso: Duplicados de nombre en insumos por mayúsculas/acentos, uso de `Float` con deriva IEEE-754 y ausencia de trazabilidad de usuario en ediciones/anulaciones de gastos y presupuestos.
Comportamiento actual: (1) `InsumoPrismaRepository.findByNombre` (`insumo.prisma.repository.ts:47-53`) compara por igualdad exacta tras `trim()`, permitiendo `"Urea"` y `"urea"` o `"Úrea"`. (2) Todas las columnas monetarias en `schema.prisma` (`261,277,284,285,305`) son `Float` sin `@Max`, y `redondear` (`shared/numeros.ts:2-5`) sufre deriva binaria (`redondear(1.005) === 1`). (3) `Gasto` no registra `anuladoPorId`, `editadoPorId` ni `pagadoEn`, permitiendo además retroceder `PAGADO → COMPROMETIDO` sin rastro; `Presupuesto` tampoco registra `actualizadoPorId`.
Comportamiento esperado: Normalizar unicidad de insumos, acotar montos máximos razonables y guardar auditoría mínima de quién anula/edita un gasto.
Código HTTP esperado: 409 (duplicado) / 400 (monto extremo)
Cómo reproducir: `POST /insumos` con `{ nombre: "urea", ... }` teniendo `"Urea"` → `201`.
Corrección sugerida: Normalizar nombres de insumo, agregar `@Max` en montos/precios y añadir `anuladoPorId` (y opcionalmente bitácora T2.2) antes de la entrega final.
Estado: CONFIRMADO
```

```
ID: AUD-039
Módulo: monitoreo
Severidad: MEDIA
Caso: Falta de cota superior en `nitrogeno`, `fosforo`, `potasio` y `lluviaMm`, inconsistencia `LLUVIA_FUERTE` con `0 mm` / `GRANIZO` con `lluviaMm > 0`, y consulta `GET /monitoreo/suelo?desde=` ignorada.
Comportamiento actual: (1) `validar-monitoreo.ts:11-47` valida mínimos `>= 0` pero no pone cota máxima física (acepta `lluviaMm: 999999` o `1e100` ppm). (2) Permite `condicion: "LLUVIA_FUERTE"` con `lluviaMm: 0`, mientras bloquea `GRANIZO` con `lluviaMm > 0` (`CON_LLUVIA` solo incluye `LLUVIA_LIGERA` y `LLUVIA_FUERTE`). (3) `GET /monitoreo/suelo` acepta el query param `desde` de `ListarMonitoreoQueryDto` (`monitoreo.controller.ts:30-32`) y lo ignora silenciosamente.
Comportamiento esperado: Acotar máximos físicamente plausibles, definir regla consistente para `GRANIZO` y `LLUVIA_FUERTE` con `0 mm`, y separar los Query DTOs de suelo y clima.
Código HTTP esperado: 400
Cómo reproducir: `POST /monitoreo/clima` con `{ ..., condicion: "LLUVIA_FUERTE", lluviaMm: 0 }` → `201`, mientras con `GRANIZO` + `lluviaMm: 5` → `400`.
Corrección sugerida: Ajustar `validar-monitoreo.ts` (permitir `lluviaMm` opcional en `GRANIZO`, bloquear `0` en `LLUVIA_FUERTE` o advertir, poner tope físico ej. `lluviaMm <= 1500`) y crear DTO propio para `GET /monitoreo/suelo`.
Estado: CONFIRMADO
```

```
ID: AUD-040
Módulo: auth
Severidad: MEDIA
Caso: Restablecer contraseña vía `POST /auth/restablecer-password` no invalida JWTs de sesión emitidos previamente.
Comportamiento actual: `AuthService.login` (`auth.service.ts:285-289`) emite `{ sub, email, rol }` (sin `tokenVersion` ni `passwordChangedAt`), y `JwtStrategy.validate` (`jwt.strategy.ts:31-56`) solo valida que el usuario exista y esté `ACTIVO`. Tras cambiar la contraseña, los tokens viejos siguen funcionando hasta que expiren (1 día por defecto).
Comportamiento esperado: Invalidar las sesiones activas tras un restablecimiento de contraseña (p. ej. verificando `iat` vs `passwordUpdatedAt` o `tokenVersion`).
Código HTTP esperado: 401 (con el token anterior tras el cambio de contraseña)
Cómo reproducir: Login → guardar `accessToken` → completar flujo `recuperar-password` + `restablecer-password` → usar el `accessToken` viejo en `GET /auth/me` → responde `200 OK`.
Corrección sugerida: Guardar `passwordUpdatedAt` (o `tokenVersion`) en `Usuario` y rechazar en `JwtStrategy.validate` los tokens cuyo `iat * 1000 < usuario.passwordUpdatedAt.getTime()`.
Estado: CONFIRMADO
```

```
ID: AUD-041
Módulo: prediccion
Severidad: MEDIA
Caso: `verificarPredictores` basado en lista negra frágil, `hashDatos` nunca comparado para detectar modelo desactualizado y sin advertencia de extrapolación numérica.
Comportamiento actual: (1) `verificarPredictores` (`variables.ts:23-68`) usa una lista negra de 16 subcadenas (`CAMPOS_PROHIBIDOS`); cualquier predictor post-siembra nuevo con nombre no listado (ej. `humedad_grano`, `riego`, `granizo`, `yield`) pasaría sin error. (2) `hashDatos` se calcula y guarda en `modelos_ia`, pero nunca se compara contra los datos vigentes al consultar `/estimacion`, `/impacto` o `/modelos` para avisar que el modelo está desactualizado. (3) No se guardan rangos mín/máx de entrenamiento (`haSembradas`, `diasSiembra`) para advertir extrapolación en predicciones fuera de dominio.
Comportamiento esperado: Usar lista blanca estricta en `verificarPredictores`, comparar `hashDatos` para exponer `desactualizado: boolean` y advertir si `haSembradas`/`diasSiembra` salen del rango entrenado.
Código HTTP esperado: 200 (con advertencia) / Error de regla de dominio para lista blanca
Cómo reproducir: `GET /prediccion/impacto?...&haSembradas=5000` → responde sin advertencia de extrapolación.
Corrección sugerida: Cambiar `verificarPredictores` a lista blanca (`ha_sembradas`, `dias_siembra`, `lag_1`, prefijo `variedad=`), calcular y comparar `hashDatos` en consultas y guardar `min/max` en `Codificador`.
Estado: CONFIRMADO
```

```
ID: AUD-042
Módulo: reportes
Severidad: MEDIA
Caso: Celdas de texto en exportación Excel sin neutralización de inyección de fórmulas (`=`, `+`, `-`, `@`) y consultas sin límite en PDF/Excel.
Comportamiento actual: (1) `celdaTexto` (`exportar-reporte-excel.ts:19-31`) pasa strings de usuario (`parcela.nombre`, `actividad.descripcion`, `insumo`, `responsableNombre`) sin prefijar apóstrofe si comienzan con `=`, `+`, `-`, `@`, `\t` o `\r` (riesgo de CSV/Excel formula injection al reexportar o editar en hojas de cálculo). (2) `movimientosDelPeriodo` e `historicoRendimiento` (`reportes-prisma.query.ts:19-46,151-186`) no tienen límite de filas y cargan todo en memoria para `pdfmake`/`write-excel-file`.
Comportamiento esperado: Sanitizar prefijos de fórmula en texto exportado a Excel y acotar/paginar consultas grandes.
Código HTTP esperado: 200 (con celdas neutralizadas)
Cómo reproducir: Crear actividad con `descripcion: "=HYPERLINK(\"http://evil\",\"click\")"` y descargar `GET /reportes/campanas/:id/excel`.
Corrección sugerida: Prefijar `'` en `celdaTexto` cuando el texto recortado empiece por `=`, `+`, `-`, `@`, `\t` o `\r`.
Estado: CONFIRMADO
```

---

### Severidad BAJA

```
ID: AUD-043
Módulo: transversal
Severidad: BAJA
Caso: Swagger (`/docs`) y falta de cabeceras `helmet` / `X-Content-Type-Options: nosniff` en producción y omisión de `@Roles` explícito en algunos GET.
Comportamiento actual: (1) `main.ts:45-52` habilita Swagger UI en `/docs` incluso con `NODE_ENV === 'production'`. (2) `PublicController.obtenerFoto` (`public.controller.ts:31-34`) no envía `X-Content-Type-Options: nosniff`, y `/public/parcelas` y `/public/parcelas/:id` no usan `Cache-Control`. (3) `GET /parcelas`, `GET /parcelas/:id`, `GET /cultivos`, `GET /campanas`, `GET /campanas/:id`, `GET /contactos`, `GET /contactos/:id` y `GET /prediccion` omiten `@Roles(...)` explícito (el último además omite `RolesGuard` a nivel de clase, aunque todos los GET actuales son para los 3 roles).
Comportamiento esperado: Desactivar Swagger en producción (o protegerlo), agregar `nosniff` en fotos públicas y declarar `@Roles(Rol.JEFE, Rol.CONTABILIDAD, Rol.OPERATIVO)` explícitamente como en `monitoreo`.
Código HTTP esperado: N/A (hardening)
Cómo reproducir: Inspección de `main.ts:45-52`, `public.controller.ts:31-34` y `prediccion.controller.ts:31,41`.
Corrección sugerida: Condicionar Swagger a `!enProduccion` (o variable de entorno), añadir `nosniff` en `obtenerFoto` y explicitar `@Roles` en todos los endpoints autenticados.
Estado: CONFIRMADO
```

```
ID: AUD-044
Módulo: parcelas
Severidad: BAJA
Caso: No existe advertencia geográfica cuando una parcela está fuera de Bolivia / Pailón Sur.
Comportamiento actual: `ParcelasService.construirYValidarPoligono` (`parcelas.service.ts:214-254`) no verifica si las coordenadas del polígono caen dentro del territorio boliviano o de la zona de operación.
Comportamiento esperado: Mostrar una `advertencia` informativa (sin bloquear) si el centroide cae fuera de Bolivia (útil para detectar coordenadas invertidas `[lat, lng]` en campo).
Código HTTP esperado: 201 / 200 con `advertencia`
Cómo reproducir: Crear parcela con coordenadas `[ -17.7, -63.1 ]` (invertidas `[lat, lng]`, ubicadas en el Atlántico / África).
Corrección sugerida: Agregar comprobación de bounding box de Bolivia (o advertencia en `detectarCoordenadasSospechosas`) retornándola en `advertencia`.
Estado: CONFIRMADO
```

```
ID: AUD-045
Módulo: costos
Severidad: BAJA
Caso: Query booleans en `GET /gastos` y `GET /insumos` convierten strings inválidos silenciosamente en `false`, y listados sin paginación.
Comportamiento actual: `ListarGastosQueryDto.incluirAnulados` (`listar-gastos-query.dto.ts:14-19`) y `ListarInsumosQueryDto.soloActivos` (`listar-insumos-query.dto.ts:14`) usan `@Transform(({ value }) => value === 'true' || value === true)`. Valores como `?incluirAnulados=si` se convierten en `false` sin error. Además, `GET /gastos`, `GET /insumos`, `GET /actividades`, `GET /monitoreo/suelo` y `GET /monitoreo/clima` retornan todos los registros sin paginación.
Comportamiento esperado: Aceptar solo `'true'/'false'` (o `'1'/'0'`) y planificar paginación opcional cuando crezcan los volúmenes.
Código HTTP esperado: 400 (boolean inválido)
Cómo reproducir: `GET /gastos?campanaId=<id>&incluirAnulados=cualquiercosa` → responde `200` tratando el parámetro como `false`.
Corrección sugerida: Validar booleans de query con `@IsBooleanString()` antes de transformar o transformador estricto.
Estado: CONFIRMADO
```

```
ID: AUD-046
Módulo: contactos
Severidad: BAJA
Caso: Sin validación de formato de teléfono ni control de duplicados en `Contactos`.
Comportamiento actual: `CreateContactoDto.telefono` (`create-contacto.dto.ts`) solo usa `@IsOptional() @IsString()`, aceptando texto arbitrario o `""`, y no se validan contactos duplicados por correo/teléfono/nombre.
Comportamiento esperado: Validar longitud/caracteres razonables en `telefono` y advertir o normalizar cadenas vacías a `null`.
Código HTTP esperado: 400
Cómo reproducir: `POST /contactos` con `{ tipo: "COMPRADOR", nombre: "Juan", telefono: "no-es-telefono" }` → `201`.
Corrección sugerida: Añadir `@MaxLength(30)` y regex flexible de teléfono (`/^[\d\s+\-().]{6,30}$/`), convirtiendo `""` tras trim a `null`.
Estado: CONFIRMADO
```

```
ID: AUD-047
Módulo: prediccion / reportes
Severidad: BAJA
Caso: En exportación PDF/Excel, campañas `PLANIFICADA` con `fechaFin = null` muestran etiqueta `"En curso"`.
Comportamiento actual: `exportar-reporte-pdf.ts:387` y `exportar-reporte-excel.ts:148` muestran `'En curso'` cuando `fechaFin` es `null`, sin distinguir `PLANIFICADA` de `EN_CURSO`.
Comportamiento esperado: Mostrar `'Sin fecha de fin'` si el estado es `PLANIFICADA` y `'En curso'` solo si es `EN_CURSO`.
Código HTTP esperado: 200
Cómo reproducir: Exportar a PDF/Excel una campaña `PLANIFICADA` sin `fechaFin`.
Corrección sugerida: Consultar `reporte.campana.estado` al formatear el texto de `fechaFin === null`.
Estado: CONFIRMADO
```

*(Todas las fichas `AUD-001`..`AUD-047` corresponden exactamente con el resumen ejecutivo de la Sección 1.)*

---

## 4. Lista de validaciones ya cubiertas (`OK`)

Evidencia verificada de controles que **sí** están implementados correctamente en el backend:

| Módulo | Qué está bien validado | Evidencia exacta en el código |
|---|---|---|
| **Transversal** | `ValidationPipe` global con `whitelist: true, transform: true, forbidNonWhitelisted: true` y límite 5 MB activo también en Vercel (`handler` llama a `crearApp()`). | `apps/api/src/main.ts:34-43, 68-75` |
| **Transversal** | Único SQL crudo totalmente parametrizado (`pg_advisory_xact_lock` con constante `851204`); cero `$queryRawUnsafe`/`$executeRawUnsafe`. | `actividad.prisma.repository.ts:63` |
| **Transversal** | Matriz RBAC de los 15 controllers consistente con `GUIA_ESTUDIO_SISTEMA_AGRITRACK.md` (ej. `OPERATIVO` bloqueado con 403 en `costos`, `integridad`, `reportes`, `contactos` escritura). | Todos los `*.controller.ts` verificados |
| **Auth** | `JwtStrategy.validate` consulta la BD en cada request, rechaza inexistentes y `PENDIENTE` (`401`), toma el `rol` actual de BD (inmune a escalada con token viejo) y bloquea tokens `purpose: 'password-reset'`. | `jwt.strategy.ts:31-56`, `tokens.ts:4-6` |
| **Auth** | Login valida contraseña antes de verificar `PENDIENTE` (`403`), evitando filtrar si la contraseña era válida. | `auth.service.ts:265-283` |
| **Auth** | Recuperación interna usa token firmado a 30 min con `purpose: 'password-reset'` y `huella` SHA-256 de `passwordHash` (de un solo uso al cambiar la clave); bloquea cuentas `PENDIENTE` y solo retorna link de dev en `NODE_ENV=development`. | `auth.service.ts:179-248`, `tokens.ts:12-14` |
| **Auth** | Duplicado de email en `register`/`solicitar-acceso` es case-insensitive y captura `P2002 → 409`. `rechazarSolicitud` impide borrar usuarios `ACTIVO` (`400`). `PATCH /auth/perfil` bloquea campos extra (`rol`, `estado`, `email`). | `auth.service.ts:47,66,91-134`, `usuario.prisma.repository.ts:18,40-45` |
| **Parcelas** | Polígono valida `type === 'Polygon'`, 1 solo anillo (sin huecos), `>= 4` puntos, anillo cerrado, auto-intersección (`turf.kinks`) y área `> 0`; detecta superposición `> 1 m²` con aviso. | `poligono.dto.ts:11`, `parcelas.service.ts:58-62,217-288` |
| **Parcelas** | Nombre duplicado entre parcelas activas es case-insensitive y normaliza espacios internos (`409`); no bloquea reusar nombre de parcela inactiva. | `validar-parcela.ts:4-25` |
| **Parcelas** | No permite desactivar parcela con campaña `EN_CURSO` (`409`); no permite `disponibleParaPreventa = true` en parcela inactiva (`400`). | `parcelas.service.ts:91-103,143-155`, `parcela.prisma.repository.ts:33-38` |
| **Parcelas / Fotos** | Bloquea SVG/HTML (solo `jpeg/jpg/png/webp`), limita Data URL a 2M chars y máximo 8 fotos por parcela, y valida propiedad `foto.parcelaId === parcelaId` contra IDOR (`404`). | `validar-foto-parcela.ts:1-53`, `parcelas.service.ts:190-210` |
| **Cultivos** | No existe endpoint para borrar o desactivar cultivos. | `cultivos.controller.ts:15-28` |
| **Campañas** | `fechaFin < fechaInicio` bloqueado (`400`); solapamiento de fechas (incluyendo el mismo día borde y `fechaFin: null` como infinito abierto) validado en `POST` y `PATCH`; doble `EN_CURSO` bloqueado en app y por índice único parcial en BD; `UpdateCampanaDto` impide mutar `cultivoId`/`parcelaId`. | `validar-fechas-campana.ts:8-59`, `campanas.service.ts:71-118`, `migration.sql:161` |
| **Actividades** | `responsableId` tomado del JWT (`@CurrentUsuario`), nunca del body; `COSECHA` exige `rendimientoTnHa > 0`; `cantidad` rechaza `<= 0`, `NaN` e `Infinity`. | `actividades.controller.ts:41-47`, `create-actividad.dto.ts:37-40,61-64` |
| **Actividades / Integridad** | `Actividad` es inmutable (sin endpoints/métodos `update`/`delete`); `canonicalizarActividad` usa `JSON.stringify` determinista en orden fijo de 15 campos con fecha ISO UTC; todas las rutas de inserción (incluidas correcciones y `seed.ts`) usan `pg_advisory_xact_lock(851204)`. | `canonicalizar-actividad.ts:26-48`, `actividad.prisma.repository.ts:57-101`, `seed.ts` |
| **Integridad** | `verificarGlobal` detecta `UPDATE` en cualquiera de los 15 campos hasheados, `DELETE` de filas `1..N-1`, alteraciones de `secuencia` y alteraciones de `hashAnterior`. | `integridad.service.ts:43-64`, `cadena-integridad.integration-spec.ts` |
| **Costos** | `registradoPorId` tomado del JWT; precios e importes rechazan `<= 0`, `NaN`, `Infinity` y exceso de decimales; `Gasto` de catálogo congela `precioUnitario` y `monto` al registrar (inmune a cambios retroactivos o desactivación); insumo inactivo rechazado (`400`); `anulado` no se puede editar ni volver a anular (`409`); motivo mínimo 5 chars tras trim; `PATCH /gastos/:id` rechaza cambio de `campanaId`; `calcularResumenCostos` protege divisiones por cero (`hectareas <= 0`, `produccionTn <= 0`). | `gastos.service.ts`, `insumos.service.ts`, `anular-gasto.dto.ts`, `calcular-resumen-costos.ts:31-63` |
| **Monitoreo** | Suelo valida `pH` (0–14), `humedad` (0–100), `materiaOrganica` (0–100), N/P/K `>= 0` y exige al menos un valor (`400`); `lluviaMm` rechaza `< 0` y valores positivos en días no lluviosos; no existen endpoints `PATCH`/`DELETE`. | `validar-monitoreo.ts:11-47`, `monitoreo.controller.ts:24-62` |
| **Predicción / Cosecha** | `RegistroCosecha` valida `haSembradas > 0`, `haCosechadas > 0`, `haCosechadas <= haSembradas`, `toneladas >= 0`, `fechaCosecha > fechaSiembra` y bloqueo de `origen` desde el cliente (`400`). `EntrenamientoService` exige `>= 2` campañas con cosecha (`409`) y `>= 3` para activación (`decidirActivacion`), aislando modelos `demo_enmascarado` de `activo`. | `validar-registro-cosecha.ts`, `activacion.ts:16-40`, `registro-cosecha.dto.ts` |
| **Reportes** | Campaña inexistente → `404`; rango `desde > hasta` → `400`; estados vacíos (sin gastos/actividades/cosecha/presupuesto) renderizan sin `NaN` ni caídas en JSON, PDF y Excel; totales idénticos entre JSON/PDF/Excel; `Content-Disposition` sanitizado y acceso URL desactivado en `pdfmake`. | `reportes.service.ts:90-193`, `exportar-reporte-pdf.ts:42-45`, `exportar-reporte-excel.ts`, `formatear-reporte-exportacion.ts:82-103` |
| **Public** | Parcelas/fotos inactivas o no publicadas siempre responden `404` (nunca `403`); cero fuga de IDs de usuario, correos internos, costos, hashes ni estimaciones Random Forest (usa `PromedioHistoricoPredictor`). | `public.service.ts:58-61,198-208`, `parcela.prisma.repository.ts:77-89`, `prediccion.module.ts:29` |

---

## 5. Coherencia entre módulos (Escenarios E2E 1 a 12)

| Escenario E2E | Qué ocurre hoy paso a paso |
|---|---|
| **1. Cosecha antes de siembra** | En `RegistroCosecha` (`PUT /campanas/:id/registro-cosecha`), sin siembra previa **sí bloquea** con `400` (`errorDatosCosecha`). En `Actividad` (`POST /actividades`), **no bloquea**: permite registrar `COSECHA` sin `SIEMBRA` en campaña `PLANIFICADA`, la pasa a `COSECHADA` y duplica reportes si se repite (`AUD-016`), aunque no entrena el modelo ML porque `EntrenamientoService` lee `RegistroCosecha`. |
| **2. Campaña zombi** | Una campaña `EN_CURSO` con `fechaFin` ya vencida no tiene alerta automática ni cierre; mientras siga `EN_CURSO`, bloquea correctamente nuevas campañas `EN_CURSO` y fechas solapadas (`409`), pero permite seguir cargando actividades, gastos y monitoreo indefinidamente (`AUD-009`, `AUD-012`, `AUD-016`). |
| **3. Parcela redibujada** | `PATCH /parcelas/:id` permite cambiar el polígono (o incluso solo `hectareas`, `AUD-014`) tras cosechar. Cambia `parcela.hectareas` y altera retroactivamente `costoPorHa` y `costoPorTonelada` en campañas `COSECHADA` (`AUD-031`). |
| **4. Desactivar parcela con historial** | Se bloquea si hay campaña `EN_CURSO` (`409`), se permite con `PLANIFICADA` o `COSECHADA`. Desaparece de preventa (`404`), pero `campanas`, `actividades`, `monitoreo`, `registro-cosecha`, `fotos` y el dashboard backend siguen operando o contándola (`AUD-013`, `AUD-023`). |
| **5. Usuario rechazado con registros** | `rechazarSolicitud` rechaza borrar usuarios `ACTIVO` (`400`), y los `PENDIENTE` no pueden autenticarse. En flujo normal no rompe FKs (`NO APLICA` el riesgo de FK en producción; queda `AUD-032` por carrera TOCTOU). |
| **6. Insumo desactivado / precio retroactivo** | Los gastos previos **conservan** `precioUnitario` y `monto` congelados (`OK`), y los nuevos gastos rechazan insumos inactivos (`400`). Pero sí falla el gasto el mismo día que se crea el insumo sin `vigenteDesde` (`AUD-004`) y permite cambiar `unidad`/`tipo` alterando el significado histórico (`AUD-036`). |
| **7. Gasto en campaña cosechada** | Permitido hoy sin restricción porque `campanaPermiteGastos` devuelve siempre `true` (`AUD-012`), alterando el costo final de campañas `COSECHADA`. |
| **8. Doble `COSECHADA` / reapertura** | `PATCH /campanas/:id` permite pasar `COSECHADA → EN_CURSO → COSECHADA` libremente, disparando reentrenamientos duplicados de ML con el mismo `hashDatos` y permitiendo sobrescribir `RegistroCosecha` sin historial (`AUD-009`, `AUD-010`). |
| **9. Cambio de `cultivoId` en campaña** | **Bloqueado (`OK`)**: `UpdateCampanaDto` no incluye `cultivoId` y `forbidNonWhitelisted` responde `400`. |
| **10. Corrección de actividad vs cosecha** | Corregir una `COSECHA` mantiene la campaña en `COSECHADA` (no la revierte ni reentrena ML), pero deja desincronizada `RegistroCosecha` (`AUD-021`) y hoy permite cambiar `tipo`, cruzar de campaña (`AUD-001`) o duplicar correcciones vigentes (`AUD-002`). |
| **11. Dos JEFE editando a la vez** | En `Parcela`, `Campana` (campos no únicos), `Gasto`, `Presupuesto` y `RegistroCosecha` aplica *last-write-wins* sin control de versión (`ETag`/`updatedAt`). En `POST /campanas` (`EN_CURSO`) y `POST /prediccion/entrenar` las carreras producen **HTTP 500** (`P2002`, `AUD-006`, `AUD-007`). En `Actividad` el lock `851204` serializa correctamente (`OK`). |
| **12. Zona horaria (22:00 en La Paz, UTC-4)** | A las 22:00 hora Bolivia ya es el día siguiente en UTC. Afecta a `monitoreo` y `registro-cosecha` permitiendo guardar mañana local como válido (`AUD-026`) y al comparar bordes de fechas de `campanas`. No afecta el hash SHA-256 (`toISOString()` es consistente entre escritura y lectura). |

---

## 6. Decisiones de diseño a confirmar (Sección 5 del MD)

Criterio aplicado: **Bloquear (`4xx`)** lo físicamente imposible o que corrompe integridad; **Advertir (`200/201` + `advertencia`)** lo atípico posible en campo; **Permitir** estados descriptivos informativos.

| Tema | Comportamiento actual | Pros / Contras de endurecer | Recomendación para defensa |
|---|---|---|---|
| **Parcela en estado `CRITICO`** | No bloquea registros (`OK` en diseño). | Bloquear impediría registrar la propia solución/labor que corrige el problema. | **Mantener permitido.** Es un indicador descriptivo, no un candado operativo. |
| **Cadena SHA-256 rota** | Se detecta bajo demanda en `/integridad` y en resumen/preventa; no frena escritura. | Bloquear todas las escrituras paralizaría operaciones de campo ante un incidente; no bloquear al cerrar dejaría sellar campañas alteradas. | **Permitir operación diaria con alerta persistente**, pero **bloquear el cierre futuro (`CERRADA`, T1.3/T2.1)** si la verificación falla hasta revisión del `JEFE`. |
| **Superposición de parcelas** | Guarda y devuelve `advertencia` si `> 1 m²`. | Bloquear fuerte por > X% evita errores de dibujo, pero puede estorbar cuando se corrigen linderos en campo. | **Mantener advertencia** para solapamientos pequeños y **recomendar bloqueo** solo si supera p. ej. > 10% o 100% (duplicado exacto). |
| **Gastos sobre el presupuesto** | Permitido silenciosamente (sin advertencia). | Bloquear gastos reales frenaría la contabilidad real (los costos ocurridos deben registrarse aunque excedan el presupuesto). | **Permitir siempre**, pero **devolver `advertencia`** en el `POST/PATCH` cuando `gastado + comprometido > presupuesto` (decisión contable estándar). |
| **Gastos en campaña `COSECHADA`** | Permitido (`campanaPermiteGastos` siempre `true`). | Tras cosechar suelen llegar facturas de transporte/secado/servicios tardíos; bloquear en `COSECHADA` impediría registrarlos. | **Permitir en `COSECHADA` (solo `JEFE`/`CONTABILIDAD`) y bloquear únicamente al pasar a `CERRADA` (T1.3).** |
| **Actividades en `PLANIFICADA` / `COSECHADA`** | Todo permitido en cualquier estado. | Prohibir labores antes de `EN_CURSO` rompería preparación de terreno/siembra temprana (y el propio `seed.ts`); prohibir después de `COSECHADA` estorbaría correcciones. | **Permitir preparación/siembra en `PLANIFICADA` (o transición automática a `EN_CURSO`), bloquear nuevas `COSECHA` duplicadas y bloquear todo en `CERRADA`.** |
| **Rechazo de solicitud de usuario** | `eliminarPorId` borra físicamente la fila `PENDIENTE`. | Borrar físico mantiene limpia la tabla `usuarios`, pero impide saber quién intentó registrarse repetidamente o auditar rechazos. | **Mantener simple (o agregar estado `RECHAZADO` si se requiere historial en T1.5)**; en el alcance actual no rompe FKs. |
| **Clima duplicado (upsert)** | Sobreescribe día + `registradoPorId` sin historial. | Upsert es práctico para corregir errores rápidos del día, pero borra autoría previa. | **Mantener upsert el mismo día conservando `createdAt`/`updatedAt` y añadiendo `actualizadoPorId`** (y trazabilidad en T2.2). |
| **Datos anómalos (rendimiento 200 t/ha, lluvia 1500 mm)** | Sin límite ni advertencia hoy. | Un umbral fijo muy bajo puede rechazar casos extremos reales (ej. inundación); sin límite contamina el Random Forest. | **Bloquear lo físicamente imposible** (`lluviaMm > 1500`, `toneladas < 0`) y **advertir** rendimientos atípicos (ej. soya `> 8 t/ha`) sin bloquear. |

---

## 7. Constraints e índices de BD recomendados

### Lo que YA existe en PostgreSQL (`schema.prisma` + `migration.sql`)
- `actividades_secuencia_key` (`UNIQUE` en `secuencia`) — `migration.sql:128`.
- `campanas_parcela_en_curso_unica` (`UNIQUE INDEX ... WHERE "estado" = 'EN_CURSO'`) — `migration.sql:161`.
- `ON DELETE RESTRICT` en `Campana.parcelaId`, `Actividad.campanaId`, `PrecioInsumo.insumoId`, `Gasto.{campanaId,insumoId}`, `Presupuesto.campanaId`, `RegistroCosecha.campanaId`, `AnalisisSuelo.parcelaId`, `RegistroClima.parcelaId`.
- `@@unique([parcelaId, fecha])` en `registros_clima`, `@@unique([cultivoId, temporada, origen])` en `totales_campana`, `@@unique([cultivoId, version])` en `modelos_ia`.

### Lo que falta agregar (migración aditiva recomendada)

```sql
-- 1. Unicidad de modelo activo por cultivo (evita doble modelo activo en carrera)
CREATE UNIQUE INDEX "modelos_ia_cultivo_activo_unico"
  ON "modelos_ia"("cultivoId") WHERE "estado" = 'activo';

-- 2. Unicidad e índice en correcciones y cadena de actividades
CREATE UNIQUE INDEX "actividades_correccion_unica"
  ON "actividades"("correccionDeId") WHERE "correccionDeId" IS NOT NULL;
CREATE INDEX "actividades_hash_anterior_idx" ON "actividades"("hashAnterior");

-- 3. Unicidad insensible a mayúsculas/espacios en catálogos
CREATE UNIQUE INDEX "cultivos_nombre_normalizado_unico"
  ON "cultivos"(LOWER(TRIM("nombre")));
CREATE UNIQUE INDEX "insumos_nombre_normalizado_unico"
  ON "insumos"(LOWER(TRIM("nombre")));

-- 4. CHECK constraints de integridad física y dominio (defensa en profundidad)
ALTER TABLE "campanas"
  ADD CONSTRAINT "campanas_fechas_validas_chk"
  CHECK ("fechaFin" IS NULL OR "fechaFin" >= "fechaInicio");

ALTER TABLE "gastos"
  ADD CONSTRAINT "gastos_monto_positivo_chk" CHECK ("monto" > 0),
  ADD CONSTRAINT "gastos_anulacion_coherente_chk"
  CHECK (("anulado" = false AND "anuladoEn" IS NULL) OR ("anulado" = true AND "motivoAnulacion" IS NOT NULL));

ALTER TABLE "precios_insumo"
  ADD CONSTRAINT "precios_insumo_positivo_chk" CHECK ("precio" > 0);

ALTER TABLE "presupuestos"
  ADD CONSTRAINT "presupuestos_monto_positivo_chk" CHECK ("montoTotal" > 0);

ALTER TABLE "registros_cosecha"
  ADD CONSTRAINT "registros_cosecha_superficie_chk"
  CHECK ("haSembradas" > 0 AND ("haCosechadas" IS NULL OR ("haCosechadas" > 0 AND "haCosechadas" <= "haSembradas")) AND ("toneladas" IS NULL OR "toneladas" >= 0));

ALTER TABLE "analisis_suelo"
  ADD CONSTRAINT "analisis_suelo_rangos_chk"
  CHECK (
    ("ph" IS NULL OR ("ph" >= 0 AND "ph" <= 14)) AND
    ("humedad" IS NULL OR ("humedad" >= 0 AND "humedad" <= 100)) AND
    ("materiaOrganica" IS NULL OR ("materiaOrganica" >= 0 AND "materiaOrganica" <= 100)) AND
    ("nitrogeno" IS NULL OR "nitrogeno" >= 0) AND
    ("fosforo" IS NULL OR "fosforo" >= 0) AND
    ("potasio" IS NULL OR "potasio" >= 0)
  );

ALTER TABLE "registros_clima"
  ADD CONSTRAINT "registros_clima_lluvia_chk" CHECK ("lluviaMm" IS NULL OR "lluviaMm" >= 0);
```

---

## 8. Casos de prueba automatizados propuestos

### A. Pruebas unitarias (`domain/rules/*.ts`, DTOs y Services mockeados)
1. **`campanas` (`validar-transicion-campana.spec.ts` / `campanas.service.spec.ts`):** rechazar `PLANIFICADA → COSECHADA`, `COSECHADA → EN_CURSO`, `COSECHADA → PLANIFICADA` y `fechaFin: null` convirtiendo a 1970 (`AUD-009`, `AUD-011`).
2. **`costos` (`insumos.service.spec.ts` / `gastos.service.spec.ts`):** alta de insumo sin `vigenteDesde` seguido de gasto con `fecha` de hoy mismo (`AUD-004`); exclusión mutua `insumoId` + `monto` y rechazo de cambio de `unidad` con gastos existentes (`AUD-036`, `AUD-037`).
3. **`actividades` (`create-actividad.dto.spec.ts` / `actividades.service.spec.ts`):** `correccionDeId: ""`, `tipo: SIEMBRA` con `rendimientoTnHa: "texto"` (`AUD-015`), corrección cruzando `campanaId` o cambiando `tipo` (`AUD-001`), doble `COSECHA` en misma campaña (`AUD-016`).
4. **`parcelas` (`validar-parcela.spec.ts`):** vértices `null`, strings en anillo interior, coordenadas fuera de `[-180,180] x [-90,90]` y preservación de `hectareas` desde `poligono` al omitir `poligono` en `PATCH` (`AUD-014`, `AUD-030`).
5. **`monitoreo` & `prediccion` (`validar-monitoreo.spec.ts`, `validar-registro-cosecha.spec.ts`, `variables.spec.ts`):** fecha a las 22:00 UTC-4 (`America/La_Paz`, `AUD-026`), fecha corta `"2026"` (`AUD-024`), lista blanca en `verificarPredictores` (`AUD-041`), normalización de `variedad` (`AUD-021`).
6. **`reportes` (`exportar-reporte-excel.spec.ts`, `reportes.service.reporte-campana.spec.ts`):** escape de `=`, `+`, `-`, `@` en `celdaTexto` (`AUD-042`) y coincidencia de totales de gastos pre-campaña entre `resumenCostosCampana` y `reporteCampana` (`AUD-022`).

### B. Pruebas de integración contra `agritrack_test` (PostgreSQL real + concurrencia)
1. **Concurrencia (`Promise.all`) en `POST /prediccion/entrenar`:** lanzar 3 entrenamientos simultáneos sobre el mismo `cultivoId` y verificar que no ocurra HTTP 500 `P2002` y quede exactamente 1 modelo `activo` (`AUD-006`).
2. **Concurrencia (`Promise.all`) en `POST /actividades` (doble corrección):** 2 correcciones simultáneas al mismo `correccionDeId` → exactamente 1 éxito y 1 `409 Conflict` (`AUD-002`).
3. **Concurrencia (`Promise.all`) en `POST /campanas` (`EN_CURSO`), `POST /cultivos` y `POST /insumos`:** verificar respuesta `409` controlada en lugar de `500 P2002` (`AUD-007`, `AUD-017`, `AUD-038`).
4. **Integridad SQL tampering (`cadena-integridad.integration-spec.ts`):** añadir caso de `DELETE` de fila en parcela verificado por `verificarPorParcela` (`AUD-003`) y `DELETE` de última fila (limitación documentada).
5. **Aislamiento Demo vs Real (`prediccion` / `reportes`):** confirmar que `PUT /campanas/:id/registro-cosecha` rechaza campañas `demo_enmascarado` (`AUD-005`) y `GET /reportes/dashboard` excluye hectáreas demo (`AUD-023`).
6. **Borrado de campaña con dependencias (`DELETE /campanas/:id`):** campaña con `Presupuesto`/`Gasto`/`RegistroCosecha` y 0 actividades responde `409` y nunca `500` (`AUD-008`).

---

## 9. Limitaciones de la auditoría

1. **No se ejecutaron pruebas de integración contra `agritrack_test`** (`npm run test:integration`) ni pruebas HTTP en vivo contra la API levantada o Vercel (se mantuvo estrictamente el modo solo lectura sin iniciar servidores ni tocar bases de datos). Por ello, los códigos HTTP `500` por errores de Prisma y validaciones `@ValidateIf` se dedujeron con exactitud del análisis estático de DTOs, repositorios y ausencia de `ExceptionFilter` en `main.ts` / `app.module.ts`.
2. **No se auditó en profundidad el código de interfaz de `apps/web`** pantalla por pantalla (p. ej. comportamiento visual a `360 px` o formularios individuales), más allá de `apps/web/src/lib/` y `dashboard/page.tsx` para verificar consistencia de dashboard y preventa, además de confirmar que `npm run lint` en `apps/web` terminó con código `0`.
3. **No se ejecutó `npm run build`** ni se probaron dependencias externas de correo (Gmail/Supabase) en runtime.
