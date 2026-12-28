/**
 * Imágenes SINTÉTICAS comprimidas en JPEG sin pérdida por otro programa: `cjpeg -lossless`, de
 * libjpeg-turbo 3.2.0. Un codificador escrito aquí se equivocaría igual que el decodificador.
 */

import { Buffer } from 'node:buffer';

const deBase64 = (s: string): Uint8Array => new Uint8Array(Buffer.from(s, 'base64'));

/** Un corte de la arcada sintética, a 2 mm por píxel y en `z = 4` (`-lossless 1`). */
export const CORTE_JPEG = deBase64(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/wwALEAApAC4BAREA/8QAFwABAQEBAAAAAAAAAAAAAAAAAAwKEP/aAAgBAQAB'
  + 'AADgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC4Qh71whD3gAAAAAC4QwLt9DAu30Q94AAAAA'
  + 'CooAS64AAAAAFwgwLt9DAu30Ie8AAAAAKig30Q94uEMC5LrgAAAAFwhgXb6Ie8FwhgXb6Ie8AAAACoob6MC8uuAq'
  + 'KN9GBdLrgAAABcIYFzfRD3gLhDAub6Ie8AAAAVFAl1wBUUCXXAAAALhAwL76Ie8AXCGBffQQ94AAACooN9EPeAC4'
  + 'QwLkuuAAABcIYFxLrgAqKBvoh7wAAAXCDAu30Q94ALhDAu30Ie8AAALhDAuS64AAqKDfRD3gAACooG+iHvAAXCGB'
  + 'cS64AAAuEMC5LrgACooN9EPeAAAVFDfQQ94AAuEDAul1wAALhDAuN9EPeAALhDAuN9EPeAAC4QwLjfRD3gAC4QwL'
  + 'jfRD3gAAuEMC4l1wAAVFA30Q94AALhBgXb6Ie8AAFwhgXb6EPeAAFwhgXN9EPeAAAuEMC5voh7wABUUBLrgAAKig'
  + 'JdcAAuEMC4S64AACooDfRD3gAFRQN9EPeAAAuEMC4l1wAAXCCHvAAAFwgh7wAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
  + 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB//2Q==');

/** Lo que valen los píxeles de `VARIANTES`, que miden 16 × 12. */
export const valorDePrueba = (x: number, y: number): number =>
  (x * x * 37 + y * 911 + ((x * y) % 7) * 5000) & 0xfffc;

export const VARIANTES: readonly (readonly [string, Uint8Array])[] = [
  ['el predictor 1, el de los CBCT de verdad', deBase64(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/wwALEAAMABABAREA/8QAHgAAAwEBAAIDAQAAAAAAAAAADQ4PCgkGBwgLDBD/'
    + '2gAIAQEAAQAA/vJPeHy46CdTOzHeDRZp01gbCNqm5zfR9hhuMJ2BP0KIhSIKbBUchlmVsCwAWRC0oW2C5RDrMveb'
    + 'kGc0Z4BnyI+ttC40VEgN2k8aYRp0JCvtTI1VkiP2tA3IPV49hEyl3ucmZW+GEzv3zEfQyaT77QTUzfjSa479kbkK'
    + 'ciIuvTthGa6e2I3+jo9QTEfbqHAkN9RdEkDSU+pKG4yw6CytrNXYqhaP1qDWtOx6C2zrdXZLRcP1yPXNOy7m5C6q'
    + 'gznGl417G4Y4PHK93XB3WPNx7+Py/wAAn+BfvLBuQ8k94fLjoJ1M7Md4NFmnTWBsI2qbnN9H2GG5AnWE/gogFIwp'
    + 'qFSCGV5W0K/hZILSBbcLkkOty9xuMZzhnfGfMj6u0MDRSSA7aThpiGnMkLG1MDVYSI7a0Tcg9Xj2ETKXe5yZlb4Y'
    + 'TO/fMR9DJpPvtBNTN+NJrjv2RuQpyIi69O2EZrp7Yjf6Oj1BMR9uocCQ31F0SQNJT6kof//Z')],
  ['el predictor 7', deBase64(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/wwALEAAMABABAREA/8QAHgABAAMAAwADAQAAAAAAAAAADgoNDwkLDAYHCBD/'
    + '2gAIAQEABwAA/vkn3h+uOQTlM5mOeCRZJ0lgTCJqk5yfR2GE4y1ZL9IUmzMaehGjdgghtmJAoKjRoRPgbR/QSP27'
    + 'VOQvyRSIMvbNCmTZ7FgjwoCpUIM/zNSmbl7VglzoSqcgo6mWpmgHo1MH1bYcN06nuZ62ag+j1AjZtx45VqvCcgyr'
    + 'sz39GgA9jrSkbg6VrZ2WacOjwgiz1tWOQtM3tLScY8dOfwPG60VG1+lQ68xeuUwQRF62ZHF2mS/AXvnqchoxp68S'
    + '1qjZzSj9eF9Hjo517MS2sDhzTEvgC+n30g6nIB0EiVmxOk/a7l6M+VwIRSRacF6X/r+np0Z3glHnIWrFfpik0Zjz'
    + '0G0bwED9szIE5UcNCB8FaP5CSO3aJxl+UKQxl9ZoSycPYqEeVATKhRn8ZqWzbvauEuNCXTkFHQy1M0AdGpg+nbDh'
    + 'ulU9zPUzUH0emEbNuOHKtV3TkGVdme/o0AHsdaUjcHStbOyzTh0eEEWetqxyFpm9paf/2Q==')],
  ['el predictor 6 y un reinicio cada cinco filas', deBase64(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/wwALEAAMABABAREA/8QAHgAAAwADAQADAQAAAAAAAAAADQ4PCQoMCwYHCBD/'
    + '3QAEAFD/2gAIAQEABgAA/vkn3h+uMgmUzMxng2LNnTbA3CN1Tec36PQw3jCqkfEGjacph8YqMQI5iVTD4s0ajlPP'
    + 'i5RiZHKyqlvIFUw+LNGpKeXn/wDOV1xBVSPiDRtSnf8AAFzidccVTN5AqoHxSQD92+JnT5yOuMKqB8UkA/dviZ0+'
    + 'cjrjCqhvIFVCLLdtNJTxwC7nrX1xhVQiy3bTSU8cAu5619cYVUP/0Ijj2HQWVtZq7FULR+tQa1p2PQW2dbq7JaLh'
    + '+uR65p2Xc3kCqYfFmjUlPLz/APnK64gqpHxBo2pTv+ALnE644qmbyEMl1q3CPY4/8APOR1xkMl1q3CPY4/8AADzk'
    + 'dcZDJfeQKqB8UaNhynHxgoxIjl5VQPijRsOU4+MFGJEcvKqG8YVUj4g0bUp3/AFzidccVTD4s0akp5ef/wA5XXEF'
    + 'VL//0ZHJvV49hEyl3ucmZW+GEzv3zEfQyaT77QTUzfjSa479kbyBVQiy3bTSU8cAu5619cYVUIst200lPHALuetf'
    + 'XGFVD//Z')],
  ['una transformada de punto', deBase64(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/wwALEAAMABABAREA/8QAHgAAAwEBAAIDAQAAAAAAAAAACwwNCAcEBQYJCg7/'
    + '2gAIAQEAAQAC/n//AMn3ny7oPU+zd40Xp3WGwtq7n319hm4ydhP0oiUiKbFR4ZYVsLAFkS0pbYuVDrC9+5Gc1ngZ'
    + '8o+s0LtFUgNaT2mFp0kK7Uy1VyI9rQ3I9XvYUyle55mU+GTO98xfQ5pO+0TUx+NmuL9luSnIoutO2Rmqe2jfo6NQ'
    + 'TR9qhwkN1F1JASU6kpuOw6LKyzVYqlo9agWtLHotsrdVktXD1yNc0su+5LqqM5GljXhuA4Mcrd1x3Q80e+Py/AJ+'
    + 'Be8sbk8n3ny7oPU+zd40Xp3WGwtq7n319hm5CdZP4ogUjKalSIZWVtK/lki0hbcuTDrS9242c5nfZ84+q0MNFMgO'
    + 'aTmmJpzkLDUw1WSI5rR3I9XvYUyle55mU+GTO98xfQ5pO+0TUx+NmuL9luSnIoutO2Rmqe2jfo6NQTR9qhwkN1F1'
    + 'JASU6kp//9k=')],
];
