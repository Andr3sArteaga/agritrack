import { EstadoCampana } from '../../../../generated/prisma/enums';
import { errorTransicionEstadoCampana } from './validar-transicion-estado-campana';

const P = EstadoCampana.PLANIFICADA;
const E = EstadoCampana.EN_CURSO;
const C = EstadoCampana.COSECHADA;

describe('validar-transicion-estado-campana (AUD-009)', () => {
  it.each([
    [P, P, true],
    [P, E, true],
    [P, C, false],
    [E, P, false],
    [E, E, true],
    [E, C, true],
    [C, P, false],
    [C, E, false],
    [C, C, true],
  ])('de %s a %s -> permitida=%s', (actual, nuevo, permitida) => {
    const error = errorTransicionEstadoCampana(actual, nuevo);
    if (permitida) {
      expect(error).toBeNull();
    } else {
      expect(error).toContain(`de ${actual} a ${nuevo}`);
    }
  });
});
