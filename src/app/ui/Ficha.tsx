/**
 * La ficha de la pieza seleccionada, FLOTANDO sobre el lienzo, junto a donde se mira.
 *
 * De dónde viene cada parte va escrito: la geometría la segmentó un modelo (Layer 3), lo
 * clínico lo dice un informe que firmó una persona (Layer 1) y lo de la ficha del caso lo
 * escribió alguien a mano. Son fuentes distintas, y presentarlas juntas sin decirlo las
 * igualaría: cada una va en su bloque.
 */

import { Fragment } from 'react';

import { avisoDeFrontera, type MetaSegmentacion } from '../../uos/Derivados';
import { deLaPieza, esDeOtraVisita } from '../../uos/FichaCaso';
import { calculada } from '../../uos/Inferencia';
import type { Caso } from '../Caso';
import { correccionDe, margenDePieza, type FronteraPieza } from '../Segmentacion';
import { CorreccionDePieza } from './Correcciones';
import { DatosFicha, PorEncargo } from './DatosFicha';
import { Huella } from './DeDondeSale';
import { FichaClinica, FilasClinicas } from './FichaClinica';
import { useIdioma, type Idioma } from './idioma';
import { HuecosDePieza } from './PanelFichaCaso';

export type Seleccion =
  | { readonly tipo: 'ninguna' }
  | { readonly tipo: 'pieza'; readonly fdi: number }
  /** Un clic que no acertó ninguna pieza: encía, vacío o sin asignar. En qué lado, si hay dos. */
  | { readonly tipo: 'fallo'; readonly lado: number };

const es = {
  pincha: 'pincha un diente para aislarlo y ver qué dice de él el informe',
  noHayPieza: 'ahí no hay pieza: encía, o sin asignar',
  verArcada: 'ver la arcada entera',
  sinInforme: 'el informe no dice nada de esta pieza',
  noSegmentada: 'la segmentación no trae esta pieza',
  // ⚠️ En español la frase es la del lector tal cual (`avisoDeFrontera`, con tests): así no
  // hay dos redacciones que puedan separarse. En inglés se rehace con los mismos números.
  aviso: (_f: FronteraPieza, delLector: string) => delLector,
  segmentadaPor: 'segmentada por',
  capa: (n: number) => `Capa ${n}`,
  capaNoDeclarada: 'Capa no declarada',
  propuesto: 'lo propuso un modelo: no está transcrito del informe',
  calculado: 'lo midió un programa, con los números de diente que puso un modelo',
  modelo: 'modelo',
  noDeclarado: 'no declarado',
  saleDe: 'sale de',
  sinResolver: 'el emisor no identifica de qué documento sale',
  enLaFicha: 'Ficha del caso',
  aparte: 'no es el informe, ni lo propuso un modelo',
  deSuZona: 'Dicho de toda la boca o de su zona:',
  deSuEncargo: 'lo demás de su encargo',
  nadaEnLaFicha: 'La ficha no dice nada de esta pieza. No quiere decir que esté sana: está en blanco.',
  loDemas: 'Lo que no sale aquí no consta de esta pieza. No quiere decir que esté sana.',
  fichaRechazada: 'La ficha no se enseña. El porqué está en la esquina «Ficha del caso».',
  fichaDeOtra: 'La ficha que trae el contenedor es de otra visita.',
};

