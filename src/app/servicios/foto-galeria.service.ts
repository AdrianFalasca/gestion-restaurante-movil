import { Injectable } from '@angular/core';
import { Camera, CameraResultType, CameraSource, Photo } from '@capacitor/camera';
import { Filesystem } from '@capacitor/filesystem';
import { Capacitor } from '@capacitor/core';

@Injectable({ providedIn: 'root' })
export class FotoGaleriaService {
  constructor() {}

  // Toma imagen desde la galería
  async tomarDeGaleria(): Promise<File> {
    const shot = await Camera.getPhoto({
      quality: 50,
      allowEditing: false,
      resultType: CameraResultType.Uri,   // devuelve webPath en web; path en nativo
      source: CameraSource.Photos,
    });
    return this.photoToFileRobusto(shot, `foto_${Date.now()}.jpg`);
  }

  // Convierte Photo → File (webPath / dataUrl / path nativo)
  private async photoToFileRobusto(photo: Photo, fileName: string): Promise<File> {
    const mime = `image/${photo.format || 'jpeg'}`;

    // 1) webPath (web y a veces nativo)
    if (photo.webPath) {
      const res = await fetch(photo.webPath);
      const blob = await res.blob();
      return new File([blob], fileName, { type: blob.type || mime });
    }

    // 2) dataUrl (si alguna vez cambiás a resultType: DataUrl)
    if (photo.dataUrl) {
      const res = await fetch(photo.dataUrl);
      const blob = await res.blob();
      return new File([blob], fileName, { type: mime });
    }

    // 3) path nativo (Android/iOS)
    if (photo.path && Capacitor.isNativePlatform()) {
      // En nativo, leer el archivo y obtener base64 como string
      const read = await Filesystem.readFile({
        path: photo.path,      // 👈 acá estaba el bug: antes usabas "ruta"
        // en nativo NO hace falta Directory si pasás un path absoluto (file://)
        // encoding en 'base64' para garantizar string (no Blob)
        
      });

      const blob = this.toBlob(read.data, mime); // normaliza string|Blob → Blob
      return new File([blob], fileName, { type: mime });
    }

    throw new Error('No se pudo obtener la imagen desde la galería');
  }

  /**
   * Normaliza string(base64) | Blob → Blob
   * Evita TS2345 cuando Filesystem.readFile tipa data como union.
   */
  private toBlob(data: string | Blob, mime = 'application/octet-stream'): Blob {
    if (typeof data !== 'string') return data;
    const byteChars = atob(data);
    const byteNums = new Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) byteNums[i] = byteChars.charCodeAt(i);
    return new Blob([new Uint8Array(byteNums)], { type: mime });
  }
}
