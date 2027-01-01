/**
 * App de demostración: arrastra un `.uos` y se abre.
 *
 * Es el mínimo que demuestra lo que este repositorio existe para demostrar — que un `.uos`
 * se puede abrir **sin saber nada de quién lo escribió**: se lee el manifiesto, se ordenan
 * los assets por prioridad, se carga la escena y se aplica una vista guardada.
 *
 * ⚠️ **React pinta la interfaz; el render es del `Visor`.** Esta componente no sabe nada de
 * three. Pone uno o dos lados (`Lado`), que son quienes crean cada visor y le pasan su visita, y
 * lleva lo que es común a los dos: la pieza elegida, el odontograma y las vistas guardadas.
 *
 * ⚠️ **La disposición es la de un software de clínica.** El lienzo ocupa la pantalla y la
 * información se pide por esquinas: cada modal es un tema, y el que no se ha pedido no está
 * tapando el modelo. Lo que se usa continuamente —vistas generales y odontograma— está
 * puesto, no detrás de un botón.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { Visita } from '../../uos/Manifest';
import { visitasConModelo, visitasDe } from '../../uos/Visitas';
import {
  abreFichero, abreFicheros, acompanante, despues, union, vistaDoblePieza, vistasDobles,
  type Contenido, type VistaDoble,
} from '../Comparacion';
import { Pareja } from '../Pareja';
import { Barra } from './Barra';
import { CabeceraVisita } from './CabeceraVisita';
import { ConLuz, estadoDe, type LuzPedida } from './ConLuz';
import type { Seleccion } from './Ficha';
import { fecha, ProveedorIdioma, SelectorIdioma, useEleccionIdioma, type Idioma } from './idioma';
import { InterruptorTema } from './InterruptorTema';
import { Lado, type Cargado, type IdModal } from './Lado';
import { Modal } from './Modal';
import { Odontograma } from './Odontograma';
import { PanelClinico } from './PanelClinico';
import { PanelContenedor } from './PanelContenedor';
import { PanelFichaCaso } from './PanelFichaCaso';
import { Relacion } from './Relacion';
import { useAltoPublicado } from './useAltoPublicado';
import { useAviso } from './useAviso';
import { useTema } from './useTema';
import { nombreDeVista } from './vistas';

/** Un lado de la pantalla. La clave no cambia mientras dure: con ella dura su visor. */
interface Puesto {
  readonly clave: number;
  readonly contenido: Contenido;
}

const es = {
  ortografica: 'proyección ortográfica',
  perspectiva: 'proyección en perspectiva',
  puntos: 'gaussianas como puntos',
  splats: 'gaussianas como splats',
  tamano: (k: string) => `tamaño de splat ×${k}`,
  deGaussianas: 'esa tecla es de las gaussianas: quita la luz para usarla',
  tituloContenedor: 'Contenedor · assets, registraciones y reparos',
  tituloClinico: (schema: string | null) => schema ? `Clínico · ${schema}` : 'Clínico',
  tituloFicha: 'Ficha del caso',
};

const TEXTOS: Record<Idioma, typeof es> = {
  es,
  en: {
    ortografica: 'orthographic projection',
    perspectiva: 'perspective projection',
    puntos: 'Gaussians as points',
    splats: 'Gaussians as splats',
    tamano: (k) => `splat size ×${k}`,
    deGaussianas: 'that key is for the Gaussians: turn the light off to use it',
    tituloContenedor: 'Container · assets, registrations and issues',
    tituloClinico: (schema) => schema ? `Clinical · ${schema}` : 'Clinical',
    tituloFicha: 'Dental record',
  },
};

