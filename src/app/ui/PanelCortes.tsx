/**
 * Los tres cortes del CBCT que pasan por la pieza elegida, junto a su ficha.
 *
 * ⚠️ **Son para consultar, y el panel dice todo lo que limita lo que se ve**: que donde sale
 * rayado no hay corte, a cuánto está el axial del centro, que los grises no son unidades
 * Hounsfield y que la colocación falla 1–3 mm y nadie la ha comprobado. No hay herramienta de
 * medir, a propósito: medir sobre esto es una función de producto sanitario.
 *
 * El trabajo —leer, comprobar la huella, descomprimir— es del Worker (`LectorCortes`). Los
 * nombres de los ficheros y los datos del paciente no llegan hasta aquí.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Vector3 } from 'three';

import type { Ventana } from '../../uos/Dicom';
import type { Imagen, Omitidos, ResumenSerie, TresCortes } from '../../uos/Serie';
import type { Caso } from '../Caso';
import { LectorCortes } from '../LectorCortes';
import { desdeCanonico, type Colocacion } from '../Marcos';
import { aPixeles } from '../PintaCorte';
import { numero, useIdioma, type Idioma } from './idioma';
import { useAltoPublicado } from './useAltoPublicado';

/** Lo que hay en cada borde de la imagen: arriba, a la derecha, abajo y a la izquierda. */
type Lados = readonly [string, string, string, string];

const es = {
  titulo: (fdi: number) => `CBCT · pieza ${fdi}`,
  uso: 'para consultar, no para diagnosticar',
  axial: 'Axial',
  coronal: 'Coronal',
  sagital: 'Sagital',
  ladosAxial: ['ant.', 'izda.', 'post.', 'dcha.'] as Lados,
  ladosCoronal: ['sup.', 'izda.', 'inf.', 'dcha.'] as Lados,
  ladosSagital: ['sup.', 'post.', 'inf.', 'ant.'] as Lados,
  desvio: (mm: string, arriba: boolean) =>
    `el corte real más próximo, ${mm} mm por ${arriba ? 'encima' : 'debajo'} del centro`,
  aSuAltura: (n: string) => `${n} cortes reales, cada uno a su altura`,
  nivel: 'nivel',
  ancho: 'ancho',
  restablecer: 'restablecer',
  fuera: (n: string) => `El CBCT de este caso no viaja en el contenedor, que declara la huella de
    sus ${n} cortes. Para ver los de esta pieza, abre su carpeta DICOM.`,
  abrir: 'Abrir la carpeta DICOM…',
  otra: 'otra carpeta',
  noSube: 'El navegador puede llamarlo «subir»: no sale de tu equipo.',
  buscando: 'Buscando los cortes de este caso',
  leyendo: 'Leyendo y comprobando los cortes',
  de: (hechos: string, total: string) => `${hechos} de ${total}`,
  ninguno: 'No se enseña ningún corte:',
  faltan: (hay: string, total: string) => `Hay ${hay} de los ${total} cortes que declara el contenedor.`,
  noSeEnsenan: (n: string) => `${n} no se enseñan:`,
  reescritos: (n: string, total: string) => `${n} de los ${total} cortes leídos vienen de ficheros
    que han cambiado desde que se escribió el contenedor. Sus píxeles son los mismos.`,
  sinCamino: (marco: ReactNode) => <>No hay cortes de esta pieza: ninguna registración declarada
    une el marco del CBCT ({marco}) con el de la escena, y colocarla a ojo sería inventar un
    alineamiento.</>,
  sinPartes: `No hay cortes: el contenedor no declara los de su CBCT uno a uno, y sin eso no se
    puede comprobar que una serie sea la suya.`,
  rayado: 'Lo rayado no tiene imagen: ahí no hay corte, o el CBCT no llega.',
  grises: 'Grises de CBCT, no unidades Hounsfield calibradas.',
  enSuMarco: 'El CBCT ya está en el marco de la escena.',
  colocacion: (como: ReactNode, sinVerificar: boolean) => <>La pieza puede estar 1–3 mm fuera del
    centro: la colocación ({como}) {sinVerificar ? 'no la ha comprobado ninguna persona'
      : 'consta como comprobada por una persona'}.</>,
};

