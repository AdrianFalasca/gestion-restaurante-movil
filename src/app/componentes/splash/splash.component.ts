import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';
import { Howl } from 'howler';

@Component({
  selector: 'app-splash',
  standalone: true,
  templateUrl: './splash.component.html',
  styleUrls: ['./splash.component.scss'],
  imports: [IonContent],
})
export class SplashComponent implements OnInit {
  constructor(private router: Router) {}

  ngOnInit() {
    setTimeout(() => {
      this.playStartSound();
    }, 2000); //2000

    setTimeout(() => {
      this.router.navigateByUrl('/home', { replaceUrl: true });
    }, 5000); //5000
  }

  private playStartSound() {
    const sound = new Howl({
      src: ['assets/sounds/saosa-entrada.mp3'],
      volume: 1.0,
    });
    sound.play();
  }
}
