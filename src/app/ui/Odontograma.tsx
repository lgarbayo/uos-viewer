/**
 * Las dos arcadas en rejilla FDI, que es como se lee un diente en una clínica.
 *
 * ⚠️ **Es PERMANENTE, no un modal.** El odontograma es el ÍNDICE del caso: se pincha un
 * diente, se mira, se pincha el siguiente. Detrás de un botón, mirar dos piezas seguidas
 * costaba cuatro clics. Y en la rejilla un hueco es un hueco: se ve que no hay 18 ni 28 sin
 * contar nada.
 *
 * Con dos visitas sigue siendo UNO, porque lo que se elige es la misma pieza en las dos. Cada
 * casilla se parte en dos mitades, en el mismo orden que los lienzos, y cada una dice lo de su
 * visita. Lo que haya cambiado de una a otra no lo dice nadie.
 */

import { useRef } from 'react';

import { aCss } from '../../uos/Clinico';
import { colorMedido } from '../../uos/Inferencia';
import type { Caso } from '../Caso';
import { nombreDeHallazgo } from './hallazgos';
import { useIdioma, type Idioma } from './idioma';
import { useAltoPublicado } from './useAltoPublicado';

const ARCADAS: readonly (readonly ['superior' | 'inferior', readonly number[]])[] = [
  ['superior', [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28]],
  ['inferior', [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38]],
];

const es = {
  superior: 'superior · derecha del paciente → izquierda',
  inferior: 'inferior · derecha del paciente → izquierda',
  aislar: 'aislar esta pieza',
  noLaTrae: 'la segmentación no trae esta pieza',
  // Las cifras con toFixed(1), como antes: el tooltip no cambia de separador con el idioma.
  recorteFuera: (mm: string, tabla: string) =>
    `recorte fuera del rango de experto: ${mm} mm frente a ${tabla} de tabla`,
  segmentadas: (n: readonly number[]) => <><b>{n.join(' y ')}</b> pieza(s) segmentada(s) · la barra
    de cada casilla es el <b>tercio medio</b> del color medido.</>,
  mitades: 'En cada casilla, la mitad izquierda es la visita de la izquierda y la derecha, la otra.',
  enGris: 'En gris: sin color medido. Se pinta con uno que no es el suyo.',
  hallazgo: '● hallazgo en el informe',
  recorteLeyenda: 'recorte fuera del rango de experto',
};

const TEXTOS: Record<Idioma, typeof es> = {
  es,
  en: {
    superior: 'upper · patient’s right → left',
    inferior: 'lower · patient’s right → left',
    aislar: 'isolate this tooth',
    noLaTrae: 'the segmentation does not include this tooth',
    recorteFuera: (mm, tabla) =>
      `crop outside the expert range: ${mm} mm vs. ${tabla} in the table`,
    segmentadas: (n) => <><b>{n.join(' and ')}</b> segmented {n.join() === '1' ? 'tooth' : 'teeth'} ·
      the bar in each cell is the <b>middle third</b> of the measured color.</>,
    mitades: 'In each cell, the left half is the visit on the left and the right half, the other one.',
    enGris: 'In gray: no measured color. It is painted with one that is not its own.',
    hallazgo: '● finding in the report',
    recorteLeyenda: 'crop outside the expert range',
  },
};

interface Props {
  /** Lo que se ve en cada lado, de izquierda a derecha. `null` si uno aún no ha cargado. */
  readonly casos: readonly (Caso | null)[];
  readonly seleccionada: number | null;
  readonly alPulsar: (fdi: number) => void;
}

export function Odontograma({ casos, seleccionada, alPulsar }: Props) {
  const t = TEXTOS[useIdioma()];
  const raiz = useRef<HTMLDivElement>(null);
  const fronteras = [...new Set(casos.map((c) => c?.frontera?.id).filter((id) => id !== undefined))];

  // La ficha flotante y los cortes se apoyan en la carta. Con un alto fijo se metían por debajo y
  // el último párrafo de la ficha quedaba cortado a media frase.
  useAltoPublicado(raiz, '--alto-carta');

  return (
    <div id="odontograma" className={casos.length > 1 ? 'partida' : undefined} ref={raiz}>
      <div className="fila">
        {ARCADAS.map(([arcada, fdis]) => (
          <div className="arcada" key={arcada}>
            <div className="rotulo">{t[arcada]}</div>
            <div className="dientes">{fdis.map((fdi) => {
              const esta = casos.some((c) => c?.segmentadas.includes(fdi));
              return (
                <button key={fdi} className="diente" data-fdi={fdi} data-hay={esta ? 'si' : 'no'}
                  aria-pressed={seleccionada === fdi} disabled={!esta}
                  title={esta ? t.aislar : t.noLaTrae}
                  onClick={() => alPulsar(fdi)}>
                  <span className="fdi">{fdi}</span>
                  <span className="mitades">
                    {casos.map((c, i) => <Mitad key={i} caso={c} fdi={fdi} />)}
                  </span>
                </button>
              );
            })}</div>
          </div>
        ))}
        <div className="leyenda">
          {casos.length > 1 && <p className="nota">{t.mitades}</p>}
          <p className="nota">{t.segmentadas(casos.flatMap((c) => (c ? [c.segmentadas.length] : [])))}</p>
          <p className="nota">{t.enGris}</p>
          <p className="nota">{t.hallazgo}</p>
          {/* De qué `derived_seg` sale el recorte, y no una Capa supuesta: la Capa la dice su
              sidecar en «Qué se ve» y en Contenedor → Inferencia. */}
          {fronteras.length > 0 && <p className="nota"><span className="recorte">!</span> {t.recorteLeyenda}
            {' '}· <code>{fronteras.join(', ')}</code></p>}
        </div>
      </div>
    </div>
  );
}

/** Lo que una visita dice de una pieza. */
function Mitad({ caso, fdi }: { caso: Caso | null; fdi: number }) {
  const idioma = useIdioma(), t = TEXTOS[idioma];
  const p = caso?.piezas.get(String(fdi)), color = caso && colorMedido(fdi, caso);
  const esta = caso?.segmentadas.includes(fdi) ?? false;
  const recorte = caso?.frontera?.piezas.get(fdi);
  return (
    <span className="mitad" data-hay={caso ? (esta ? 'si' : 'no') : undefined}>
      {/* El tono del tercio medio, el que un dentista compara contra una guía.
          Sin color medido queda gris: ausencia declarada, no un tono. */}
      <span className="tono"
        style={color ? { background: aCss(color.middle) } : undefined} />
      <span className="marcas">
        {p?.findings.length
          ? <span className="hall" title={p.findings.map((f) => nombreDeHallazgo(f, idioma)).join(', ')}>●</span>
          : p ? '·' : ''}
        {esta && recorte && !recorte.within_expert_range && <span className="recorte" title={t.recorteFuera(
          recorte.mesiodistal_mm.toFixed(1), recorte.table_mm.toFixed(1))}>!</span>}
      </span>
    </span>
  );
}
