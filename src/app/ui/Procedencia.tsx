/**
 * «Qué se ve»: de dónde sale cada capa del render, sobre el propio lienzo.
 *
 * ⚠️ **Existe por una diferencia de procedencia que la imagen sola no dice.** Un render
 * dental 3D puede ser anatomía de referencia —un CBCT de otra persona ajustado a una
 * radiografía— y verse igual de convincente que éste. Aquí NO hay anatomía de referencia:
 * las coronas son el escaneo intraoral de este paciente, numeradas por un modelo, y el
 * hueso y las raíces son su propio CBCT, colocado con la registración que declara el
 * contenedor. Todo se construye con lo que de verdad se dibuja: lo que no viaja no se
 * menciona como si estuviera.
 *
 * ⚠️ **La numeración FDI es una fila, no una casilla.** No se puede apagar (ver `App`), pero
 * su procedencia —qué modelo, qué Capa, qué pesos— se sigue diciendo aquí.
 */

import type { ReactNode } from 'react';

import type { Cortes } from '../Espaciado';
import type { Caso } from '../Caso';
import type { InfoSuperficie } from '../Superficie';
import { numero, useIdioma, type Idioma } from './idioma';

interface Props {
  readonly caso: Caso;
  /** La superficie del escaneo si se ve con luz. `null`: se ven las gaussianas. */
  readonly superficie: InfoSuperficie | null;
  readonly huesoVisible: boolean;
  readonly alCambiarHueso: (si: boolean) => void;
  readonly enciaVisible: boolean;
  readonly alCambiarEncia: (si: boolean) => void;
  readonly raicesVisibles: boolean;
  readonly alCambiarRaices: (si: boolean) => void;
}

/** Un diagnóstico que escribe el visor o el lector en español: va marcado como tal. */
const Diag = ({ children }: { children: ReactNode }) => <span lang="es">{children}</span>;

