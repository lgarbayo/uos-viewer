/** Estado inicial, apertura en curso y errores. Desaparece en cuanto hay un contenedor. */

import { useIdioma, type Idioma } from './idioma';

type Estado = { readonly fase: 'vacio' | 'abriendo' }
  | { readonly fase: 'error'; readonly mensaje: string };

const es = {
  // Sin el nombre del fichero: el de un caso de verdad puede llevar el del paciente.
  abriendo: 'Abriendo el contenedor…',
  titular: <>Arrastra un <b>.uos</b> aquí</>,
  descripcion: 'Visor de referencia del formato. Abre el contenedor sin saber nada de quién lo '
    + 'escribió: lee el manifiesto, ordena los assets y aplica una vista guardada. Con dos a la '
    + 'vez, los enseña lado a lado.',
  nota: 'Nada sale de tu navegador: el contenedor se lee en local, por rangos, sin subirlo a '
    + 'ningún sitio.',
};

const TEXTOS: Record<Idioma, typeof es> = {
  es,
  en: {
    abriendo: 'Opening the container…',
    titular: <>Drop a <b>.uos</b> here</>,
    descripcion: 'Reference viewer for the format. It opens the container knowing nothing about '
      + 'who wrote it: it reads the manifest, sorts the assets and applies a saved view. With two '
      + 'at once, it shows them side by side.',
    nota: 'Nothing leaves your browser: the container is read locally, by byte ranges, without '
      + 'uploading it anywhere.',
  },
};

export function Portada({ estado }: { estado: Estado }) {
  const idioma = useIdioma();
  const t = TEXTOS[idioma];
  if (estado.fase === 'abriendo') return <div className="portada"><p>{t.abriendo}</p></div>;
  if (estado.fase === 'error') {
    // El mensaje lo escribe el lector o el visor, en español: se marca como tal.
    return <div className="portada"><p className="error" lang="es">{estado.mensaje}</p></div>;
  }
  return (
    <div className="portada">
      <div className="marca">Unified Oral Scene</div>
      <p className="titular">{t.titular}</p>
      <p>{t.descripcion}</p>
      <p className="nota">{t.nota}</p>
    </div>
  );
}
