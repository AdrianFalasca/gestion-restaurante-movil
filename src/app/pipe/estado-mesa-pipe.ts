import { Pipe, PipeTransform } from '@angular/core';
import { Rol } from '../enums/enums';
import { EstadoMesa } from '../servicios/mesas-service';

@Pipe({
  name: 'estadoMesaPipe'
})
export class EstadoMesaPipe implements PipeTransform {

  transform(estado: EstadoMesa): unknown {
    let retorno: string = "";
    switch (estado) {
      case "disponible":
        retorno = "Disponible";
        break;
      case "fuera_servicio":
        retorno = "Fuera de Servicio";
        break;
      case "ocupada":
        retorno = "Ocupada";
        break;
      case "reservada":
        retorno = "Reservada";
        break;
      default:
        retorno = "Estado Desconocido";
    }
    return retorno;
  }

}
