/**
 * Cómo se lee cada hallazgo. El contenedor trae un código de una lista cerrada (`Hallazgo`, en el formato); uno
 * que no esté aquí se enseña tal cual.
 */

import type { Idioma } from './idioma';

const NOMBRES: Readonly<Record<string, Record<Idioma, string>>> = {
  ausente: { es: 'ausente', en: 'missing' },
  caries: { es: 'caries', en: 'caries' },
  restauracion: { es: 'restauración', en: 'restoration' },
  calculo_pulpar: { es: 'cálculo pulpar', en: 'pulp stone' },
  perdida_osea_periodontal: { es: 'pérdida ósea periodontal', en: 'periodontal bone loss' },
  aparato_ortodoncico: { es: 'aparato de ortodoncia', en: 'orthodontic appliance' },
};

export const nombreDeHallazgo = (codigo: string, idioma: Idioma): string => NOMBRES[codigo]?.[idioma] ?? codigo;
