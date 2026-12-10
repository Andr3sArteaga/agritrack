-- Indice unico parcial en correccionDeId para impedir bifurcaciones sin alterar la relacion 1:N en Prisma.
CREATE UNIQUE INDEX "actividades_correccion_unica"
  ON "actividades"("correccionDeId") WHERE "correccionDeId" IS NOT NULL;

-- Indice auxiliar sobre hashAnterior para consultas de integridad.
CREATE INDEX "actividades_hash_anterior_idx"
  ON "actividades"("hashAnterior");
