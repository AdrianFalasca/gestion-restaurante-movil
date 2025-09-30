import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonContent, IonButton } from '@ionic/angular/standalone';
import { NavbarComponent } from "src/app/comp-reutilizables/navbar/navbar.component";
import { AuthService } from 'src/app/servicios/auth-service';
import { ProductoService } from 'src/app/servicios/producto-service';
import { Producto } from 'src/app/interfaces/interfaces';

@Component({
  selector: 'app-recepcion-pedidos',
  templateUrl: './recepcion-pedidos.page.html',
  styleUrls: ['./recepcion-pedidos.page.scss'],
  standalone: true,
  imports: [IonContent, CommonModule, FormsModule, NavbarComponent, IonButton]
})
export class RecepcionPedidosPage implements OnInit {
  auth = inject(AuthService);
  productoService = inject(ProductoService);

  listaProductos: Producto[] = [];

  constructor() { }

  ngOnInit() {
  }

  async traerProductos(){
    const pruductos = await this.productoService.listarTodosConFotos();
    console.log("pruductos ", pruductos);
    return pruductos;
  }
}
