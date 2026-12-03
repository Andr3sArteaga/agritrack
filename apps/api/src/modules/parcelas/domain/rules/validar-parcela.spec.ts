import {
  existeNombreParcelaDuplicado,
  normalizarNombreParcela,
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
});
