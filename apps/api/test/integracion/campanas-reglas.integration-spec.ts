/**
 * PRUEBA DE INTEGRACION (AUD-008/009/013): reglas de estado, borrado seguro,
 * cierre automatico via Actividad(COSECHA) y parcela desactivada contra
 * PostgreSQL real (agritrack_test).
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
    Logger: jest.fn().mockImplementation(() => ({
      warn: jest.fn(),
      error: jest.fn(),
    })),
  };
});

jest.mock('@nestjs/swagger', () => ({
  ApiProperty: () => () => undefined,
  ApiPropertyOptional: () => () => undefined,
}));

jest.mock('../../src/shared/prisma/prisma.service', () => ({
  PrismaService: class {},
}));

import { ConflictException } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client';
import {
  CategoriaGasto,
  EstadoCampana,
  EstadoGasto,
  TipoActividad,
} from '../../src/generated/prisma/enums';
import { ActividadesService } from '../../src/modules/actividades/application/actividades.service';
import { ActividadPrismaRepository } from '../../src/modules/actividades/infrastructure/actividad.prisma.repository';
import { CampanasService } from '../../src/modules/campanas/application/campanas.service';
import { CampanaPrismaRepository } from '../../src/modules/campanas/infrastructure/campana.prisma.repository';
import { CultivoPrismaRepository } from '../../src/modules/cultivos/infrastructure/cultivo.prisma.repository';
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

describe('Campanas reglas de dominio contra PostgreSQL real (agritrack_test)', () => {
  let prisma: PrismaClient;
  let campanasService: CampanasService;
  let actividadesService: ActividadesService;
  let parcelaId: string;
  let cultivoId: string;
  let usuarioId: string;

  beforeAll(() => {
    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: URL_PRUEBAS }),
    });
    const prismaService = prisma as unknown as PrismaService;
    const campanaRepo = new CampanaPrismaRepository(prismaService);
    const parcelaRepo = new ParcelaPrismaRepository(prismaService);
    const cultivoRepo = new CultivoPrismaRepository(prismaService);
    const actividadRepo = new ActividadPrismaRepository(prismaService);
    campanasService = new CampanasService(campanaRepo, parcelaRepo, cultivoRepo);
    actividadesService = new ActividadesService(actividadRepo, campanaRepo);
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE gastos, presupuestos, registros_cosecha, actividades, campanas, parcelas, cultivos, usuarios RESTART IDENTITY CASCADE',
    );
    const usuario = await prisma.usuario.create({
      data: {
        nombre: 'Jefe IT',
        email: 'jefe-camp-it@agroan.test',
        passwordHash: 'x',
        rol: 'JEFE',
      },
    });
    usuarioId = usuario.id;
    const parcela = await prisma.parcela.create({
      data: { nombre: 'Lote Camp IT', hectareas: 15, ubicacionTexto: 'Pailon' },
    });
    parcelaId = parcela.id;
    const cultivo = await prisma.cultivo.create({ data: { nombre: 'Soya IT' } });
    cultivoId = cultivo.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function crearCampana(estado = EstadoCampana.PLANIFICADA) {
    return campanasService.create({
      parcelaId,
      cultivoId,
      temporada: 'Verano 2026',
      fechaInicio: '2026-11-01',
      estado,
    });
  }

  it('bloquea crear campaña en parcela desactivada (AUD-013)', async () => {
    await prisma.parcela.update({
      where: { id: parcelaId },
      data: { activa: false },
    });

    await expect(crearCampana()).rejects.toThrow(ConflictException);
  });

  it('transiciones ilegales dan 409 y cierre automático por COSECHA sigue funcionando (AUD-009)', async () => {
    const campana = await crearCampana(EstadoCampana.PLANIFICADA);

    await expect(
      campanasService.update(campana.id, { estado: EstadoCampana.COSECHADA }),
    ).rejects.toThrow(ConflictException);

    await campanasService.update(campana.id, { estado: EstadoCampana.EN_CURSO });

    await expect(
      campanasService.update(campana.id, {
        estado: EstadoCampana.PLANIFICADA,
      }),
    ).rejects.toThrow(ConflictException);

    // El cierre automático desde ActividadesService (COSECHA) pasa a COSECHADA.
    await actividadesService.crear(
      {
        campanaId: campana.id,
        tipo: TipoActividad.COSECHA,
        fecha: '2027-03-10',
        descripcion: 'Cosecha final',
        rendimientoTnHa: 3.1,
      },
      usuarioId,
    );

    const cerrada = await campanasService.findById(campana.id);
    expect(cerrada.estado).toBe(EstadoCampana.COSECHADA);

    await expect(
      campanasService.update(campana.id, { estado: EstadoCampana.EN_CURSO }),
    ).rejects.toThrow(ConflictException);
  });

  it('delete rechaza dependencias (incluidos gastos anulados) y estados != PLANIFICADA; elimina si está limpia (AUD-008)', async () => {
    const enCurso = await crearCampana(EstadoCampana.EN_CURSO);
    await expect(campanasService.delete(enCurso.id)).rejects.toThrow(
      ConflictException,
    );

    // Con gasto anulado también debe bloquear
    const conGastoAnulado = await campanaLimpiaOtroLote('Gasto Anulado');
    await prisma.gasto.create({
      data: {
        campanaId: conGastoAnulado.id,
        categoria: CategoriaGasto.OTROS,
        descripcion: 'Error',
        monto: 100,
        fecha: new Date('2026-11-05T00:00:00.000Z'),
        estado: EstadoGasto.PAGADO,
        registradoPorId: usuarioId,
        anulado: true,
        motivoAnulacion: 'Duplicado',
        anuladoEn: new Date(),
      },
    });
    await expect(campanasService.delete(conGastoAnulado.id)).rejects.toThrow(
      ConflictException,
    );

    // Con presupuesto también bloquea
    const conPresupuesto = await campanaLimpiaOtroLote('Presupuesto');
    await prisma.presupuesto.create({
      data: { campanaId: conPresupuesto.id, montoTotal: 5000 },
    });
    await expect(campanasService.delete(conPresupuesto.id)).rejects.toThrow(
      ConflictException,
    );

    // Con registro de cosecha también bloquea
    const conRegistro = await campanaLimpiaOtroLote('Registro');
    await prisma.registroCosecha.create({
      data: {
        campanaId: conRegistro.id,
        haSembradas: 10,
        origen: 'real',
      },
    });
    await expect(campanasService.delete(conRegistro.id)).rejects.toThrow(
      ConflictException,
    );

    // Limpia en PLANIFICADA se elimina correctamente
    const limpia = await campanaLimpiaOtroLote('Limpia');
    await campanasService.delete(limpia.id);
    await expect(campanasService.findById(limpia.id)).rejects.toThrow(
      'Campana no encontrada',
    );
  });

  async function campanaLimpiaOtroLote(sufijo: string) {
    const p = await prisma.parcela.create({
      data: { nombre: `Lote ${sufijo}`, hectareas: 10, ubicacionTexto: 'x' },
    });
    return campanasService.create({
      parcelaId: p.id,
      cultivoId,
      temporada: `Verano ${sufijo}`,
      fechaInicio: '2026-11-01',
    });
  }
});
