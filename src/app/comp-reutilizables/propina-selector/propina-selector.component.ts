import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonItem, IonLabel, IonButton } from '@ionic/angular/standalone';
import { QrScannerService } from 'src/app/servicios/qr-scanner.service';

@Component({
  selector: 'app-propina-selector',
  standalone: true,
  imports: [CommonModule, IonItem, IonLabel, IonButton],
  template: `
    <ion-item class="total-item">
      <ion-label>Propina</ion-label>

      <div slot="end" class="total-monto">
        <div class="pill-group">
          <button type="button"
                  class="pill"
                  [class.active]="pct()===v"
                  *ngFor="let v of presets"
                  (click)="setPct(v)">
            {{ v }}%
          </button>

          <ion-button class="qr-inline" fill="solid" (click)="escanearQR()">QR</ion-button>
        </div>

        <span [class.text-muted]="pct()===0">
          <strong>{{ pct()>0 ? ('+'+pct()+'%') : 'No aplica' }}</strong>
        </span>
      </div>
    </ion-item>
  `,
  styles: [`
    :host { display:block }
    .total-monto { display:inline-flex; align-items:center; gap:10px; }
    .pill-group { display:inline-flex; gap:6px; align-items:center; }
    .pill {
      height:28px; padding:0 10px; border-radius:999px;
      background: rgba(255,255,255,.08); color:#f5f5f5; font-weight:700;
      border:1px solid rgba(255,255,255,.12);
    }
    .pill.active { background:#F48C2A; color:#0f0f0f; border-color:#F48C2A; }
    .text-muted { color: var(--ion-color-medium); }
    ion-button.qr-inline {
      --padding-start:12px; --padding-end:12px; --border-radius:10px; height:28px;
      --background:#F48C2A; color:#0f0f0f !important;
    }
  `]
})
export class PropinaSelectorComponent {
  @Input() base = 0;                         // base de cálculo (ej: totalConDescuento)
  @Input() set initialPct(p: number | null) { this.pct.set(Math.max(0, Number(p ?? 0))); }
  @Output() propinaChange = new EventEmitter<{ monto: number; pct: number }>();

  presets = [0, 5, 10, 15, 20];
  pct = signal(0);

  constructor(private qr: QrScannerService) {}

  private calcularMonto(base: number, pct: number) {
    return Math.round((Math.max(0, base)*Math.max(0, pct)/100)*100)/100;
  }
  setPct(v: number) {
    this.pct.set(v);
    this.propinaChange.emit({ monto: this.calcularMonto(this.base, v), pct: v });
  }

  private parseTipPercentFromQRStrict(raw: string): number | null {
    if (!raw) return null;
    try {
      const obj = JSON.parse(raw);
      if (obj && Object.prototype.hasOwnProperty.call(obj, 'tip')) {
        const p = Number((obj as { tip: number|string }).tip);
        return this.presets.includes(p) ? p : null;
      }
    } catch {}
    return null;
  }

  async escanearQR() {
    const raw = await this.qr.leerTextoQR().catch(() => null);
    const p = this.parseTipPercentFromQRStrict(String(raw ?? ''));
    if (p === null) return; // si se quiere, después se emite evento para toast
    this.setPct(p);
  }
}
