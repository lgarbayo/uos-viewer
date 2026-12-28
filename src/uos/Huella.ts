/** La huella SHA-256 de unos bytes, en hexadecimal: como la escribe el manifiesto. */
export async function sha256Hex(b: Uint8Array): Promise<string> {
  // ⚠️ El navegador sólo calcula huellas en https o en localhost. Sin ellas no se puede comprobar
  // nada, y hay que decirlo así: el error de fábrica es «undefined no tiene digest».
  if (!globalThis.crypto?.subtle) {
    throw new Error('este navegador sólo calcula huellas SHA-256 en https o en localhost');
  }
  const digest = await crypto.subtle.digest('SHA-256', b as BufferSource);
  return Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, '0')).join('');
}