export function App() {
  const [puestos, setPuestos] = useState<readonly Puesto[]>(
    [{ clave: 0, contenido: { fase: 'vacio' } }]);
  const [cargados, setCargados] = useState<ReadonlyMap<number, Cargado>>(new Map());
  const [seleccion, setSeleccion] = useState<Seleccion>({ tipo: 'ninguna' });
  const [luz, setLuz] = useState<LuzPedida | null>(null);
  const [modal, setModal] = useState<{ readonly clave: number; readonly id: IdModal } | null>(null);
  const { aviso, avisa } = useAviso();
  const [tema, ponTema] = useTema();
  const [idioma, ponIdioma] = useEleccionIdioma();
  const t = TEXTOS[idioma];
  /** Cada apertura se numera: la respuesta de una apertura vieja no pisa a la nueva. */
  const aperturas = useRef(0);
  const ultimaClave = useRef(0);

  const dos = puestos.length > 1;
  const lados = puestos.map((p) => cargados.get(p.clave) ?? null);
  const listos = lados.filter((l) => l !== null);
  const [a = null, b = null] = lados;
  const estadoLuz = estadoDe(luz, puestos);
  const superficies = estadoLuz.fase === 'puesta' ? estadoLuz.superficies : null;

  /** Una o dos visitas, en lugar de lo que hubiera. */
  const abre = useCallback(async (ficheros: readonly File[]) => {
    const n = ++aperturas.current;
    // Estado del contenedor ANTERIOR fuera. Sin esto, abrir un segundo `.uos` dejaba la
    // ficha de una pieza del primero y el resaltado encendido sobre otra arcada.
    setSeleccion({ tipo: 'ninguna' });
    setModal(null);
    setPuestos(([p]) => [{ clave: p!.clave, contenido: { fase: 'abriendo' } }]);
    const [primero, segundo] = await abreFicheros(ficheros.slice(0, 2));
    if (n !== aperturas.current) return;
    const clave = ++ultimaClave.current;
    setPuestos(([p]) => [{ clave: p!.clave, contenido: primero! },
      ...(segundo ? [{ clave, contenido: segundo }] : [])]);
  }, []);

  /** Pone algo al lado de lo que ya se ve. La visita más antigua va a la izquierda. */
  const poneAlLado = useCallback((contenido: Contenido | Promise<Contenido>) => {
    const n = ++aperturas.current;
    const clave = ++ultimaClave.current;
    setPuestos(([p]) => [p!, { clave, contenido: { fase: 'abriendo' } }]);
    void Promise.resolve(contenido).then((c) => {
      if (n !== aperturas.current) return;
      setPuestos(([p, q]) => {
        if (q?.clave !== clave) return [p!, ...(q ? [q] : [])];
        const nuevo = { clave, contenido: c };
        return despues(p!.contenido, c) ? [nuevo, p!] : [p!, nuevo];
      });
    });
  }, []);

  const alCargar = useCallback((clave: number, c: Cargado | null) => {
    setCargados((m) => {
      const otro = new Map(m);
      if (c) otro.set(clave, c);
      else otro.delete(clave);
      return otro;
    });
  }, []);
  const alAbrirModal = useCallback((clave: number, id: IdModal) => {
    // Volver a pulsar la misma esquina cierra: es el gesto que se espera de una pestaña.
    setModal((m) => (m?.clave === clave && m.id === id ? null : { clave, id }));
  }, []);

  const unidos = useMemo(() => (a && b ? union(a.caso, b.caso) : null), [a, b]);
  const vistas = useMemo((): VistaDoble[] => (a && b ? vistasDobles(a.caso, b.caso, unidos !== null)
    : (a ?? b)?.caso.generales.map((v) => ({ a: v, b: null })) ?? []), [a, b, unidos]);
  const pareja = usePareja(a, b, unidos?.matriz ?? null, vistas[0]);

  function ponVista(v: VistaDoble): void {
    const una = v.a ?? v.b;
    if (pareja) pareja.aplica(v.a?.camera ?? null, v.b?.camera ?? null);
    else if (una) listos[0]?.visor.escena.aplicaVista(una.camera);
  }

  /** Pone o quita la luz en todos los lados a la vez: dos visitas dibujadas distinto parecen un cambio. */
  function pulsaLuz(): void {
    if (estadoLuz.fase !== 'quitada') { setLuz(null); return; }
    const esta: LuzPedida = { de: puestos };
    setLuz(esta);
    // Si entre medias se quitó o cambió lo que hay puesto, la respuesta ya no es de nadie.
    const responde = (r: Partial<LuzPedida>): void => setLuz((l) => (l === esta ? { ...esta, ...r } : l));
    void Promise.all([...cargados].map(async ([clave, { visor }]) => [clave, await visor.luzLista()] as const))
      .then((todas) => responde({ superficies: new Map(todas) }),
        (e: unknown) => responde({ fallo: e instanceof Error ? e.message : String(e) }));
  }

  // Arrastrar un `.uos`, o dos, a cualquier parte de la ventana.
  useEffect(() => {
    const encima = (e: DragEvent): void => e.preventDefault();
    const suelta = (e: DragEvent): void => {
      e.preventDefault();
      const ficheros = [...e.dataTransfer?.files ?? []];
      if (ficheros.length) void abre(ficheros);
    };
    document.addEventListener('dragover', encima);
    document.addEventListener('drop', suelta);
    return () => {
      document.removeEventListener('dragover', encima);
      document.removeEventListener('drop', suelta);
    };
  }, [abre]);

  /*
   * Las teclas del visor de referencia de la biblioteca, cableadas a mano.
   *
   * ⚠️ **La biblioteca las trae y las apaga en modo drop-in**: su manejador las guarda tras
   * `!usingExternalCamera`, y con cámara externa eso es siempre falso. Se replican aquí
   * porque las tres son de inspección, que es lo que hace falta para auditar una
   * segmentación: mirar la misma arcada de otra manera. Con dos visitas valen para las dos.
   */
  useEffect(() => {
    const tecla = (ev: KeyboardEvent): void => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const donde = ev.target as HTMLElement | null;
      if (donde && /^(INPUT|TEXTAREA|SELECT)$/.test(donde.tagName)) return;
      // Escape cierra lo que esté abierto. Es la tecla que cualquiera prueba primero.
      if (ev.code === 'Escape' && modal) { setModal(null); ev.preventDefault(); return; }
      const visores = [...cargados.values()].map((c) => c.visor);
      const [visor] = visores;
      if (!visor) return;
      const escala = (k: number): void => {
        if (superficies) { avisa(t.deGaussianas); return; }
        for (const v of visores) v.apariencia.escala(k);
        avisa(t.tamano(visor.apariencia.escala(0).toFixed(2)));
      };
      switch (ev.code) {
        case 'KeyO': {
          // La proyección va en la cámara, así que la otra visita la sigue sola: ver `Pareja`.
          const { escena } = visor;
          escena.ponOrtografica(!escena.esOrtografica);
          avisa(escena.esOrtografica ? t.ortografica : t.perspectiva);
          break;
        }
        case 'KeyP': {
          if (superficies) { avisa(t.deGaussianas); break; }
          const nube = !visor.apariencia.esNube;
          for (const v of visores) v.apariencia.nube(nube);
          avisa(nube ? t.puntos : t.splats);
          break;
        }
        // `n` NO existe: el supersampling de display se quitó después de medir que para
        // este contenido no aporta nada visible y cuesta 4× de relleno.
        case 'Equal':
        case 'NumpadAdd':
          escala(0.05);
          break;
        case 'Minus':
        case 'NumpadSubtract':
          escala(-0.05);
          break;
        default:
          return;
      }
      ev.preventDefault();
    };
    addEventListener('keydown', tecla);
    return () => removeEventListener('keydown', tecla);
  }, [cargados, modal, avisa, t, superficies]);

  function pulsaPieza(fdi: number): void {
    // Volver a pulsar la misma casilla devuelve la arcada entera.
    if (seleccion.tipo === 'pieza' && seleccion.fdi === fdi) { setSeleccion({ tipo: 'ninguna' }); return; }
    setSeleccion({ tipo: 'pieza', fdi });
    // Y si el emisor guardó una cámara para esa pieza, se aplica: aislarla sin
    // acercarse deja el diente encendido a tres centímetros, que no es verla.
    const suya = a && b ? null : listos[0]?.caso.vistaDePieza.get(fdi);
    const v = a && b ? vistaDoblePieza(a.caso, b.caso, unidos !== null, fdi)
      : suya && { a: suya, b: null };
    if (v) ponVista(v);
  }

  /** Qué visitas se pueden poner en un lado: las de su contenedor, menos la del otro. */
  function cabecera({ clave, contenido }: Puesto) {
    if (contenido.fase !== 'abierto') return null;
    const { uos, visita } = contenido;
    const otro = puestos.find((p) => p.clave !== clave)?.contenido;
    const vecino = otro?.fase === 'abierto' ? otro : null;
    const todas = visitasDe(uos.manifiesto);
    if (!dos && todas.length < 2) return null;
    const pon = (v: Visita): void => setPuestos((ps) => ps.map((p) =>
      (p.clave === clave ? { clave, contenido: { ...contenido, visita: v } } : p)));
    const junto = !dos && visita && acompanante(uos.manifiesto, visita);
    return (
      <CabeceraVisita abierto={contenido} conCaso={vecino !== null && vecino.uos !== uos} alCambiar={pon}
        elegibles={todas.filter((v) => v.id === visita?.id
          || (visitasConModelo(uos.manifiesto).includes(v)
            && !(vecino?.uos === uos && vecino.visita?.id === v.id)))}
        alDoblar={junto ? () => poneAlLado({ ...contenido, visita: junto }) : undefined}
        alQuedarse={dos ? () => setPuestos((ps) => ps.filter((p) => p.clave === clave)) : undefined} />
    );
  }

  const casos = lados.map((l) => l?.caso ?? null);
  /** Con una sola visita a la vista va con las vistas guardadas, y no encima del modelo. */
  const unica = dos ? null : cabecera(puestos[0]!);
  const contenedores = new Set(puestos.flatMap(({ contenido: c }) => (c.fase === 'abierto' ? [c.uos] : [])));
  const [contenedor] = contenedores.size === 1 ? contenedores : [];
  const abierto = modal && cargados.get(modal.clave)?.caso;
  // Una ventana tapa las cabeceras: con dos visitas tiene que decir ella de cuál es lo que enseña.
  const deCual = !dos || !abierto ? '' : [abierto.visita?.date && fecha(idioma, abierto.visita.date),
    !contenedor && abierto.manifiesto.case_id].filter(Boolean).map((x) => ` · ${x}`).join('');
  return (
    <ProveedorIdioma value={idioma}>
      <Barra manifiesto={contenedor?.manifiesto ?? null} alAbrir={(f) => void abre(f)}
        alComparar={!dos && a ? (f) => poneAlLado(abreFichero(f)) : undefined}
        extremo={<>
          <SelectorIdioma idioma={idioma} alCambiar={ponIdioma} />
          <InterruptorTema tema={tema} alCambiar={ponTema} />
        </>} />

      <main id="lados" className={dos ? 'dos' : ''}>
        {(dos || listos.length > 0 || unica) && (
          <Comun>
            <div id="vistas-barra">
              {vistas.map((v) => {
                const una = (v.a ?? v.b)!;
                return <button key={una.id} onClick={() => ponVista(v)}>{nombreDeVista(una, idioma)}</button>;
              })}
            </div>
            <ConLuz casos={casos} estado={estadoLuz} alPulsar={pulsaLuz} />
            {a && b && <Relacion a={a.caso} b={b.caso} union={unidos} conVista={vistas.length > 0} />}
            {unica}
          </Comun>
        )}
        {puestos.map((p) => (
          <Lado key={p.clave} clave={p.clave} contenido={p.contenido} dos={dos} tema={tema}
            seleccion={seleccion} superficie={superficies?.get(p.clave) ?? null}
            alCargar={alCargar} alElegir={setSeleccion} alAbrirModal={alAbrirModal}>
            {dos && cabecera(p)}
          </Lado>
        ))}
      </main>

      {listos.length > 0 && (
        <Odontograma casos={casos} alPulsar={pulsaPieza}
          seleccionada={seleccion.tipo === 'pieza' ? seleccion.fdi : null} />
      )}

      {abierto && modal.id === 'contenedor' && (
        <Modal titulo={t.tituloContenedor + deCual} alCerrar={() => setModal(null)}>
          <PanelContenedor caso={abierto} />
        </Modal>
      )}
      {abierto && modal.id === 'clinico' && (
        <Modal titulo={t.tituloClinico(abierto.clinico?.schema ?? null) + deCual} alCerrar={() => setModal(null)}>
          <PanelClinico clinico={abierto.clinico} inferencias={abierto.inferencias} />
        </Modal>
      )}
      {abierto && modal.id === 'ficha' && abierto.ficha && (
        // Si la ficha es de otra visita, la fecha de ésta en el título sería mentira: lo dice el panel.
        <Modal titulo={t.tituloFicha + (abierto.ficha.visita === abierto.visita?.id ? deCual : '')}
          alCerrar={() => setModal(null)}>
          <PanelFichaCaso ficha={abierto.ficha} manifiesto={abierto.manifiesto}
            visita={abierto.visita?.id ?? null} />
        </Modal>
      )}

      <div id="aviso" className={aviso.visible ? 'visible' : ''}>{aviso.texto}</div>
    </ProveedorIdioma>
  );
}

