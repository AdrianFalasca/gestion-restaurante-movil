
import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { IonicModule } from "@ionic/angular";

/**
 * Componente Saosa Card
 * 
 * Tarjeta reutilizable con fondo negro transparente
 * 
 * acepta titulo, subtitulo, contenido, imagen y un boton
 * 
 * emite onButtonClick (void) cuando se hace click en boton, 
 */
@Component({
  selector: 'app-saosa-card',
  templateUrl: './saosa-card.component.html',
  styleUrls: ['./saosa-card.component.scss'],
  imports: [IonicModule, CommonModule]
})
export class SaosaCardComponent{
  /**Titulo principal */
  @Input() title: string = '';

  /** Subtitulo */
  @Input() subtitle: string = '';

  /** Texto principal de la  tarjeta*/
  @Input() content: string = '';

  /** URL imagen de la aprte superior, 
   * por defecto es el logo de saosa "assets/imgs/logo_transparente.png"
   * si no queres imagen img="" */
  @Input() img: string = 'assets/imgs/logo_transparente.png';

  /** Texto del botón, si se pasa se renderiza un botón */
  @Input() buttonText: string = '';
  
  /** Evento emitido cuando se hace clic en el botón */
  @Output() buttonClick = new EventEmitter<void>();

  /**
   * Método que emite el evento cuando se hace clic en el botón.
   */
  onButtonClick() {
    this.buttonClick.emit();
  }

}