const es = {
  aria: 'Qué se ve y de dónde sale',
  titulo: 'Qué se ve',
  coronas: 'Coronas',
  escaneoPaciente: 'escaneo intraoral de este paciente',
  colorApariencia: 'color de la apariencia 3DGS',
  medido: ' · medido',
  noMedido: ' · no medido',
  notaEmisor: 'nota del emisor:',
  formaEscaner: 'forma medida del escáner',
  colorVisualizacion: 'color y opacidad de visualización, no del paciente: este caso no trae apariencia ·',
  gaussianasDe: (n: string) => <>{n} gaussianas de</>,
  unaPorVertice: (n: string) => <>{n} gaussianas, una en cada vértice de</>,
  relieveCon: (de: ReactNode) => <>relieve con las normales de {de}; la malla no se dibuja</>,
  sinRelieve: 'sin relieve:',
  infladas: (n: string, total: string, sigma: string, espaciado: string) =>
    <>{n} de {total} se dibujan con σ ≥ {sigma} mm (90 % del espaciado medido,{' '}
      {espaciado} mm): tamaño de visualización, no medido</>,
  sinNumeracion: 'sin numeración en las coronas:',
  noNumeraEscaner: (id: string) => `${id} no numera ninguna gaussiana del escáner`,
  ningunDerived: 'ningún derived_seg las numera',
  noSePintan: (id: ReactNode) => <>las gaussianas del escáner de {id} no se pintan:</>,
  soloCbct: '. Sólo se ve el CBCT',
  superficieDe: (id: ReactNode) => <>superficie de {id}. La luz y el brillo los pone el visor</>,
  colorMarfil: 'color de visualización, marfil neutro: no hay apariencia que se lo dé',
  heredados: (n: string, total: string) =>
    `${n} de ${total} vértices no tienen encima ninguna gaussiana de su pieza: llevan el color de los de al lado`,
  sinColor: (n: string, total: string) =>
    `${n} de ${total} vértices no tienen de quién tomar el color: van en un marfil neutro, que no es el suyo`,
  superficieSinNumerar: 'la superficie no trae numeración: se ve entera, sin quitar la encía ni aislar una pieza',
  niApariencia: 'este contenedor no trae ni apariencia ni gaussianas del escáner',
  conElBoton: 'La malla de su escaneo sí viaja: se ve con el botón «Con luz y brillo»',
  numeracion: 'Numeración FDI',
  seleccionOdontograma: 'selección y odontograma',
  por: (quien: string) => `por ${quien}`,
  unModelo: 'un modelo',
  capa: (n: number) => `Capa ${n}`,
  capaNoDeclarada: 'Capa no declarada',
  pesos: 'pesos',
  noDeclarado: 'no declarado',
  unidaPor: (malla: ReactNode) => <>unida por los vértices de {malla}, que caen uno a uno sobre
    las gaussianas del escáner</>,
  compuestoNumera: (id: ReactNode, n: string) => <>({id} numera {n} gaussianas del CBCT y
    ninguna del escáner)</>,
  encia: 'Encía',
  visible: 'visible',
  oculta: 'oculta',
  laSepara: (seg: ReactNode, capa: ReactNode) => <>lo separa la numeración {seg} ({capa}): el
    código 0 es la encía y todo lo que el modelo no asignó</>,
  vanConElla: (piezas: readonly number[]) => ` · las piezas ${piezas.join(', ')} van con ella`,
  raices: 'Raíces',
  cbctPaciente: 'CBCT de este paciente',
  raicesNota: (n: string, id: ReactNode, de: ReactNode, modelo: string, capa: ReactNode) =>
    <>{n} gaussianas del CBCT de {id} que {de} asigna a una pieza ({modelo} · {capa}). Densidad
      medida, en marfil de visualización</>,
  modeloNoDeclarado: 'modelo no declarado',
  dienteEntero: 'es el diente entero del CBCT, corona incluida: lo que asoma por encima de la encía lo tapa el escáner',
  alElegir: 'Al elegir una pieza se ve la suya, aunque esta casilla esté quitada. Si trae un trozo de la de al lado, es que el modelo le puso su número',
  hueso: 'Hueso y raíces',
  densidad: (medida: boolean, id: ReactNode) => <>densidad {medida ? 'medida' : 'no medida'}{' '}
    {id}, en gris de visualización: es tejido duro, no una segmentación del hueso</>,
  dibujadas: (n: string, total: string) => ` · ${n} de ${total} gaussianas`,
  enSuSitio: 'ya viaja en el marco de la escena',
  colocadoCon: 'colocado con',
  invertida: ' (invertida)',
  provisional: 'provisional: la calculó un programa y nadie la ha comprobado',
  sinVerificar: 'sin verificar por una persona',
  verificada: 'verificada',
  cortesIncompletos: (c: Cortes, i: Idioma) => <>el CBCT llega con cortes sueltos: {c.n} en{' '}
    {numero(i, c.extension, 1)} mm, donde una serie completa cada {numero(i, c.paso, 2)} mm
    tendría {c.esperados}, y el mayor hueco mide {numero(i, c.hueco, 2)} mm. Las franjas son
    los cortes que faltan, no hueso: el visor no los rellena</>,
  apagadoPorCortes: 'apagado por defecto',
  siguenGaussianas: 'Las raíces y el hueso siguen siendo gaussianas del CBCT. La superficie tapa las raíces que tiene detrás, y el hueso va siempre detrás de ella',
  conductos: 'Conductos nerviosos',
  conductosNota: 'este contenedor no trae esa capa, y el visor no la infiere',
  noEsReferencia: 'No es anatomía de referencia ajustada a una imagen: todo lo dibujado es de este paciente',
  dosModalidades: ', en dos modalidades unidas por una registración declarada',
};