const TEXTOS: Record<Idioma, typeof es> = {
  es,
  en: {
    titulo: (fdi) => `CBCT · tooth ${fdi}`,
    uso: 'for reference, not for diagnosis',
    axial: 'Axial',
    coronal: 'Coronal',
    sagital: 'Sagittal',
    ladosAxial: ['A', 'L', 'P', 'R'],
    ladosCoronal: ['S', 'L', 'I', 'R'],
    ladosSagital: ['S', 'P', 'I', 'A'],
    desvio: (mm, arriba) => `the nearest real slice, ${mm} mm ${arriba ? 'above' : 'below'} the center`,
    aSuAltura: (n) => `${n} real slices, each at its own height`,
    nivel: 'level',
    ancho: 'width',
    restablecer: 'reset',
    fuera: (n) => `This case’s CBCT does not travel in the container, which declares the hash of its
      ${n} slices. To see the ones for this tooth, open its DICOM folder.`,
    abrir: 'Open the DICOM folder…',
    otra: 'another folder',
    noSube: 'The browser may call it “uploading”: it does not leave your computer.',
    buscando: 'Looking for the slices of this case',
    leyendo: 'Reading and checking the slices',
    de: (hechos, total) => `${hechos} of ${total}`,
    ninguno: 'No slice is shown:',
    faltan: (hay, total) => `${hay} of the ${total} slices the container declares are here.`,
    noSeEnsenan: (n) => `${n} not shown:`,
    reescritos: (n, total) => `${n} of the ${total} slices read come from files that changed after
      the container was written. Their pixels are the same.`,
    sinCamino: (marco) => <>No slices for this tooth: no declared registration joins the CBCT frame
      ({marco}) to the scene, and placing it by eye would be inventing an alignment.</>,
    sinPartes: `No slices: the container does not declare the ones in its CBCT one by one, and
      without that there is no way to check that a series is its own.`,
    rayado: 'Hatched areas have no image: there is no slice there, or the CBCT does not reach.',
    grises: 'CBCT grays, not calibrated Hounsfield units.',
    enSuMarco: 'The CBCT is already in the frame of the scene.',
    colocacion: (como, sinVerificar) => <>The tooth may be 1–3 mm off center: the placement
      ({como}) {sinVerificar ? 'has not been checked by any person'
        : 'is declared as checked by a person'}.</>,
  },
};

type Serie =
  | { readonly fase: 'cerrada' }
  | { readonly fase: 'abriendo'; readonly hechos: number; readonly total: number }
  | { readonly fase: 'rechazada'; readonly motivo: string }
  | { readonly fase: 'abierta'; readonly resumen: ResumenSerie };

/** Lo que hay de una pieza. Lleva su código para no pintar los cortes de una bajo el nombre de otra. */
type DePieza = { readonly fdi: number } & (
  | { readonly fase: 'leyendo'; readonly hechos: number; readonly total: number }
  | { readonly fase: 'fallo'; readonly motivo: string }
  | { readonly fase: 'lista'; readonly cortes: TresCortes });

interface Props {
  readonly caso: Caso;
  /** La pieza elegida. Sin ninguna no se pinta nada, pero la serie sigue abierta. */
  readonly fdi: number | null;
  /** El centro de una pieza en el marco canónico. Lo sabe el visor. */
  readonly centroDe: (fdi: number) => Vector3 | null;
}