const TEXTOS: Record<Idioma, typeof es> = {
  es,
  en: {
    pincha: 'click a tooth to isolate it and see what the report says about it',
    noHayPieza: 'no tooth there: gingiva, or unassigned',
    verArcada: 'show the whole arch',
    sinInforme: 'the report says nothing about this tooth',
    noSegmentada: 'the segmentation does not include this tooth',
    aviso: (f) => `⚠️ the crop of this tooth is NOT reliable: it measures `
      + `${f.mesiodistal_mm.toFixed(1)} mm mesiodistal against ${f.table_mm.toFixed(1)} in the `
      + `table, ${Math.abs(f.excess_mm).toFixed(1)} mm ${f.excess_mm > 0 ? 'wider' : 'narrower'}. `
      + `When selected it may carry surface that is not its own`,
    segmentadaPor: 'segmented by',
    capa: (n) => `Layer ${n}`,
    capaNoDeclarada: 'Layer not declared',
    propuesto: 'proposed by a model: not transcribed from the report',
    calculado: 'measured by a program, using the tooth numbers a model gave',
    modelo: 'model',
    noDeclarado: 'not declared',
    saleDe: 'comes from',
    sinResolver: 'the emitter does not identify which document it comes from',
    enLaFicha: 'Dental record',
    aparte: 'it is not the report, and no model proposed it',
    deSuZona: 'Said of the whole mouth or of its area:',
    deSuEncargo: 'the rest of its order',
    nadaEnLaFicha: 'The record says nothing about this tooth. That does not mean it is healthy: it is blank.',
    loDemas: 'Whatever is not here is not on record for this tooth. That does not mean it is healthy.',
    fichaRechazada: 'The record is not shown. The “Dental record” corner says why.',
    fichaDeOtra: 'The record in this container belongs to another visit.',
  },
};

interface Props {
  readonly caso: Caso;
  readonly seleccion: Seleccion;
  readonly alCerrar: () => void;
}

export function Ficha({ caso, seleccion, alCerrar }: Props) {
  const idioma = useIdioma();
  const t = TEXTOS[idioma];
  const { frontera, margen } = caso;
  // Sin etiquetas no hay nada que decir.
  if (!caso.hayEtiquetas) return null;
  if (seleccion.tipo === 'ninguna') {
    return <div className="tarjeta"><p className="nota">{t.pincha}</p></div>;
  }
  if (seleccion.tipo === 'fallo') {
    // Ni encía ni vacío se distinguen del «no ha acertado»: los tres significan «aquí no
    // hay pieza», y decirlo es lo que permite comprobar si la segmentación cubre lo que
    // debería. Callar sería indistinguible de que el picking esté roto.
    return <div className="tarjeta"><p className="nota">{t.noHayPieza}</p></div>;
  }
  const { fdi } = seleccion;
  // ⚠️ **Una pieza sin ficha clínica tiene que decirlo igual**, o no se distingue de «el
  // clic no ha acertado nada». El código FDI va siempre, venga o no con texto.
  const p = caso.piezas.get(String(fdi));
  // Con dos visitas se elige la misma pieza en las dos, y una puede no traerla.
  const segmentada = caso.segmentadas.includes(fdi);
  // La Capa que DECLARA el sidecar de la segmentación que numera, o ninguna si no la declara.
  const capa = caso.segmentaciones.find((s) => s.id === caso.etiquetas)?.capa ?? null;
  // ⚠️ **Lo que dice la segmentación de ESTA pieza, al lado de lo que dice el informe.** Sin
  // el aviso de frontera, el visor enciende una corona que arrastra medio diente vecino y
  // lo que se lee al lado —color, hallazgos— es correcto: quien mira concluye que la
  // geometría también. `avisoDeFrontera` es la regla del lector, la misma que tiene tests.
  const aviso = frontera ? avisoDeFrontera({ per_tooth_boundary: {
    criterion: '', note: '', teeth: Object.fromEntries(frontera.piezas) },
  } as unknown as MetaSegmentacion, fdi) : '';
  const datosFrontera = frontera?.piezas.get(fdi);
  const lineaMargen = margen ? margenDePieza(margen.margen, fdi, idioma) : null;
  const correccion = segmentada ? correccionDe(caso.segmentaciones, caso.etiquetas, fdi) : null;
  return (
    <div className={`tarjeta con-pieza${caso.ficha ? ' con-ficha' : ''}`}>
      <button className="cerrar" title={t.verArcada} onClick={alCerrar}>✕</button>
      <div>
        <p className="pieza-fdi">FDI <b>{fdi}</b></p>
        {p
          ? <div><FichaClinica fdi={fdi} pieza={p} segmentada assets={caso.manifiesto.assets} /></div>
          : <p className="nota">{t.sinInforme}</p>}
      </div>
      <DeLaFicha caso={caso} fdi={String(fdi)} />
      {/* Lo que dice un modelo, en su propio bloque: nunca dentro de lo transcrito. */}
      <div>
        {caso.inferencias.map((inf) => {
          const suya = inf.piezas.get(String(fdi));
          return suya && (
            <div key={inf.id} className="inferida">
              <p className="nota"><span className="l3">{t.capa(inf.capa)}</span>{' '}
                {calculada(suya) ? t.calculado : t.propuesto}</p>
              <FilasClinicas pieza={suya} assets={caso.manifiesto.assets} />
              <p className="nota">{t.modelo} {inf.modelo ?? <span className="sinver">{t.noDeclarado}</span>}
                {' · '}{inf.sinResolver ? <span className="sinver">{t.sinResolver}</span>
                  : <>{t.saleDe} {inf.fuentes.map((f, i) => <Fragment key={f}>{i > 0 && ', '}<Huella de={f} /></Fragment>)}</>}</p>
            </div>
          );
        })}
        {aviso && datosFrontera && <p className="aviso-frontera">{t.aviso(datosFrontera, aviso)}{' '}
          · <code>{frontera!.id}</code></p>}
        {lineaMargen && <p className="nota">{lineaMargen} · <code>{margen!.id}</code></p>}
        {segmentada ? <p className="nota">{t.segmentadaPor} {caso.segmentador || '—'} ·{' '}
          {capa !== null ? <span className="l3">{t.capa(capa)}</span>
            : <span className="sinver">{t.capaNoDeclarada}</span>}</p>
          : <p className="nota sinver">{t.noSegmentada}</p>}
        {correccion && <CorreccionDePieza {...correccion} />}
      </div>
    </div>
  );
}

