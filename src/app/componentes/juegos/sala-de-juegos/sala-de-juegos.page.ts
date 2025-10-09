import { Component } from '@angular/core';
import { IonContent, IonButton, IonCard, IonCardHeader, IonCardTitle, IonCardContent } from '@ionic/angular/standalone';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { NavbarComponent } from 'src/app/comp-reutilizables/navbar/navbar.component';


@Component({
  selector: 'app-sala-de-juegos',
  standalone: true,
  templateUrl: './sala-de-juegos.page.html',
  styleUrls: ['./sala-de-juegos.page.scss'],
  imports: [
    IonContent, IonButton, IonCard, IonCardHeader, IonCardTitle, IonCardContent,
    CommonModule, RouterModule,
    NavbarComponent
]
})
export class SalaDeJuegosPage {
  juegos = [
    { nombre: 'Tateti', ruta: '/juegos/tateti', icono: '❌⭕', descuento: '10%' },
    { nombre: 'Ahorcado', ruta: '/juegos/ahorcado', icono: '🪢', descuento: '15%' },
    { nombre: 'Mayor - Menor', ruta: '/juegos/mayor-menor', icono: '🎮', descuento: '20%' }
  ];
}
