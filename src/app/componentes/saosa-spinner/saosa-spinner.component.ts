import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

type Backdrop = 'dark' | 'light' | 'none';

@Component({
  selector: 'saosa-spinner',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './saosa-spinner.component.html',
  styleUrls: ['./saosa-spinner.component.scss'],
})
export class SaosaSpinnerComponent {
  /** Mostrar/ocultar overlay */
  @Input({ required: true }) show!: boolean;

  /** Texto opcional debajo del logo */
  @Input() text: string | null = null;

  /** Tamaño del logo en px (ancho/alto) */
  @Input() size = 120;

  /** Fondo del overlay: 'dark' | 'light' | 'none' */
  @Input() backdrop: Backdrop = 'dark';

  /** Velocidad de giro en segundos (más grande = más lento) */
  @Input() speedSec = 4;

  /** Path del logo */
  @Input() logoSrc = 'assets/imgs/logo_transparente.png';

  // Accesibilidad
  get ariaBusy() {
    return this.show ? 'true' : 'false';
  }
}
