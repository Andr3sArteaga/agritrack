/**
 * PRUEBA DE INTEGRACION (AUD-001/002/013/016/034): correcciones lineales,
 * indice unico parcial actividades_correccion_unica, concurrencia con
 * Promise.all, segunda COSECHA y verificacion global SHA-256 en agritrack_test.
 */
jest.mock('@nestjs/common', () => {
  class HttpError extends Error {}
  return {
    Injectable: () => () => undefined,
    Inject: () => () => undefined,
    Optional: () => () => undefined,
    BadRequestException: class extends HttpError {},
    ConflictException: class extends HttpError {},
    NotFoundException: class extends HttpError {},
  };
});

jest.mock('@nestjs/swagger', () => ({
  ApiProperty: () => () => undefined,
  ApiPropertyOptional: () => () => undefined,
}));

jest.mock('../../src/shared/prisma/prisma.service', () => ({
  PrismaService: class {},
}));

import { BadRequestException, ConflictException } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../../src/generated/prisma/client';
import { TipoActividad } from '../../src/generated/prisma/enums';
import { ActividadesService } from '../../src/modules/actividades/application/actividades.service';
import { ActividadPrismaRepository } from '../../src/modules/actividades/infrastructure/actividad.prisma.repository';
import { CampanaPrismaRepository } from '../../src/modules/campanas/infrastructure/campana.prisma.repository';
import { IntegridadService } from '../../src/modules/integridad/application/integridad.service';
import { ParcelaPrismaRepository } from '../../src/modules/parcelas/infrastructure/parcela.prisma.repository';
import type { PrismaService } from '../../src/shared/prisma/prisma.service';

const URL_PRUEBAS =
  process.env.DATABASE_URL_TEST ??
  'postgresql://agritrack:agritrack@localhost:5433/agritrack_test?schema=public';

if (!/\/[^/?]*_test(\?|$)/.test(URL_PRUEBAS)) {
  throw new Error(
    'La prueba de integracion borra datos: la base debe terminar en "_test".',
  );
}

