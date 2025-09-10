import { Component, OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonHeader, IonToolbar, IonTitle, IonContent, IonButton } from '@ionic/angular/standalone';

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  standalone: true,
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, IonButton, RouterLink],
})
export class HomePage implements OnInit {
  constructor(private router: Router) {}

  ngOnInit() {
    // setTimeout(() => {
    //   this.router.navigateByUrl('/login', { replaceUrl: true });
    // }, 3000);
  }
}
