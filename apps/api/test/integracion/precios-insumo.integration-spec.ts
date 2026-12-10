/**
 * PRUEBA DE INTEGRACION (RF-26 / AUD-004): el precio vigente de un insumo segun la fecha
 * se resuelve en la consulta del repositorio, asi que se prueba contra
 * PostgreSQL real (base agritrack_test, ver cadena-integridad.integration-spec).
 */
// @nestjs/* v12 es ESM-only y Jest corre en CJS (Node < 24.9): solo se
// mockean decoradores, excepciones y PrismaService (que depende de @nestjs/config).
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
  OmitType: <T>(clase: T) => clase,
  PartialType: <T>(clase: T) => clase,
}));
jest.mock('../../src/shared/prisma/prisma.service', () => ({
  PrismaService: class {},
}));

import { BadRequestException } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client';
import { CategoriaGasto, EstadoGasto, TipoInsumo } from '../../src/generated/prisma/enums';
import { CampanaPrismaRepository } from '../../src/modules/campanas/infrastructure/campana.prisma.repository';
import { GastosService } from '../../src/modules/costos/application/gastos.service';
import { InsumosService } from '../../src/modules/costos/application/insumos.service';
import { GastoPrismaRepository } from '../../src/modules/costos/infrastructure/gasto.prisma.repository';
import { InsumoPrismaRepository } from '../../src/modules/costos/infrastructure/insumo.prisma.repository';
import { hoyLaPaz, inicioDiaSiguienteUtc, inicioHoyLaPazUtc } from '../../src/shared/fechas';
import type { PrismaService } from '../../src/shared/prisma/prisma.service';

const URL_PRUEBAS =
  process.env.DATABASE_URL_TEST ??
  'postgresql://agritrack:agritrack@localhost:5433/agritrack_test?schema=public';

if (!/\/[^/?]*_test(\?|$)/.test(URL_PRUEBAS)) {
  throw new Error(
    'La prueba de integracion borra datos: la base debe terminar en "_test".',
  );
}

const dia = (fecha: string): Date => new Date(`${fecha}T00:00:00.000Z`);

