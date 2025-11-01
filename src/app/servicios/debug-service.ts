import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase-service';

@Injectable({
  providedIn: 'root'
})
export class DebugService {
   db = inject(SupabaseService)

  async subirDebug(debugData: any) {
    return await this.db.supabase.from("debug").insert([{ mensaje: debugData }]);
  }
}
