/**
 * Un lado de la pantalla: UNA visita, con su lienzo, sus capas y su ficha.
 *
 * ⚠️ **Cada lado tiene su `Visor`** —su contexto WebGL y sus workers— y lo suelta al desmontarse. Con
 * una visita hay un lado y con dos hay dos: nunca un lienzo con las dos visitas dentro. Lo que es
 * común —el odontograma, las vistas, la pieza elegida— lo lleva `App`.
 */

import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';

import { abreCaso, type Caso } from '../Caso';
import type { Contenido } from '../Comparacion';
import type { InfoSuperficie } from '../Superficie';
import { VisorLiberado, type Visor } from '../Visor';
import { Ficha, type Seleccion } from './Ficha';
import { useIdioma, type Idioma } from './idioma';
import { PanelCortes } from './PanelCortes';
import { EsquinaFicha } from './PanelFichaCaso';
import { Portada } from './Portada';
import { Procedencia } from './Procedencia';
import type { Tema } from './useTema';
import { useVisor } from './useVisor';

/** Un lado que ya se ve. */
export interface Cargado {
  readonly visor: Visor;
  readonly caso: Caso;
}

export type IdModal = 'contenedor' | 'clinico' | 'ficha';

const es = {
  queSeVe: 'Qué se ve',
  contenedor: 'Contenedor',
  fuera: (n: number) => ` · ${n} fuera`,
  clinico: 'Clínico',
  piezas: (n: number) => `${n} piezas`,
  revision: (n: number) => ` · ${n} revisión`,
};

const TEXTOS: Record<Idioma, typeof es> = {
  es,
  en: {
    queSeVe: 'What you see',
    contenedor: 'Container',
    fuera: (n) => ` · ${n} external`,
    clinico: 'Clinical',
    piezas: (n) => `${n} ${n === 1 ? 'tooth' : 'teeth'}`,
    revision: (n) => ` · ${n} for review`,
  },
};

interface Props {
  readonly clave: number;
  readonly contenido: Contenido;
  /** Hay otra visita al lado. */
  readonly dos: boolean;
  readonly tema: Tema;
  readonly seleccion: Seleccion;
  /** La superficie del escaneo si se ve con luz. `null`: se ven las gaussianas. */
  readonly superficie: InfoSuperficie | null;
  /** Lo que se ve en este lado, o `null` mientras no se vea nada. */
  readonly alCargar: (clave: number, c: Cargado | null) => void;
  readonly alElegir: (s: Seleccion) => void;
  readonly alAbrirModal: (clave: number, id: IdModal) => void;
  /** La visita que es y qué se puede hacer con ella. Lo sabe `App`, que conoce el otro lado. */
  readonly children: ReactNode;
}