describe('Actividades reglas e integridad contra PostgreSQL real (agritrack_test)', () => {
  let prisma: PrismaClient;
  let actividadesService: ActividadesService;
  let integridadService: IntegridadService;
  let usuarioId: string;
  let parcelaId: string;
  let campanaId: string;
  let otraCampanaId: string;

  beforeAll(() => {
    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: URL_PRUEBAS }),
    });
    const prismaService = prisma as unknown as PrismaService;
    const actividadRepo = new ActividadPrismaRepository(prismaService);
    const campanaRepo = new CampanaPrismaRepository(prismaService);
    const parcelaRepo = new ParcelaPrismaRepository(prismaService);
    actividadesService = new ActividadesService(
      actividadRepo,
      campanaRepo,
      parcelaRepo,
    );
    integridadService = new IntegridadService(actividadRepo);
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE actividades, campanas, parcelas, cultivos, usuarios RESTART IDENTITY CASCADE',
    );
    const usuario = await prisma.usuario.create({
      data: {
        nombre: 'Operativo Act IT',
        email: 'act-it@agroan.test',
        passwordHash: 'x',
        rol: 'OPERATIVO',
      },
    });
    usuarioId = usuario.id;

    const parcela = await prisma.parcela.create({
      data: { nombre: 'Lote Act IT', hectareas: 20, ubicacionTexto: 'Pailon' },
    });
    parcelaId = parcela.id;

    const cultivo = await prisma.cultivo.create({ data: { nombre: 'Soya Act IT' } });

    const c1 = await prisma.campana.create({
      data: {
        parcelaId,
        cultivoId: cultivo.id,
        temporada: 'Verano 2026',
        fechaInicio: new Date('2026-11-01T00:00:00.000Z'),
      },
    });
    campanaId = c1.id;

    const c2 = await prisma.campana.create({
      data: {
        parcelaId,
        cultivoId: cultivo.id,
        temporada: 'Invierno 2027',
        fechaInicio: new Date('2027-05-01T00:00:00.000Z'),
      },
    });
    otraCampanaId = c2.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('Promise.all de 2 correcciones simultaneas: 1 exito, 1 ConflictException y cadena global valida', async () => {
    const original = await actividadesService.crear(
      {
        campanaId,
        tipo: TipoActividad.SIEMBRA,
        fecha: '2026-11-05',
        descripcion: 'Siembra inicial',
      },
      usuarioId,
    );

    const resultados = await Promise.allSettled([
      actividadesService.crear(
        {
          campanaId,
          tipo: TipoActividad.SIEMBRA,
          fecha: '2026-11-06',
          descripcion: 'Correccion 1',
          correccionDeId: original.id,
          motivoCorreccion: 'Ajuste de fecha',
        },
        usuarioId,
      ),
      actividadesService.crear(
        {
          campanaId,
          tipo: TipoActividad.SIEMBRA,
          fecha: '2026-11-07',
          descripcion: 'Correccion 2',
          correccionDeId: original.id,
          motivoCorreccion: 'Ajuste paralelo',
        },
        usuarioId,
      ),
    ]);

    const exitos = resultados.filter((r) => r.status === 'fulfilled');
    const fallos = resultados.filter(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );
    expect(exitos).toHaveLength(1);
    expect(fallos).toHaveLength(1);
    expect(fallos[0].reason).toBeInstanceOf(ConflictException);

    const integridad = await integridadService.verificarGlobal();
    expect(integridad.valido).toBe(true);
    expect(integridad.totalVerificadas).toBe(2);
  });

  it('flujo secuencial + intento de segunda correccion rechaza con 409 e integridad global sigue valida', async () => {
    const original = await actividadesService.crear(
      {
        campanaId,
        tipo: TipoActividad.COSECHA,
        fecha: '2027-03-10',
        descripcion: 'Cosecha inicial',
        rendimientoTnHa: 3.1,
      },
      usuarioId,
    );

    await actividadesService.crear(
      {
        campanaId,
        tipo: TipoActividad.COSECHA,
        fecha: '2027-03-10',
        descripcion: 'Cosecha corregida',
        rendimientoTnHa: 3.3,
        correccionDeId: original.id,
        motivoCorreccion: 'Balanza recalibrada',
      },
      usuarioId,
    );

    await expect(
      actividadesService.crear(
        {
          campanaId,
          tipo: TipoActividad.COSECHA,
          fecha: '2027-03-10',
          descripcion: 'Bifurcacion prohibida',
          rendimientoTnHa: 3.5,
          correccionDeId: original.id,
          motivoCorreccion: 'Intento duplicado',
        },
        usuarioId,
      ),
    ).rejects.toThrow(ConflictException);

    const integridad = await integridadService.verificarGlobal();
    expect(integridad.valido).toBe(true);
    expect(integridad.totalVerificadas).toBe(2);
  });

  it('indice unico parcial actividades_correccion_unica bloquea bifurcacion directa en SQL con P2002', async () => {
    const original = await actividadesService.crear(
      {
        campanaId,
        tipo: TipoActividad.SIEMBRA,
        fecha: '2026-11-05',
        descripcion: 'Siembra',
      },
      usuarioId,
    );
    await actividadesService.crear(
      {
        campanaId,
        tipo: TipoActividad.SIEMBRA,
        fecha: '2026-11-06',
        descripcion: 'Correccion 1',
        correccionDeId: original.id,
        motivoCorreccion: 'Ajuste',
      },
      usuarioId,
    );

    let errorSql: unknown;
    try {
      await prisma.actividad.create({
        data: {
          secuencia: 99,
          campanaId,
          tipo: TipoActividad.SIEMBRA,
          fecha: new Date('2026-11-07T00:00:00.000Z'),
          descripcion: 'Bifurcacion SQL',
          responsableId: usuarioId,
          correccionDeId: original.id,
          motivoCorreccion: 'Bypass app',
          hash: 'h_99',
        },
      });
    } catch (error) {
      errorSql = error;
    }

    expect(errorSql).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    expect((errorSql as Prisma.PrismaClientKnownRequestError).code).toBe('P2002');
  });

  it('bloquea correccion cruzada de campana/tipo (AUD-001) y segunda COSECHA no-correccion (AUD-016)', async () => {
    const siembra = await actividadesService.crear(
      {
        campanaId,
        tipo: TipoActividad.SIEMBRA,
        fecha: '2026-11-05',
        descripcion: 'Siembra',
      },
      usuarioId,
    );

    await expect(
      actividadesService.crear(
        {
          campanaId: otraCampanaId,
          tipo: TipoActividad.SIEMBRA,
          fecha: '2027-05-05',
          descripcion: 'Cruzada',
          correccionDeId: siembra.id,
          motivoCorreccion: 'Otra campana',
        },
        usuarioId,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      actividadesService.crear(
        {
          campanaId,
          tipo: TipoActividad.COSECHA,
          fecha: '2026-11-05',
          descripcion: 'Cambio de tipo',
          rendimientoTnHa: 3,
          correccionDeId: siembra.id,
          motivoCorreccion: 'Cambio de tipo',
        },
        usuarioId,
      ),
    ).rejects.toThrow(BadRequestException);

    const cosecha = await actividadesService.crear(
      {
        campanaId,
        tipo: TipoActividad.COSECHA,
        fecha: '2027-03-10',
        descripcion: 'Primera cosecha',
        rendimientoTnHa: 3.1,
      },
      usuarioId,
    );

    await expect(
      actividadesService.crear(
        {
          campanaId,
          tipo: TipoActividad.COSECHA,
          fecha: '2027-03-11',
          descripcion: 'Segunda cosecha',
          rendimientoTnHa: 3.4,
        },
        usuarioId,
      ),
    ).rejects.toThrow(ConflictException);

    // Corregir la cosecha vigente sí se permite
    const corregida = await actividadesService.crear(
      {
        campanaId,
        tipo: TipoActividad.COSECHA,
        fecha: '2027-03-10',
        descripcion: 'Cosecha corregida',
        rendimientoTnHa: 3.25,
        correccionDeId: cosecha.id,
        motivoCorreccion: 'Ajuste de rendimiento',
      },
      usuarioId,
    );
    expect(corregida.correccionDeId).toBe(cosecha.id);
  });

  it('en parcela desactivada bloquea labores nuevas y permite correcciones (AUD-013 / D7)', async () => {
    const siembra = await actividadesService.crear(
      {
        campanaId,
        tipo: TipoActividad.SIEMBRA,
        fecha: '2026-11-05',
        descripcion: 'Siembra previa',
      },
      usuarioId,
    );

    await prisma.parcela.update({
      where: { id: parcelaId },
      data: { activa: false },
    });

    await expect(
      actividadesService.crear(
        {
          campanaId,
          tipo: TipoActividad.FUMIGACION,
          fecha: '2026-11-20',
          descripcion: 'Fumigacion nueva en inactiva',
        },
        usuarioId,
      ),
    ).rejects.toThrow(ConflictException);

    const correccion = await actividadesService.crear(
      {
        campanaId,
        tipo: TipoActividad.SIEMBRA,
        fecha: '2026-11-05',
        descripcion: 'Siembra corregida tras desactivar',
        correccionDeId: siembra.id,
        motivoCorreccion: 'Correccion historica',
      },
      usuarioId,
    );
    expect(correccion.correccionDeId).toBe(siembra.id);
  });
});