export function PanelCortes({ caso, fdi, centroDe }: Props) {
  const idioma = useIdioma();
  const t = TEXTOS[idioma];
  const n = (v: number): string => numero(idioma, v);
  const { volumen } = caso;
  const lector = useRef<LectorCortes | null>(null);
  /** Los cortes ya leídos de esta serie: volver a una pieza no la lee otra vez. */
  const leidas = useRef(new Map<number, TresCortes>());
  const [serie, setSerie] = useState<Serie>({ fase: 'cerrada' });
  const [pieza, setPieza] = useState<DePieza | null>(null);
  const [ventana, setVentana] = useState<Ventana | null>(null);
  const colocacion = volumen && volumen.cortes > 0 ? volumen.colocacion : null;
  const abierta = serie.fase === 'abierta';

  /** Abre la serie: la de la carpeta o, con `null`, la que viaja dentro. */
  function abre(carpeta: readonly File[] | null): void {
    lector.current?.dispose();
    leidas.current.clear();
    const nuevo = lector.current = new LectorCortes();
    setSerie({ fase: 'abriendo', hechos: 0, total: 0 });
    nuevo.abre(caso.fichero, volumen!.id, carpeta,
      (hechos, total) => setSerie({ fase: 'abriendo', hechos, total }),
    ).then((resumen) => {
      setVentana(resumen.ventana);
      setSerie({ fase: 'abierta', resumen });
    }, (e: Error) => setSerie({ fase: 'rechazada', motivo: e.message }));
  }

  // Cerrar el caso termina el Worker, aunque esté a media lectura.
  useEffect(() => () => lector.current?.dispose(), []);

  // La serie que viaja dentro se abre sola, y sólo cuando alguien elige la primera pieza.
  useEffect(() => {
    if (fdi !== null && colocacion && !volumen!.externo && serie.fase === 'cerrada') abre(null);
  });

  useEffect(() => {
    if (fdi === null || !abierta || !colocacion) return;
    const ya = leidas.current.get(fdi);
    if (ya) { setPieza({ fdi, fase: 'lista', cortes: ya }); return; }
    const centro = centroDe(fdi);
    if (!centro) {
      setPieza({ fdi, fase: 'fallo', motivo: 'nada de lo que se dibuja lleva el código de esta pieza' });
      return;
    }
    let vigente = true;
    const pon = (d: DePieza): void => { if (vigente) setPieza(d); };
    pon({ fdi, fase: 'leyendo', hechos: 0, total: 0 });
    lector.current!.corta(desdeCanonico(colocacion, centro).toArray(),
      (hechos, total) => pon({ fdi, fase: 'leyendo', hechos, total }),
    ).then((cortes) => {
      if (!cortes) return;
      leidas.current.set(fdi, cortes);
      pon({ fdi, fase: 'lista', cortes });
    }, (e: Error) => pon({ fdi, fase: 'fallo', motivo: e.message }));
    return () => { vigente = false; };
  }, [abierta, fdi, colocacion, centroDe]);

  if (!volumen || fdi === null) return null;
  const carpeta = (texto: string) => (
    <label className="guardar carpeta">{texto}
      <input type="file" multiple webkitdirectory="" onChange={(e) => {
        const ficheros = [...e.target.files ?? []];
        e.target.value = ''; // para poder elegir otra vez la misma
        if (ficheros.length) abre(ficheros);
      }} />
    </label>
  );
  if (!colocacion) {
    return (
      <Caja titulo={t.titulo(fdi)}>
        <p className="nota">{volumen.cortes ? t.sinCamino(<code>{volumen.marco}</code>) : t.sinPartes}</p>
      </Caja>
    );
  }
  if (serie.fase !== 'abierta') {
    return (
      <Caja titulo={t.titulo(fdi)}>
        {serie.fase === 'abriendo'
          ? <Progreso que={t.buscando} de={serie} />
          : <>
            {serie.fase === 'rechazada'
              && <p className="error">{t.ninguno} <span lang="es">{serie.motivo}</span>.</p>}
            {volumen.externo && <>
              <p className="nota">{t.fuera(n(volumen.cortes))}</p>
              <p>{carpeta(t.abrir)} <span className="nota">{t.noSube}</span></p>
            </>}
          </>}
      </Caja>
    );
  }
  const { resumen } = serie;
  const suya = pieza?.fdi === fdi ? pieza : null;
  return (
    <Caja titulo={t.titulo(fdi)} mandos={<>
      {suya?.fase === 'lista' && ventana
        && <Ventanas ventana={ventana} deSalida={resumen.ventana} alCambiar={setVentana} />}
      {volumen.externo && carpeta(t.otra)}
    </>}>
      {suya?.fase === 'fallo'
        ? <p className="error">{t.ninguno} <span lang="es">{suya.motivo}</span>.</p>
        // Mientras se leen, los marcos vacíos: si el panel encogiera y volviera a crecer con cada
        // pieza, el modelo daría un salto cada vez.
        : <TresVistas cortes={suya?.fase === 'lista' ? suya.cortes : null} ventana={ventana ?? resumen.ventana} />}
      {suya?.fase === 'leyendo' && <Progreso que={t.leyendo} de={suya} />}
      {resumen.encontrados < resumen.declarados && <p className="nota sinver">
        {t.faltan(n(resumen.encontrados), n(resumen.declarados))} <Motivos de={resumen.omitidos} /></p>}
      {suya?.fase === 'lista' && <>
        {suya.cortes.reescritos > 0 && <p className="nota sinver">
          {t.reescritos(n(suya.cortes.reescritos), n(suya.cortes.leidos))}</p>}
        {suya.cortes.omitidos.size > 0
          && <p className="nota sinver"><Motivos de={suya.cortes.omitidos} /></p>}
        <p className="nota">{conHuecos(suya.cortes) && t.rayado} {t.grises} {colocacion.pasos.length === 0 ? t.enSuMarco
          : t.colocacion(<Registros de={colocacion} />, colocacion.sinVerificar)}</p>
      </>}
    </Caja>
  );
}

function Caja({ titulo, mandos, children }: {
  titulo: string; mandos?: ReactNode; children: ReactNode;
}) {
  const t = TEXTOS[useIdioma()];
  const raiz = useRef<HTMLElement>(null);
  // El modelo y los avisos se apoyan encima.
  useAltoPublicado(raiz, '--alto-cortes');
  return (
    <section id="cortes" ref={raiz} aria-label={titulo}>
      <header><h3>{titulo}</h3><span className="sinver">{t.uso}</span>{mandos}</header>
      {children}
    </section>
  );
}