/** Lo que vale para todo lo que se ve. Publica su alto porque la ficha de la pieza va justo debajo. */
function Comun({ children }: { children: ReactNode }) {
  const raiz = useRef<HTMLDivElement>(null);
  useAltoPublicado(raiz, '--alto-comun');
  return <div className="comun" ref={raiz}>{children}</div>;
}

/**
 * Une las cámaras de los dos lados mientras los dos se vean, y les pone la misma vista de entrada.
 *
 * ⚠️ También iguala cómo se dibujan. El segundo visor nace con el tamaño de splat de fábrica, y si en
 * el primero alguien lo cambió, los mismos dientes se verían más gruesos en una visita que en otra.
 */
function usePareja(
  a: Cargado | null, b: Cargado | null, union: ConstructorParameters<typeof Pareja>[2],
  primera: VistaDoble | undefined,
): Pareja | null {
  const [pareja, setPareja] = useState<Pareja | null>(null);
  useEffect(() => {
    if (!a || !b) return;
    const [x, y] = [a.visor, b.visor];
    y.apariencia.escala(x.apariencia.escala(0) - y.apariencia.escala(0));
    y.apariencia.nube(x.apariencia.esNube);
    if (!union && !primera) { x.encuadra(); y.encuadra(); }
    const p = new Pareja(x.escena, y.escena, union);
    if (primera) p.aplica(primera.a?.camera ?? null, primera.b?.camera ?? null);
    setPareja(p);
    return () => { p.dispose(); setPareja(null); };
  }, [a, b, union, primera]);
  return pareja;
}
