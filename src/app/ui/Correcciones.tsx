/**
 * Lo que una persona corrigió de la segmentación de un modelo: en la tarjeta del diente y en la hoja
 * de cada segmentación de «Contenedor».
 *
 * ⚠️ **Lo corregido es el borde, no el número.** El número del diente lo sigue poniendo el modelo, y la
 * tarjeta lo dice: sin esa frase se leería que alguien ha comprobado qué diente es.
 */

import type { BordeCorregido, correccionDe, Segmentacion } from '../Segmentacion';
import { nombreEn, TEXTOS_FICHA } from './DatosFicha';
import { fecha, numero, useIdioma, type Idioma } from './idioma';

const es = {
  loCorrigio: 'Su borde en el escaneo lo corrigió una persona:',
  sinPapel: 'no dice su papel',
  sinFecha: 'sin fecha',
  numeroDelModelo: 'El número del diente sigue siendo del modelo.',
  saleDe: 'El borde nuevo sale de:',
  vertices: (n: number, dicho: string) => `${dicho} ${n === 1 ? 'vértice cambiado' : 'vértices cambiados'}`,
  sinDeclarar: 'Alguien cambió la segmentación después del modelo, y el contenedor no dice quién ni en qué dientes',
  etiquetas: 'etiquetas',
  salida: {
    unchanged: 'las que escribió el modelo, comprobado con su hash',
    changed: 'alguien las cambió después del modelo',
    unverifiable: 'no se puede comprobar si alguien las cambió: el modelo no dejó su hash',
  } as Record<string, string>,
  sinDecirQuien: 'no dice quién ni en qué dientes',
  corregido: 'borde corregido',
};

const TEXTOS: Record<Idioma, typeof es> = {
  es,
  en: {
    loCorrigio: 'A person corrected its border in the scan:',
    sinPapel: 'it does not say their role',
    sinFecha: 'no date',
    numeroDelModelo: 'The tooth number is still the model’s.',
    saleDe: 'The new border comes from:',
    vertices: (n, dicho) => `${dicho} ${n === 1 ? 'vertex' : 'vertices'} changed`,
    sinDeclarar: 'Someone changed the segmentation after the model, and the container does not say who or on which teeth',
    etiquetas: 'labels',
    salida: {
      unchanged: 'the ones the model wrote, checked against its hash',
      changed: 'someone changed them after the model',
      unverifiable: 'it cannot be checked whether anyone changed them: the model left no hash',
    },
    sinDecirQuien: 'it does not say who or on which teeth',
    corregido: 'corrected border',
  },
};

/** Quién, por su papel, y cuándo. */
function Quien({ borde: { por, fecha: dia } }: { borde: BordeCorregido }) {
  const idioma = useIdioma();
  const t = TEXTOS[idioma];
  return <>{por ? TEXTOS_FICHA[idioma].autores[por] : t.sinPapel}, {dia ? fecha(idioma, dia) : t.sinFecha}</>;
}

function Vertices({ borde: { vertices } }: { borde: BordeCorregido }) {
  const idioma = useIdioma();
  return vertices === null ? null : <> · {TEXTOS[idioma].vertices(vertices, numero(idioma, vertices))}</>;
}

/** En la tarjeta del diente, debajo de qué modelo lo segmentó. */
export function CorreccionDePieza({ id, borde }: NonNullable<ReturnType<typeof correccionDe>>) {
  const t = TEXTOS[useIdioma()];
  if (!borde) return <p className="nota"><span className="sinver">{t.sinDeclarar}</span> · <code>{id}</code></p>;
  return (
    <p className="nota"><b>{t.loCorrigio}</b> <Quien borde={borde} />. {t.numeroDelModelo}
      {borde.origen && <> {t.saleDe} <q><bdi>{borde.origen}</bdi></q></>}
      <Vertices borde={borde} /> · <code>{id}</code></p>
  );
}

/** En «Contenedor», las filas de una segmentación. Sin nada que decir, ninguna. */
export function FilasDeCorreccion({ s: { salida, bordes } }: { s: Segmentacion }) {
  const t = TEXTOS[useIdioma()];
  const sinDeclarar = salida === 'changed' && bordes.size === 0;
  return (
    <>
      {salida && <><dt>{t.etiquetas}</dt><dd>{nombreEn(t.salida, salida)}
        {sinDeclarar && <> · <span className="sinver">{t.sinDecirQuien}</span></>}</dd></>}
      {bordes.size > 0 && (
        <><dt>{t.corregido}</dt><dd>{[...bordes].sort(([a], [b]) => a - b).map(([fdi, borde]) => (
          <div key={fdi}><b>{fdi}</b> · <Quien borde={borde} /><Vertices borde={borde} />
            {borde.origen && <> · <q><bdi>{borde.origen}</bdi></q></>}</div>
        ))}</dd></>
      )}
    </>
  );
}
