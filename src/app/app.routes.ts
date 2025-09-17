import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./componentes/splash/splash.component').then(m => m.SplashComponent),  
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
  },

{
  path: 'platos/alta',
  loadComponent: () =>
    import('./componentes/platos/alta-plato/alta-plato.page').then(m => m.AltaPlatoPage),
 // canActivate: [() => import('./guards/cocinero.guard').then(m => m.cocineroGuard)]
},

{
  path: 'bebidas/alta',
  loadComponent: () =>
    import('./componentes/bebidas/alta-bebidas/alta-bebida.page').then(m => m.AltaBebidaPage),
}

];