export function Lado({
  clave, contenido, dos, tema, seleccion, superficie, alCargar, alElegir, alAbrirModal, children,
}: Props) {
  const t = TEXTOS[useIdioma()];
  const montaje = useRef<HTMLDivElement>(null);
  const visor = useVisor(montaje);
  const [caso, setCaso] = useState<Caso | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const [huesoVisible, setHuesoVisible] = useState(false);
  /*
   * ⚠️ **La numeración FDI NO se puede apagar.** Era una casilla en «Qué se ve», y quitarla
   * sólo servía para perder la selección y el odontograma: es el índice con el que se lee
   * un caso dental. Que es Capa 3 —un modelo, no una medida— se sigue diciendo en el panel,
   * en la ficha y en Contenedor → Inferencia.
   */
  /** La encía sale oculta: la separa la numeración, y el panel lo dice. */
  const [enciaVisible, setEnciaVisible] = useState(false);
  const [raicesVisibles, setRaicesVisibles] = useState(true);
  /** Con dos visitas el panel no cabe siempre puesto: se pide. */
  const [conProcedencia, setConProcedencia] = useState(false);
  const fdi = seleccion.tipo === 'pieza' ? seleccion.fdi : null;

  // Cambiar de fichero o de visita vuelve a pasar por aquí, con el mismo visor.
  useEffect(() => {
    if (!visor) return;
    setCaso(null);
    setFallo(null);
    if (contenido.fase !== 'abierto') { void visor.vacia(); return; }
    let vigente = true;
    abreCaso(contenido, visor).then((c) => {
      if (!vigente) return;
      // Lo que el `Visor` encendió al cargar (ver `InfoHueso.encendidaDeSalida`). El estado
      // de React parte de ahí para no contradecir al lienzo.
      setHuesoVisible(c.hueso?.encendidaDeSalida ?? false);
      setEnciaVisible(false);
      setRaicesVisibles(c.raices !== null);
      setCaso(c);
      alCargar(clave, { visor, caso: c });
    }, (e: unknown) => {
      if (!vigente || e instanceof VisorLiberado) return;
      // Se enseña el mensaje entero: los del loader dicen QUÉ regla del spec no se cumple,
      // que es lo único útil cuando el contenedor lo escribió otro.
      setFallo(e instanceof Error ? e.message : String(e));
    });
    return () => { vigente = false; alCargar(clave, null); };
  }, [visor, contenido, clave, alCargar]);

  // El fondo 3D sigue al tema. También al montar: un visor nuevo arranca con el de ahora.
  useEffect(() => { visor?.ponTema(tema); }, [visor, tema]);

  // ⚠️ Ocultar la encía USA la numeración: el código 0 es la encía.
  useEffect(() => {
    if (caso?.encia) visor?.enciendeEncia(enciaVisible);
  }, [visor, caso, enciaVisible]);

  // Enciende la pieza y apaga el resto. Sin ninguna, vuelven todas.
  useEffect(() => { if (caso) visor?.resalta(fdi); }, [visor, caso, fdi]);

  const conLuz = superficie !== null;
  useEffect(() => { if (caso) visor?.ponLuz(conLuz); }, [visor, caso, conLuz]);

  /**
   * Picking semántico (§11.3) sobre las gaussianas, contra `region_id`. Va en el envoltorio
   * del lienzo y no en el lienzo: el lienzo lo crea el `Visor` y cambia con cada montaje.
   *
   * ⚠️ Arrastrar para girar el modelo también acaba en un `click`, y elegía la pieza que hubiera
   * debajo al soltar. Sólo cuenta si el puntero casi no se ha movido.
   */
  const bajo = useRef({ x: 0, y: 0 });
  function alClicar({ clientX: x, clientY: y }: MouseEvent): void {
    if (!visor || !caso?.hayEtiquetas) return;
    if (Math.hypot(x - bajo.current.x, y - bajo.current.y) > 4) return;
    const pulsada = visor.piezaEn(x, y);
    alElegir(pulsada === null ? { tipo: 'fallo', lado: clave } : { tipo: 'pieza', fdi: pulsada });
  }

  const centroDe = useCallback((n: number) => visor?.centroDe(n) ?? null, [visor]);

  const fuera = caso?.uos.porPrioridad.filter((a) => a.external).length ?? 0;
  const revisiones = caso?.clinico?.review.reasons.length ?? 0;
  // También sin informe transcrito, si un modelo propuso medidas: no caben en la ficha de ninguna
  // pieza y sin esta esquina no se verían.
  const hayClinico = caso !== null && (caso.clinico !== null || caso.inferencias.some((i) => i.medidas.length > 0));
  return (
    <section className="columna">
      <div className="montaje" ref={montaje} onClick={alClicar}
        onPointerDown={(e) => { bajo.current = { x: e.clientX, y: e.clientY }; }} />
      <header className="cabecera">
        {children}
        {caso && (
          <nav>
            {dos && <button className="dock" aria-expanded={conProcedencia}
              onClick={() => setConProcedencia((si) => !si)}>{t.queSeVe}</button>}
            <button className={`dock ar${caso.reparos.some((r) => r.grave) ? ' aviso-grave' : ''}`}
              onClick={() => alAbrirModal(clave, 'contenedor')}>
              {t.contenedor} <span className="cuenta">{caso.uos.porPrioridad.length}{fuera > 0 && t.fuera(fuera)}</span>
            </button>
            {hayClinico && (
              <button className="dock ar2" onClick={() => alAbrirModal(clave, 'clinico')}>
                {t.clinico} <span className="cuenta">{t.piezas(caso.clinico?.teeth.length ?? 0)}
                  {revisiones > 0 && t.revision(revisiones)}</span>
              </button>
            )}
            {caso.ficha && <EsquinaFicha ficha={caso.ficha} manifiesto={caso.manifiesto}
              visita={caso.visita?.id ?? null} puesto={hayClinico ? 'ar3' : 'ar2'}
              alPulsar={() => alAbrirModal(clave, 'ficha')} />}
          </nav>
        )}
      </header>
      {caso && (!dos || conProcedencia) && (
        <Procedencia caso={caso} superficie={superficie} huesoVisible={huesoVisible} alCambiarHueso={(si) => {
          visor?.enciendeHueso(si);
          setHuesoVisible(si);
        }} enciaVisible={enciaVisible} alCambiarEncia={setEnciaVisible}
        raicesVisibles={raicesVisibles} alCambiarRaices={(si) => {
          visor?.enciendeRaices(si);
          setRaicesVisibles(si);
        }} />
      )}
      {caso && (
        <div className="de-la-pieza">
          {/* Un clic en el vacío se dice en el lado donde fue. */}
          <Ficha caso={caso} alCerrar={() => alElegir({ tipo: 'ninguna' })}
            seleccion={seleccion.tipo === 'fallo' && seleccion.lado !== clave ? { tipo: 'ninguna' } : seleccion} />
          {!dos && <PanelCortes caso={caso} fdi={fdi} centroDe={centroDe} />}
        </div>
      )}
      {!caso && <Portada estado={fallo !== null ? { fase: 'error', mensaje: fallo }
        : contenido.fase === 'abierto' ? { fase: 'abriendo' } : contenido} />}
    </section>
  );
}