const TEXTOS: Record<Idioma, typeof es> = {
  es,
  en: {
    aria: 'What you see and where it comes from',
    titulo: 'What you see',
    coronas: 'Crowns',
    escaneoPaciente: 'intraoral scan of this patient',
    colorApariencia: 'color from the 3DGS appearance',
    medido: ' · measured',
    noMedido: ' · not measured',
    notaEmisor: 'emitter note:',
    formaEscaner: 'shape measured by the scanner',
    colorVisualizacion: 'display color and opacity, not the patient’s: this case carries no appearance ·',
    gaussianasDe: (n) => <>{n} Gaussians from</>,
    unaPorVertice: (n) => <>{n} Gaussians, one at each vertex of</>,
    relieveCon: (de) => <>relief from the normals of {de}; the mesh itself is not drawn</>,
    sinRelieve: 'no relief:',
    infladas: (n, total, sigma, espaciado) =>
      <>{n} of {total} are drawn with σ ≥ {sigma} mm (90 % of the measured spacing,{' '}
        {espaciado} mm): display size, not measured</>,
    sinNumeracion: 'no numbering on the crowns:',
    noNumeraEscaner: (id) => `${id} numbers none of the scanner Gaussians`,
    ningunDerived: 'no derived_seg numbers them',
    noSePintan: (id) => <>the scanner Gaussians from {id} are not drawn:</>,
    soloCbct: '. Only the CBCT is shown',
    superficieDe: (id) => <>surface from {id}. The viewer adds the light and gloss</>,
    colorMarfil: 'display color, a neutral ivory: there is no appearance to give it',
    heredados: (n, total) =>
      `${n} of ${total} vertices have no Gaussian of their own tooth over them: they take the color of their neighbors`,
    sinColor: (n, total) =>
      `${n} of ${total} vertices have nowhere to take a color from: they are a neutral ivory, which is not theirs`,
    superficieSinNumerar: 'the surface carries no numbering: it is shown whole, without hiding the gingiva or isolating a tooth',
    niApariencia: 'this container carries neither an appearance nor scanner Gaussians',
    conElBoton: 'The mesh of its scan is there: the “With light and gloss” button shows it',
    numeracion: 'FDI numbering',
    seleccionOdontograma: 'selection and odontogram',
    por: (quien) => `by ${quien}`,
    unModelo: 'a model',
    capa: (n) => `Layer ${n}`,
    capaNoDeclarada: 'Layer not declared',
    pesos: 'weights',
    noDeclarado: 'not declared',
    unidaPor: (malla) => <>joined through the vertices of {malla}, which fall one to one on the
      scanner Gaussians</>,
    compuestoNumera: (id, n) => <>({id} numbers {n} CBCT Gaussians and none from the
      scanner)</>,
    encia: 'Gingiva',
    visible: 'visible',
    oculta: 'hidden',
    laSepara: (seg, capa) => <>separated by the numbering {seg} ({capa}): code 0 is the gingiva
      and everything the model left unassigned</>,
    vanConElla: (piezas) => piezas.length === 1 ? ` · tooth ${piezas[0]} goes with it`
      : ` · teeth ${piezas.join(', ')} go with it`,
    raices: 'Roots',
    cbctPaciente: 'this patient’s CBCT',
    raicesNota: (n, id, de, modelo, capa) =>
      <>{n} CBCT Gaussians from {id} that {de} assigns to a tooth ({modelo} · {capa}). Measured
        density, in display ivory</>,
    modeloNoDeclarado: 'model not declared',
    dienteEntero: 'it is the whole tooth from the CBCT, crown included: what rises above the gingiva is covered by the scan',
    alElegir: 'Picking a tooth shows its own, even with this box off. If it carries a bit of the one next to it, the model gave that bit its number',
    hueso: 'Bone and roots',
    densidad: (medida, id) => <>{medida ? 'measured' : 'not measured'} density from {id}, in display
      gray: it is hard tissue, not a bone segmentation</>,
    dibujadas: (n, total) => ` · ${n} of ${total} Gaussians`,
    enSuSitio: 'already travels in the frame of the scene',
    colocadoCon: 'placed with',
    invertida: ' (inverted)',
    provisional: 'provisional: a program computed it and nobody has checked it',
    sinVerificar: 'not verified by a person',
    verificada: 'verified',
    cortesIncompletos: (c, i) => <>the CBCT arrives with missing slices: {c.n} over{' '}
      {numero(i, c.extension, 1)} mm, where a complete series every {numero(i, c.paso, 2)} mm
      would have {c.esperados}, and the largest gap is {numero(i, c.hueco, 2)} mm. The stripes
      are the missing slices, not bone: the viewer does not fill them in</>,
    apagadoPorCortes: 'off by default',
    siguenGaussianas: 'The roots and the bone are still CBCT Gaussians. The surface covers the roots behind it, and the bone is always drawn behind it',
    conductos: 'Nerve canals',
    conductosNota: 'this container does not carry that layer, and the viewer does not infer it',
    noEsReferencia: 'This is not reference anatomy fitted to an image: everything drawn belongs to this patient',
    dosModalidades: ', in two modalities joined by a declared registration',
  },
};