/** Lo que la ficha del caso dice de la pieza, en su propio bloque. */
function DeLaFicha({ caso: { ficha, manifiesto, visita }, fdi }: { caso: Caso; fdi: string }) {
  const t = TEXTOS[useIdioma()];
  if (!ficha) return null;
  const titulo = <p className="nota"><b>{t.enLaFicha}</b> · {t.aparte}</p>;
  if (ficha.rechazo || esDeOtraVisita(ficha, manifiesto, visita?.id ?? null)) {
    return <div className="de-la-ficha">{titulo}
      <p className="nota sinver">{ficha.rechazo ? t.fichaRechazada : t.fichaDeOtra}</p></div>;
  }
  const { suyo, deSuZona, deSuEncargo } = deLaPieza(ficha.datos, fdi);
  // Un hueco puede ser de muchas piezas a la vez: aquí, sólo lo de ésta.
  const huecos = ficha.huecos.map((h) => ({ ...h,
    targets: h.targets.filter((l) => l.tooth === fdi && !l.supernumerary) })).filter((h) => h.targets.length);
  return (
    <div className="de-la-ficha">
      {titulo}
      <DatosFicha datos={suyo} dicho={{ fdi }} />
      {deSuEncargo.length > 0 && (
        <details><summary className="nota">{t.deSuEncargo}</summary><PorEncargo datos={deSuEncargo} /></details>
      )}
      {deSuZona.length > 0 && <><p className="nota">{t.deSuZona}</p><DatosFicha datos={deSuZona} /></>}
      {huecos.length > 0 && <HuecosDePieza huecos={huecos} fdi={fdi} />}
      <p className="nota">{suyo.length + deSuZona.length ? t.loDemas : t.nadaEnLaFicha}</p>
    </div>
  );
}
