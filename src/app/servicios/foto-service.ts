import { Injectable } from '@angular/core';
import { Camera, CameraResultType, CameraSource, Photo } from '@capacitor/camera';

@Injectable({
  providedIn: 'root'
})
export class FotoService {

  constructor() { }

  
  async tomarFoto() {
    let image =  await Camera.getPhoto({
      quality: 60,
      allowEditing: false,
      resultType: CameraResultType.Uri, 
      source: CameraSource.Camera,
    });

    // convierte Photo → File
    return await this.photoToFile(image, `foto_${Date.now()}.jpg`);
  }

  //   async tomarFoto() {
  //   let image =  await Camera.getPhoto({
  //     quality: 60,
  //     allowEditing: false,
  //     resultType: CameraResultType.Uri, 
  //     source: CameraSource.Camera,
  //   });

  //   // convierte Photo → File
  //   return await this.photoToFile(image, `foto_${Date.now()}.jpg`);
  // }

  private async photoToFile(photo: Photo, fileName: string): Promise<File> {
    const response = await fetch(photo.webPath!);
    const blob = await response.blob();

    // Crea un objeto Image
  const img = await createImageBitmap(blob);

  // Crea un canvas temporal
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;

  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);

  // Exporta a WebP con menor calidad
  const webpBlob = await new Promise<Blob>((resolve) =>
    canvas.toBlob(
      (blob) => resolve(blob!),
      'image/webp',
      0.6 // calidad: 0 a 1
    )
  );

    return new File([webpBlob], fileName.replace(/\.jpg$/, '.webp'), { type: 'image/webp' });
  }

  //   private async photoToFile(photo: Photo, fileName: string): Promise<File> {
  //   const response = await fetch(photo.webPath!);
  //   const blob = await response.blob();
  //   return new File([blob], fileName, { type: blob.type || 'image/jpeg' });
  // }
}
