import { Pipe, PipeTransform } from '@angular/core';
import { Rol } from '../enums/enums';

@Pipe({
  name: 'rolPipe'
})
export class RolPipePipe implements PipeTransform {

  transform(rol: Rol): unknown {
    let retorno: string = "";
    switch (rol) {
      case Rol.Duenio:
        retorno = "Dueño";
        break;
      case Rol.Supervisor:
        retorno = "Supervisor";
        break;
      case Rol.Maitre:
        retorno = "Maître";
        break;
      case Rol.Mozo:
        retorno = "Mozo";
        break;
      case Rol.Bartender:
        retorno = "Bartender";
        break;
      case Rol.Cocinero:
        retorno = "Cocinero";
        break;
      case Rol.ClienteRegistrado:
        retorno = "Cliente Registrado";
        break;
      case Rol.ClienteAnonimo:
        retorno = "Cliente Anónimo";
        break;
      case Rol.Delivery:
        retorno = "Repartidor";
        break;
    }
    return retorno;
  }

}
