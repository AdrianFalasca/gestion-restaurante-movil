import { Pipe, PipeTransform } from '@angular/core';

@Pipe({ 
    name: 'fechaAR',
    standalone: true,
})
export class FechaArgentinaPipe implements PipeTransform {
    transform(value: string | Date, formato = 'dd/MM/yyyy HH:mm'): string {
        return new Intl.DateTimeFormat('es-AR', {
            timeZone: 'America/Argentina/Buenos_Aires',
            day: '2-digit', month: '2-digit', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        }).format(new Date(value));
    }
}