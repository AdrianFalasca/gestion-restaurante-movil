import { Injectable } from '@angular/core';
import { BarcodeScanner, BarcodeFormat } from '@capacitor-mlkit/barcode-scanning';

@Injectable({ providedIn: 'root' })
export class QrScannerService {
  async leerTextoQR(): Promise<string | null> {
    const support = await BarcodeScanner.isSupported();
    if (!support.supported) throw new Error('Escáner no soportado');

    // (opcional) instalar modulo ML Kit si falta
    try {
      const m = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
      if (!m.available) await BarcodeScanner.installGoogleBarcodeScannerModule();
    } catch {}

    const perm = await BarcodeScanner.requestPermissions();
    if (perm.camera !== 'granted') throw new Error('Permiso de cámara denegado');

    const { barcodes } = await BarcodeScanner.scan({ formats: [BarcodeFormat.QrCode] });
    return barcodes?.[0]?.rawValue?.trim() || null;
  }
}
