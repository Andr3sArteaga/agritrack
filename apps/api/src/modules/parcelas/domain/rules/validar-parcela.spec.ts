import {
  existeNombreParcelaDuplicado,
  MAX_VERTICES_POLIGONO,
  normalizarNombreParcela,
  validarCoordenadasPoligono,
} from './validar-parcela';

describe('validar-parcela', () => {
  const parcelas = [
    { id: 'p1', nombre: 'Parcela El Ceibo', activa: true },
    { id: 'p2', nombre: 'Parcela Inactiva', activa: false },
  ];

  it('normaliza mayúsculas y espacios repetidos al inicio, medio y final', () => {
    expect(normalizarNombreParcela('  parcela   el   CEIBO  ')).toBe(
      'parcela el ceibo',
    );
  });

  it('detecta nombre duplicado en otra parcela activa ignorando mayúsculas y espacios', () => {
    expect(
      existeNombreParcelaDuplicado('  PARCELA   el ceibo ', parcelas),
    ).toBe(true);
  });

  it('permite conservar el mismo nombre cuando se edita la misma parcela', () => {
    expect(
      existeNombreParcelaDuplicado('Parcela El Ceibo', parcelas, 'p1'),
    ).toBe(false);
  });

  it('ignora parcelas inactivas al validar nombres duplicados', () => {
    expect(
      existeNombreParcelaDuplicado('Parcela Inactiva', parcelas),
    ).toBe(false);
  });

  describe('validarCoordenadasPoligono (AUD-030)', () => {
    function anilloCircular(vertices: number) {
      const puntos: [number, number][] = [];
      for (let i = 0; i < vertices; i += 1) {
        const angulo = (2 * Math.PI * i) / vertices;
        puntos.push([
          -62.58 + 0.005 * Math.cos(angulo),
          -17.74 + 0.005 * Math.sin(angulo),
        ]);
      }
      puntos.push(puntos[0]);
      return puntos;
    }

    it('acepta polígono rectangular del seed y hasta 1000 vértices', () => {
      const seedRectangulo = [
        [-62.582, -17.742],
        [-62.578, -17.742],
        [-62.578, -17.738],
        [-62.582, -17.738],
        [-62.582, -17.742],
      ];
      expect(validarCoordenadasPoligono(seedRectangulo)).toBeNull();
      expect(
        validarCoordenadasPoligono(anilloCircular(MAX_VERTICES_POLIGONO)),
      ).toBeNull();
    });

    it.each([
      ['vertices null', [null, null, null, null]],
      ['vertices string', [['a', 'b'], ['c', 'd'], ['e', 'f'], ['a', 'b']]],
      ['coordenada NaN', [[-62.58, Number.NaN], [-62.57, -17.74], [-62.57, -17.73], [-62.58, Number.NaN]]],
      ['coordenada Infinity', [[-62.58, Number.POSITIVE_INFINITY], [-62.57, -17.74], [-62.57, -17.73], [-62.58, Number.POSITIVE_INFINITY]]],
      ['lng fuera de rango (200)', [[200, -17.74], [-62.57, -17.74], [-62.57, -17.73], [200, -17.74]]],
      ['lat fuera de rango (95)', [[-62.58, 95], [-62.57, -17.74], [-62.57, -17.73], [-62.58, 95]]],
      ['mas de 1000 vertices (1001)', anilloCircular(MAX_VERTICES_POLIGONO + 1)],
      ['5000 vertices (DoS)', anilloCircular(5000)],
    ])('rechaza: %s', (_caso, anillo) => {
      expect(validarCoordenadasPoligono(anillo)).not.toBeNull();
    });
  });
});