describe('Precio vigente de un insumo segun la fecha (PostgreSQL real)', () => {
  let prisma: PrismaClient;
  let repositorio: InsumoPrismaRepository;
  let insumosService: InsumosService;
  let gastosService: GastosService;
  let insumoId: string;
  let campanaId: string;
  let usuarioId: string;

  beforeAll(() => {
    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: URL_PRUEBAS }),
    });
    const prismaService = prisma as unknown as PrismaService;
    repositorio = new InsumoPrismaRepository(prismaService);
    const gastoRepo = new GastoPrismaRepository(prismaService);
    const campanaRepo = new CampanaPrismaRepository(prismaService);
    insumosService = new InsumosService(repositorio);
    gastosService = new GastosService(gastoRepo, repositorio, campanaRepo);
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE gastos, campanas, parcelas, cultivos, usuarios, precios_insumo, insumos RESTART IDENTITY CASCADE',
    );
    const usuario = await prisma.usuario.create({
      data: {
        nombre: 'Contabilidad IT',
        email: 'conta-it@agroan.test',
        passwordHash: 'x',
        rol: 'CONTABILIDAD',
      },
    });
    usuarioId = usuario.id;
    const parcela = await prisma.parcela.create({
      data: { nombre: 'Lote Precios', hectareas: 10, ubicacionTexto: 'Pailon' },
    });
    const cultivo = await prisma.cultivo.create({ data: { nombre: 'Soya Precios' } });
    const campana = await prisma.campana.create({
      data: {
        parcelaId: parcela.id,
        cultivoId: cultivo.id,
        temporada: 'Verano 2026',
        fechaInicio: dia('2025-11-01'),
      },
    });
    campanaId = campana.id;

    const insumo = await repositorio.create({
      nombre: 'Semilla de soya IT',
      tipo: 'SEMILLA',
      unidad: 'kg',
      precioInicial: 8.8,
      vigenteDesde: dia('2024-10-01'),
    });
    insumoId = insumo.id;
    await repositorio.agregarPrecio(insumoId, 9.5, dia('2025-10-01'));
    // Precio futuro (programado): no debe regir todavia.
    await repositorio.agregarPrecio(insumoId, 99, dia('2999-01-01'));
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('devuelve el ultimo precio cuya vigencia ya comenzo en esa fecha', async () => {
    const enPrimerPeriodo = await repositorio.findPrecioVigente(
      insumoId,
      dia('2025-03-15'),
    );
    const enSegundoPeriodo = await repositorio.findPrecioVigente(
      insumoId,
      dia('2026-02-01'),
    );

    expect(enPrimerPeriodo?.precio).toBe(8.8);
    expect(enSegundoPeriodo?.precio).toBe(9.5);
  });

  it('el dia exacto del cambio ya rige el precio nuevo; el dia anterior, el viejo', async () => {
    const vispera = await repositorio.findPrecioVigente(
      insumoId,
      dia('2025-09-30'),
    );
    const diaDelCambio = await repositorio.findPrecioVigente(
      insumoId,
      dia('2025-10-01'),
    );

    expect(vispera?.precio).toBe(8.8);
    expect(diaDelCambio?.precio).toBe(9.5);
  });

  it('antes del primer precio no hay precio vigente (null)', async () => {
    const precio = await repositorio.findPrecioVigente(
      insumoId,
      dia('2024-09-30'),
    );

    expect(precio).toBeNull();
  });

  it('el precio futuro no cuenta como vigente hoy', async () => {
    const insumo = await repositorio.findById(insumoId);

    expect(insumo?.precioVigente).toBe(9.5);
  });

  it('el historial conserva todos los precios, el mas reciente primero', async () => {
    const historial = await repositorio.findPrecios(insumoId);

    expect(historial.map((p) => p.precio)).toEqual([99, 9.5, 8.8]);
  });

  it('flujo mismo dia: alta de insumo sin vigenteDesde + gasto con fecha de hoy calcula el monto', async () => {
    const creado = await insumosService.create({
      nombre: 'Glifosato IT',
      tipo: TipoInsumo.AGROQUIMICO,
      unidad: 'L',
      precioInicial: 42.5,
    });

    const gasto = await gastosService.crear(
      {
        campanaId,
        categoria: CategoriaGasto.INSUMOS,
        descripcion: 'Aplicacion del mismo dia',
        fecha: hoyLaPaz(),
        estado: EstadoGasto.PAGADO,
        insumoId: creado.id,
        cantidad: 4,
      },
      usuarioId,
    );

    expect(gasto.precioUnitario).toBe(42.5);
    expect(gasto.monto).toBe(170);
  });

  it('dato legacy con hora UTC en el mismo dia aplica al gasto con fecha YYYY-MM-DD', async () => {
    const insumoLegacy = await repositorio.create({
      nombre: 'Urea Legacy IT',
      tipo: 'FERTILIZANTE',
      unidad: 'kg',
      precioInicial: 7.2,
      vigenteDesde: new Date('2026-06-15T18:30:00.000Z'),
    });

    const gasto = await gastosService.crear(
      {
        campanaId,
        categoria: CategoriaGasto.INSUMOS,
        descripcion: 'Gasto con precio guardado con hora',
        fecha: '2026-06-15',
        estado: EstadoGasto.PAGADO,
        insumoId: insumoLegacy.id,
        cantidad: 10,
      },
      usuarioId,
    );

    expect(gasto.precioUnitario).toBe(7.2);
    expect(gasto.monto).toBe(72);
  });

  it('un precio con vigenteDesde = manana en La Paz no aplica hoy ni aparece como vigente', async () => {
    const manana = inicioDiaSiguienteUtc(inicioHoyLaPazUtc())
      .toISOString()
      .slice(0, 10);

    const insumoManana = await insumosService.create({
      nombre: 'Fungicida Manana IT',
      tipo: TipoInsumo.AGROQUIMICO,
      unidad: 'L',
      precioInicial: 80,
      vigenteDesde: manana,
    });

    const consultado = await insumosService.findById(insumoManana.id);
    expect(consultado.precioVigente).toBeNull();

    await expect(
      gastosService.crear(
        {
          campanaId,
          categoria: CategoriaGasto.INSUMOS,
          descripcion: 'No debe usar precio futuro',
          fecha: hoyLaPaz(),
          estado: EstadoGasto.PAGADO,
          insumoId: insumoManana.id,
          cantidad: 1,
        },
        usuarioId,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('dos precios el mismo dia: gana el ultimo agregado', async () => {
    const hoy = hoyLaPaz();
    const insumoDoble = await insumosService.create({
      nombre: 'Coadyuvante IT',
      tipo: TipoInsumo.AGROQUIMICO,
      unidad: 'L',
      precioInicial: 20,
    });
    await new Promise((r) => setTimeout(r, 15));
    await insumosService.agregarPrecio(insumoDoble.id, { precio: 25 });

    const gasto = await gastosService.crear(
      {
        campanaId,
        categoria: CategoriaGasto.INSUMOS,
        descripcion: 'Segundo precio del dia',
        fecha: hoy,
        estado: EstadoGasto.PAGADO,
        insumoId: insumoDoble.id,
        cantidad: 3,
      },
      usuarioId,
    );

    expect(gasto.precioUnitario).toBe(25);
    expect(gasto.monto).toBe(75);
  });

  it('franja 20:00-23:59 hora Bolivia (cuando UTC ya es el dia siguiente): aplica a hoy La Paz y no a manana', async () => {
    jest.useFakeTimers({
      doNotFake: [
        'nextTick',
        'setImmediate',
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
        'hrtime',
        'performance',
        'queueMicrotask',
      ],
    });
    jest.setSystemTime(new Date('2026-12-10T02:00:00.000Z')); // 22:00 del 2026-12-09 en La Paz
    try {
      const insumoNoche = await insumosService.create({
        nombre: 'Semilla Nocturna IT',
        tipo: TipoInsumo.SEMILLA,
        unidad: 'kg',
        precioInicial: 18,
      });

      // Precio de manana (2026-12-10) NO debe regir a las 22:00 del 9 dic en La Paz.
      await insumosService.agregarPrecio(insumoNoche.id, {
        precio: 99,
        vigenteDesde: '2026-12-10',
      });

      const consultado = await insumosService.findById(insumoNoche.id);
      expect(consultado.precioVigente).toBe(18);
      expect(consultado.precioVigenteDesde).toEqual(dia('2026-12-09'));

      const gastoHoyLaPaz = await gastosService.crear(
        {
          campanaId,
          categoria: CategoriaGasto.INSUMOS,
          descripcion: 'Gasto registrado a las 22:00 hora Bolivia',
          fecha: '2026-12-09',
          estado: EstadoGasto.PAGADO,
          insumoId: insumoNoche.id,
          cantidad: 5,
        },
        usuarioId,
      );
      expect(gastoHoyLaPaz.precioUnitario).toBe(18);
      expect(gastoHoyLaPaz.monto).toBe(90);

      // Si solo existe un precio creado a las 22:00 (2026-12-09), un gasto fechado 2026-12-10
      // (manana) sí lo hereda hacia adelante, mientras un precio programado para 2026-12-10 no se adelanta al 9.
      const insumoSoloManana = await insumosService.create({
        nombre: 'Solo Manana Nocturno IT',
        tipo: TipoInsumo.SEMILLA,
        unidad: 'kg',
        precioInicial: 50,
        vigenteDesde: '2026-12-10',
      });
      await expect(
        gastosService.crear(
          {
            campanaId,
            categoria: CategoriaGasto.INSUMOS,
            descripcion: 'No debe aplicar precio de 2026-12-10 al 2026-12-09',
            fecha: '2026-12-09',
            estado: EstadoGasto.PAGADO,
            insumoId: insumoSoloManana.id,
            cantidad: 1,
          },
          usuarioId,
        ),
      ).rejects.toThrow(BadRequestException);
    } finally {
      jest.useRealTimers();
    }
  });
});
