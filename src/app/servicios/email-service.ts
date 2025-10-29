import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { HttpHeaders } from '@angular/common/http';
import { environment } from 'src/environments/environment';


@Injectable({
  providedIn: 'root'
})
export class EmailService {
  private apiUrl = environment.sendMail_url_edge_function;
  // private token = environment.supabaseSecretRoleKey;
  token = environment.supabaseKey;
  constructor(private http: HttpClient) { }


  enviarEmail(to: string, subject: string, text: string) {
    const headers = new HttpHeaders({
      'Authorization': `Bearer ${this.token}`,
      'Content-Type': 'application/json'
    });

    return this.http.post(this.apiUrl, { to, subject, text }, { headers });
  }

  enviarEmailConAdjunto(to: string, subject: string, text: string, attachmentUrl: string) {
    const headers = new HttpHeaders({
      'Authorization': `Bearer ${this.token}`,
      'Content-Type': 'application/json'
    });

    const body = { to, subject, text, attachmentUrl };

    return this.http.post(
      environment.sendMailWithAttachment_url, // 👈 usamos la del environment
      body,
      { headers }
    );
  }



}