export function Procedencia({
  caso, superficie, huesoVisible, alCambiarHueso, enciaVisible, alCambiarEncia, raicesVisibles,
  alCambiarRaices,
}: Props) {
  const idioma = useIdioma();
  const t = TEXTOS[idioma];
  const n = (v: number) => numero(idioma, v);
  const mm = (v: number, decimales: number) => numero(idioma, v, decimales);
  const { apariencia, escaner, escanerFallido, hueso, segmentador, hayEtiquetas } = caso;
  if (!apariencia && !escaner && !hueso && !escanerFallido && !caso.malla) return null;
  const reg = hueso?.colocacion;
  // El régimen de las etiquetas lo dice SU sidecar, no el visor.
  const seg = caso.segmentaciones.find((s) => s.id === caso.etiquetas);
  /** Lo que numera las coronas del compuesto a través de la malla. Las que salen de ella no se unen a nada. */
  const numeradoPorMalla = escaner && escaner.id !== caso.malla && escaner.numeracion.usada?.via === 'malla'
    ? escaner.numeracion.usada : null;
  const delCompuesto = escaner?.numeracion.delCompuesto ?? null;
  /** La Capa de un `derived_seg` tal como la declara su sidecar. */
  const capaDe = (id: string) => {
    const capa = caso.segmentaciones.find((s) => s.id === id)?.capa;
    return capa != null ? <span className="l3">{t.capa(capa)}</span>
      : <span className="sinver">{t.capaNoDeclarada}</span>;
  };
  const cortes = hueso?.cortes?.incompleto ? hueso.cortes : null;
  /** La apariencia que da su color a lo que se ve. La superficie puede quedarse sin él aunque haya una. */
  const deColor = superficie && superficie.color === null ? null : apariencia;
  /** Quién separa la encía de lo que se ve: las gaussianas y la malla llevan cada una sus etiquetas. */
  const separa = superficie?.numerada ? superficie.etiquetas ?? superficie.id : caso.etiquetas;
  const sinNumerar = superficie && !superficie.numerada && (
    <div className="nota sinver">{t.superficieSinNumerar}
      {superficie.motivo && <>: <Diag>{superficie.motivo}</Diag></>}</div>
  );
  return (
    <aside className="procedencia" aria-label={t.aria}>
      <h3>{t.titulo}</h3>
      <ul>
        {!deColor && superficie && (
          <li>
            <span className="muestra-capa marfil" aria-hidden="true" />
            <div>
              <b>{t.coronas}</b> · {t.formaEscaner}
              <div className="nota">{t.superficieDe(<code>{superficie.id}</code>)}</div>
              <div className="nota">{t.colorMarfil}</div>
              {sinNumerar}
            </div>
          </li>
        )}
        {deColor && (
          <li>
            <span className="muestra-capa corona" aria-hidden="true" />
            <div>
              <b>{t.coronas}</b> · {t.escaneoPaciente}
              {superficie && <div className="nota">{t.superficieDe(<code>{superficie.id}</code>)}</div>}
              <div className="nota">
                {t.colorApariencia} <code>{deColor.id}</code>
                {deColor.medida ? t.medido : t.noMedido}
              </div>
              {/* ⚠️ **La nota del sidecar, tal cual.** En el caso A de noviembre dice que el
                  color está condicionado por la etiqueta de cada gaussiana, y se ve: una
                  franja de encía de unos 2 mm alrededor de cada corona sale del color del
                  diente, porque el ajuste la tomó por diente. El visor no recolorea —el
                  color es el del contenedor—, pero quien mira tiene que poder leerlo. */}
              {deColor.nota && (
                <div className="nota">{t.notaEmisor} <q>{deColor.nota}</q></div>
              )}
              {superficie && superficie.heredados > 0 && <div className="nota">
                {t.heredados(n(superficie.heredados), n(superficie.vertices))}</div>}
              {superficie && superficie.sinColor > 0 && <div className="nota sinver">
                {t.sinColor(n(superficie.sinColor), n(superficie.vertices))}</div>}
              {sinNumerar}
            </div>
          </li>
        )}
        {!apariencia && !superficie && escaner && (
          <li>
            <span className="muestra-capa marfil" aria-hidden="true" />
            <div>
              <b>{t.coronas}</b> · {t.formaEscaner}
              <div className="nota">
                {t.colorVisualizacion}{' '}
                {(escaner.id === caso.malla ? t.unaPorVertice : t.gaussianasDe)(n(escaner.n))}{' '}
                <code>{escaner.id}</code>
              </div>
              <div className="nota">
                {'de' in escaner.relieve
                  ? t.relieveCon(<code>{escaner.relieve.de}</code>)
                  : <>{t.sinRelieve} <Diag>{escaner.relieve.sinRelieve}</Diag></>}
              </div>
              {escaner.infladas > 0 && (
                <div className="nota">
                  {t.infladas(n(escaner.infladas), n(escaner.n), mm(escaner.sigmaMinima, 3),
                    mm(escaner.espaciado, 3))}
                </div>
              )}
              {!escaner.numeracion.usada && (
                <div className="nota sinver">
                  {t.sinNumeracion}{' '}
                  {escaner.numeracion.motivo
                    ? <Diag>{escaner.numeracion.motivo}</Diag>
                    : escaner.numeracion.delCompuesto
                      ? t.noNumeraEscaner(escaner.numeracion.delCompuesto.id)
                      : t.ningunDerived}
                </div>
              )}
            </div>
          </li>
        )}
        {!apariencia && !superficie && !escaner && (
          <li>
            <span className="muestra-capa ausente" aria-hidden="true" />
            <div>
              <b>{t.coronas}</b>
              {escanerFallido
                // El contenedor SÍ las trae: decir que no sería falso.
                ? <div className="nota sinver">{t.noSePintan(<code>{escanerFallido.id}</code>)}{' '}
                  <Diag>{escanerFallido.motivo}</Diag>{t.soloCbct}</div>
                : <div className="nota">{t.niApariencia}{hueso && t.soloCbct}</div>}
              {caso.malla && <div className="nota">{t.conElBoton}</div>}
            </div>
          </li>
        )}
        {hayEtiquetas && (
          <li>
            <span className="muestra-capa numeracion" aria-hidden="true" />
            <div>
              <b>{t.numeracion}</b> · {t.seleccionOdontograma}
              <div className="nota">
                {t.por(segmentador || t.unModelo)}
                {caso.etiquetas && <> · <code>{caso.etiquetas}</code></>} ·{' '}
                {/* La Capa y el régimen, tal como los declara el sidecar: no se suponen. */}
                {seg?.capa != null ? <span className="l3">{t.capa(seg.capa)}</span>
                  : <span className="sinver">{t.capaNoDeclarada}</span>}
                {seg && seg.regimen.length > 0 && <> · {seg.regimen.join(', ')}</>}
                {/* El hash va TAL COMO VIENE: si el emisor declara uno equivocado, el visor no
                    lo corrige ni lo esconde. */}
                {seg && (seg.pesos
                  ? <> · {t.pesos} <code title={seg.pesos}>{seg.pesos.slice(0, 12)}…</code></>
                  : <> · {t.pesos} <span className="sinver">{t.noDeclarado}</span></>)}
              </div>
              {numeradoPorMalla && (
                <div className="nota">
                  {t.unidaPor(<code>{numeradoPorMalla.malla}</code>)}
                  {delCompuesto && delCompuesto.escaner === 0 && <>
                    {' '}{t.compuestoNumera(<code>{delCompuesto.id}</code>, n(delCompuesto.resto))}</>}
                </div>
              )}
            </div>
          </li>
        )}
        {caso.encia && (
          <li>
            <label className="capa-conmutable">
              <input type="checkbox" checked={enciaVisible}
                onChange={(e) => alCambiarEncia(e.target.checked)} />
              <span className="muestra-capa encia" aria-hidden="true" />
              <span><b>{t.encia}</b> · {enciaVisible ? t.visible : t.oculta}</span>
            </label>
            <div className="nota">
              {t.laSepara(<code>{separa}</code>, separa ? capaDe(separa) : t.capaNoDeclarada)}
              {!superficie && caso.sinAislar.length > 0 && t.vanConElla(caso.sinAislar)}
            </div>
          </li>
        )}
        {caso.raices && (
          <li>
            <label className="capa-conmutable">
              <input type="checkbox" checked={raicesVisibles}
                onChange={(e) => alCambiarRaices(e.target.checked)} />
              <span className="muestra-capa raiz" aria-hidden="true" />
              <span><b>{t.raices}</b> · {t.cbctPaciente}</span>
            </label>
            <div className="nota">
              {t.raicesNota(n(caso.raices.n), <code>{caso.raices.id}</code>,
                <code>{caso.raices.de}</code>, caso.raices.modelo ?? t.modeloNoDeclarado,
                capaDe(caso.raices.de))}
            </div>
            <div className="nota">{t.dienteEntero}</div>
            <div className="nota">{t.alElegir}</div>
          </li>
        )}
        {hueso && reg && (
          <li>
            <label className="capa-conmutable">
              <input type="checkbox" checked={huesoVisible}
                onChange={(e) => alCambiarHueso(e.target.checked)} />
              <span className="muestra-capa hueso" aria-hidden="true" />
              <span><b>{t.hueso}</b> · {t.cbctPaciente}</span>
            </label>
            <div className="nota">
              {t.densidad(hueso.medida, <code>{hueso.id}</code>)}
              {hueso.dibujadas < hueso.total && t.dibujadas(n(hueso.dibujadas), n(hueso.total))}
            </div>
            {cortes && (
              // ⚠️ Lo primero que hay que saber de esta capa, antes que la registración: si
              // no se dice, las franjas parecen un fallo del visor o, peor, anatomía.
              <div className="nota sinver">
                {t.cortesIncompletos(cortes, idioma)}
                {' · '}<span className="prov">{t.apagadoPorCortes}</span>
              </div>
            )}
            <div className="nota">
              {reg.pasos.length === 0
                ? t.enSuSitio
                : <>{t.colocadoCon} {reg.pasos.map((p) => (
                    <span key={p.registro.id}>
                      <code>{p.registro.id}</code>{p.invertido ? t.invertida : ''}{' '}
                      <span className="k">{p.registro.method}</span>
                      {p.registro.rms_error_mm != null
                        && <> · rms {mm(p.registro.rms_error_mm, 2)} mm</>}{' '}
                    </span>
                  ))}
                  {reg.provisional
                    ? <span className="prov">{t.provisional}</span>
                    : reg.sinVerificar
                      ? <span className="sinver">{t.sinVerificar}</span>
                      : <span className="b">{t.verificada}</span>}
                </>}
            </div>
          </li>
        )}
        <li>
          <span className="muestra-capa conducto" aria-hidden="true" />
          <div>
            <b>{t.conductos}</b>
            <div className="nota">{t.conductosNota}</div>
          </div>
        </li>
      </ul>
      {superficie && (caso.raices || hueso) && <p className="nota">{t.siguenGaussianas}.</p>}
      <p className="nota">
        {t.noEsReferencia}{hueso && (apariencia || escaner || superficie) ? t.dosModalidades : ''}.
      </p>
    </aside>
  );
}
