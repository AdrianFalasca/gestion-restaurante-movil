import { Injectable } from '@angular/core';
import { Camera, CameraResultType, CameraSource, Photo } from '@capacitor/camera';

@Injectable({
  providedIn: 'root'
})
export class FotoService {

  constructor() { }

  
  async tomarFoto() {
    let image =  await Camera.getPhoto({
      quality: 90,
      allowEditing: false,
      resultType: CameraResultType.Uri, 
      source: CameraSource.Camera,
    });

    // convierte Photo → File
    return await this.photoToFile(image, `foto_${Date.now()}.jpg`);
  }

  private async photoToFile(photo: Photo, fileName: string): Promise<File> {
    const response = await fetch(photo.webPath!);
    const blob = await response.blob();
    return new File([blob], fileName, { type: blob.type || 'image/jpeg' });
  }
}
