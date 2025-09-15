import { Injectable } from '@angular/core';
import { BarcodeScanner, BarcodeFormat } from '@capacitor-mlkit/barcode-scanning';
import { DniData, parsearDniDesdePDF417 } from '../utilidades/dni-parser';

@Injectable({ providedIn: 'root' })
export class DniScannerService {
  
   //Escanea el PDF417 del DNI y devuelve DniData parseado.
   
  async escanearDni(): Promise<DniData | null> {
    const support = await BarcodeScanner.isSupported();
    if (!support.supported) throw new Error('El escáner no es soportado en este dispositivo.');

    // Android: instala módulo ML Kit si hace falta
    try {
      const m = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
      if (!m.available) await BarcodeScanner.installGoogleBarcodeScannerModule();
    } catch { }

    const perm = await BarcodeScanner.requestPermissions();
    if (perm.camera !== 'granted') throw new Error('Permiso de cámara denegado.');

    
    const { barcodes } = await BarcodeScanner.scan({
      formats: [BarcodeFormat.Pdf417],
    });

    const raw = barcodes?.[0]?.rawValue?.trim() || '';
    if (!raw) return null;
    return parsearDniDesdePDF417(raw);
  }
}
