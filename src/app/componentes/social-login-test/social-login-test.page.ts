import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonContent, IonHeader, IonTitle, IonToolbar, IonRow, IonCol, IonLabel, IonTextarea, IonButton } from '@ionic/angular/standalone';
// import { SocialLoginService } from 'src/app/servicios/social-login-service';
import { AuthService } from 'src/app/servicios/auth-service';
import { SocialLoginService } from 'src/app/servicios/social-login-service';

@Component({
  selector: 'app-social-login-test',
  templateUrl: './social-login-test.page.html',
  styleUrls: ['./social-login-test.page.scss'],
  standalone: true,
  imports: [IonButton, IonTextarea, IonLabel, IonRow, IonContent, IonHeader, IonTitle, IonToolbar, CommonModule, FormsModule, IonCol]
})
export class SocialLoginTestPage{
  socialLoginService = inject(SocialLoginService);
  authService = inject(AuthService);



  constructor() { }

  ngOnInit() {
  }

  // Login component
  async handleGoogleLogin() {
    try {
      const user = await this.authService.signInWithGoogle();
      console.log('Signed in with Google:', user);
    } catch (error) {
      console.error('Login failed:', error);
    }
  }

  async handleLogout() {
    try {
      await this.authService.SocialSignOut();
      console.log('Signed out successfully');
    } catch (error) {
      console.error('Logout failed:', error);
    }
  }

  toString(obj: object){
    return JSON.stringify(obj);
  }

}
