import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonContent, IonList, IonItem, IonLabel, IonAvatar, IonButton } from '@ionic/angular/standalone';
import { UsuarioService } from 'src/app/servicios/usuario-service';
import { Usuario } from 'src/app/interfaces/interfaces';
import { NavbarComponent } from '../navbar/navbar.component';

@Component({
  selector: 'app-aprobacion-clientes',
  templateUrl: './aprobacion-clientes.page.html',
  styleUrls: ['./aprobacion-clientes.page.scss'],
  standalone: true,
  imports: [IonLabel, IonItem, IonContent, CommonModule, FormsModule, IonList, IonAvatar, NavbarComponent, IonButton]
})
export class AprobacionClientesPage implements OnInit {
  us = inject(UsuarioService);
  clientes: Usuario[] = [];
  fotoDefault = "assets/imgs/userAnon.png";

  constructor() { }

  ngOnInit() {
    this.traerClientesNoAprobados();
  }

  verDetalle(cliente: any) {
    console.log('Cliente seleccionado:', cliente);
  }

  traerClientesNoAprobados() {
    this.us.traerClienteEstadoAprobacion(false).then(({ data, error }) => {
      if (data?.length! > 0) {
        this.clientes = data as Usuario[];
        console.log(data);
        console.log("clientes: ",this.clientes);
      }
    });
  }

}




