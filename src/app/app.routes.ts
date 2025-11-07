import { Routes } from '@angular/router';
import { duenioSupervidorGuard } from './guards/duenio-supervidor-guard';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      // import('./componentes/home/home.page').then(m => m.HomePage),      //PARA MOSTRAR SPLASH COMENTAR ESTO
      import('./componentes/splash/splash.component').then(m => m.SplashComponent),  // Y DESCOMENTAR ESTO...
    pathMatch: 'full',
  },
  {
    path: 'home',
    loadComponent: () =>
      import('./componentes/home/home.page').then(m => m.HomePage),
  },
  {
    path: 'login',
    loadComponent: () =>
      import('./componentes/login/login.page').then(m => m.LoginPage),
  },
  {
    path: 'registro',
    loadComponent: () =>
      import('./componentes/registro/registro.page').then(m => m.RegistroPage),

    // canActivate: [duenioSupervidorGuard]
  },
  {
    path: 'encuestas',
    loadComponent: () => import('./componentes/encuestas/encuestas.page').then(m => m.EncuestasPage)
    //falta Guard
  },

  {
    path: 'platos/alta',
    loadComponent: () =>
      import('./componentes/platos/alta-plato/alta-plato.page').then(m => m.AltaPlatoPage),
    //falta Guard
  },
  {
    path: 'bebidas/alta',
    loadComponent: () =>
      import('./componentes/bebidas/alta-bebidas/alta-bebida.page').then(m => m.AltaBebidaPage),
  },
  {
    path: 'mesas',
    loadComponent: () => import('./componentes/mesas/mesas.page').then(m => m.MesasPage)
  },
  {
    path: 'aprobacion-clientes',
    loadComponent: () => import('./componentes/aprobacion-clientes/aprobacion-clientes.page').then(m => m.AprobacionClientesPage)
  },
  {
    path: 'test',
    loadComponent: () => import('./componentes/test/test.component').then(m => m.TestComponent)
  },
  {
    path: 'encuesta-cliente',
    loadComponent: () => import('./componentes/encuesta-cliente/encuesta-cliente.page').then(m => m.EncuestaClientePage)
  },
  {
    path: 'asignar-mesas',
    loadComponent: () => import('./componentes/asignar-mesas/asignar-mesas.page').then(m => m.AsignarMesasPage)
  },
  {
    path: 'maitre/asignar',
    loadComponent: () => import('./componentes/asignar-mesas/asignar-mesas.page').then(m => m.AsignarMesasPage),
  },
  {
    path: 'juegos/ahorcado',
    loadComponent: () => import('./componentes/juegos/ahorcado/ahorcado.page').then(m => m.AhorcadoPage)
  },
  {
    path: 'juegos/tateti',
    loadComponent: () => import('./componentes/juegos/tateti/tateti.page').then(m => m.TatetiPage)
  },
  {
    path: 'juegos/mayor-menor',
    loadComponent: () => import('./componentes/juegos/mayor-menor/mayor-menor.page').then(m => m.MayorMenorPage)
  },
  {
    path: 'mesa/:numero',
    loadComponent: () => import('./componentes/mesa-cliente/mesa-cliente.page').then(m => m.MesaClientePage)
  },
  {
    path: 'chat/mesa/:numero',
    loadComponent: () => import('./componentes/chat-mesa/chat-mesa.page').then(m => m.ChatMesaPage)
  },
  {
    path: 'consultas', 
    loadComponent: () => import('./componentes/chat-salas/chat-salas.page').then(m => m.ChatSalasPage)
  },
  {
    path: 'juegos/sala-de-juegos',
    loadComponent: () => import('./componentes/juegos/sala-de-juegos/sala-de-juegos.page').then(m => m.SalaDeJuegosPage)
  },
  {
    path: 'pedidos',
    loadComponent: () => import('./componentes/pedidos/pedidos.page').then(m => m.PedidosPage)
  },
  {
    path: 'recepcion-pedidos',
    loadComponent: () => import('./componentes/recepcion-pedidos/recepcion-pedidos.page').then(m => m.RecepcionPedidosPage)
  },
  { path: 'cuenta',
     loadComponent: () => import('src/app/componentes/cuenta/cuenta.component').then(m => m.CuentaComponent) }
  ,
  {
    path: 'mi-mesa', 
    loadComponent: () => import('src/app/componentes/mi-mesa/mi-mesa.page').then(m => m.MiMesaPage)
  },
  {
    path: 'mesas-cargadas',
    loadComponent: () => import('./componentes/mesas-cargadas/mesas-cargadas.page').then( m => m.MesasCargadasPage)
  },


  {
  path: 'reservas',
  loadComponent: () => import('./componentes/reservas-cliente/reservas-cliente.page').then(m => m.ReservasClientePage)
},
{
  path: 'reservas-admin',
  loadComponent: () => import('./componentes/reservas-admin/reservas-admin.page').then(m => m.ReservasAdminPage)
},

  {
    path: 'delivery',
    loadComponent: () => import('./componentes/delivery-cliente/delivery-cliente.page').then( m => m.DeliveryClientePage)
  },
  {
    path: 'social-login-test',
    loadComponent: () => import('./componentes/social-login-test/social-login-test.page').then( m => m.SocialLoginTestPage)
  },
  {
    path: 'sensores-movimiento',
    loadComponent: () => import('./componentes/sensores-movimiento/sensores-movimiento.page').then( m => m.SensoresMovimientoPage)
  },
  {
    path: 'direccion-test',
    loadComponent: () => import('./componentes/direccion-test/direccion-test.page').then( m => m.DireccionTestPage)
  },
  {
    path: 'mapa-elegir',
    loadComponent: () => import('./componentes/mapa-elegir/mapa-elegir.page').then( m => m.MapaElegirPage)
  },
  {
    path: 'chat-delivery',
    loadComponent: () =>
      import('./componentes/chat-delivery/chat-delivery.page')
        .then(m => m.ChatDeliveryPage)
  },
  {
    path: 'chat-delivery/:pedidoId',
    loadComponent: () =>
      import('./componentes/chat-delivery/chat-delivery.page')
        .then(m => m.ChatDeliveryPage)
  },
  {
  path: 'cuenta-delivery',
  loadComponent: () => import('./componentes/cuenta-delivery/cuenta-delivery.component')
    .then(m => m.CuentaDeliveryComponent)
}
];
