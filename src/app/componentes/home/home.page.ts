import { Component, inject, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent} from '@ionic/angular/standalone';
import { AuthService } from 'src/app/servicios/auth-service';
import { NavbarComponent } from "../navbar/navbar.component";

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  standalone: true,
  imports: [IonContent],
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, IonButton, RouterLink, NavbarComponent],
})
export class HomePage implements OnInit {
  auth = inject(AuthService);
  constructor(private router: Router) {}

  ngOnInit() {
    // setTimeout(() => {
    //   this.router.navigateByUrl('/login', { replaceUrl: true });
    // }, 3000);
  }
}
