import { Component, Input, OnInit } from '@angular/core';

/**
 * El hero es el logo con el titulo de la pagina
 * 
 * tiete titulo, subtitulo e imagen
 * 
 * La imagen por defecto es el logo de saosa
 */
@Component({
  selector: 'app-saosa-hero',
  templateUrl: './saosa-hero.component.html',
  styleUrls: ['./saosa-hero.component.scss'],
})
export class SaosaHeroComponent  implements OnInit {

  /** Titulo principal */
  @Input() title: string = '';

  /**Subtitulo */
  @Input() subtitle: string = '';
  
  /** Por defecto es 'assets/imgs/logo_transparente.png'
   * si queres sacar la imagen o cambiarla img="" o img="TU-URL"
   */
  @Input() img: string = 'assets/imgs/logo_transparente.png';

  constructor() { }

  ngOnInit() {}

}
