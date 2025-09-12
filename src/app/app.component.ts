import { Component, inject } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular/standalone';
import { NavbarComponent } from './componentes/navbar/navbar.component';
import { Router, NavigationEnd, ActivatedRoute } from '@angular/router';
import { filter } from 'rxjs/operators';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  imports: [IonApp, IonRouterOutlet, NavbarComponent],
  standalone: true
})
export class AppComponent {
  mostrarNavbar = true;
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  constructor() {
    // estado inicial
    this.mostrarNavbar = !this.leerHideNavbarActual();

    this.router.events
      .pipe(filter(e => e instanceof NavigationEnd))
      .subscribe(() => {
        this.mostrarNavbar = !this.leerHideNavbarActual();
      });
  }

  private leerHideNavbarActual(): boolean {
    let r = this.route.firstChild;
    while (r?.firstChild) r = r.firstChild;
    return r?.snapshot.data?.['hideNavbar'] === true;
  }
}