function Progreso({ que, de }: { que: string; de: { hechos: number; total: number } }) {
  const idioma = useIdioma();
  return (
    <p className="nota">{que}{de.total > 0
      && <> · {TEXTOS[idioma].de(numero(idioma, de.hechos), numero(idioma, de.total))}</>}
      <progress value={de.hechos} max={de.total || 1} /></p>
  );
}

function TresVistas({ cortes: c, ventana }: { cortes: TresCortes | null; ventana: Ventana }) {
  const idioma = useIdioma();
  const t = TEXTOS[idioma];
  const pie = c && t.aSuAltura(numero(idioma, c.leidos));
  return (
    <div className="vistas-corte">
      <Vista titulo={t.axial} lados={t.ladosAxial} imagen={c?.axial} ventana={ventana}
        pie={c && t.desvio(numero(idioma, Math.abs(c.desvio), 2), c.desvio > 0)} />
      <Vista titulo={t.coronal} lados={t.ladosCoronal} imagen={c?.coronal} ventana={ventana} pie={pie} />
      <Vista titulo={t.sagital} lados={t.ladosSagital} imagen={c?.sagital} ventana={ventana} pie={pie} />
    </div>
  );
}

const conHuecos = (c: TresCortes): boolean =>
  [c.axial, c.coronal, c.sagital].some(({ gris }) => gris.some(Number.isNaN));

function Vista({ titulo, lados, imagen, ventana, pie }: {
  titulo: string; lados: Lados; imagen: Imagen | undefined; ventana: Ventana; pie: string | null;
}) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const l = lienzo.current;
    if (!l || !imagen) return;
    l.width = imagen.ancho;
    l.height = imagen.alto;
    l.getContext('2d')!.putImageData(new ImageData(aPixeles(imagen, ventana), imagen.ancho), 0, 0);
  }, [imagen, ventana]);
  const mm = imagen && [imagen.ancho * imagen.paso[0], imagen.alto * imagen.paso[1]] as const;
  return (
    <figure className="vista">
      <div className="corte" style={mm && { aspectRatio: `${mm[0]} / ${mm[1]}` }}>
        {mm && <>
          <canvas ref={lienzo} role="img" aria-label={titulo} />
          {lados.map((l, i) => <span key={i} className="lado">{l}</span>)}
          <span className="cruz" />
          <span className="escala" style={{ width: `${1000 / mm[0]}%` }}>10 mm</span>
        </>}
      </div>
      <figcaption><b>{titulo}</b>{pie && <> · {pie}</>}</figcaption>
    </figure>
  );
}

/** Nivel y ancho de la ventana de grises. Sólo cambia cómo se ve. */
function Ventanas({ ventana: v, deSalida, alCambiar }: {
  ventana: Ventana; deSalida: Ventana; alCambiar: (v: Ventana) => void;
}) {
  const t = TEXTOS[useIdioma()];
  const { nivel, ancho } = deSalida;
  return (
    <span className="ventana">
      <label>{t.nivel} <input type="range" min={nivel - ancho / 2} max={nivel + ancho / 2}
        value={v.nivel} onChange={(e) => alCambiar({ ...v, nivel: e.target.valueAsNumber })} />
        <output>{Math.round(v.nivel)}</output></label>
      <label>{t.ancho} <input type="range" min={Math.ceil(ancho / 50)} max={ancho * 2}
        value={v.ancho} onChange={(e) => alCambiar({ ...v, ancho: e.target.valueAsNumber })} />
        <output>{Math.round(v.ancho)}</output></label>
      <button className="guardar" onClick={() => alCambiar(deSalida)}>{t.restablecer}</button>
    </span>
  );
}

/** Cuántos cortes se quedan fuera, por cada motivo. El motivo lo escribe el lector, en español. */
function Motivos({ de }: { de: Omitidos }) {
  const idioma = useIdioma();
  return <>{[...de].map(([motivo, cuantos]) => (
    <span key={motivo}>{TEXTOS[idioma].noSeEnsenan(numero(idioma, cuantos))} <span lang="es">{motivo}</span>. </span>
  ))}</>;
}

function Registros({ de }: { de: Colocacion }) {
  const idioma = useIdioma();
  return <>{de.pasos.map(({ registro: r }, i) => (
    <span key={r.id}>{i > 0 && ' + '}<code>{r.id}</code>
      {r.rms_error_mm != null && ` · rms ${numero(idioma, r.rms_error_mm, 2)} mm`}</span>
  ))}</>;
}
