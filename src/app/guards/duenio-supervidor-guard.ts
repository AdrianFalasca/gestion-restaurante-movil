import { CanActivateFn } from '@angular/router';
import { AuthService } from '../servicios/auth-service';
import { inject } from '@angular/core';
import { Rol } from '../enums/enums';

export const duenioSupervidorGuard: CanActivateFn = (route, state) => {
  const us = inject(AuthService);

  if (us.usuarioActual && us.usuarioActual.rol === Rol.Duenio || us.usuarioActual && us.usuarioActual.rol === Rol.Supervisor) {
    console.log("es dueño o supervisor, ok");
    return true;
  }
  console.log("no es dueño o supervisor!");
  return false;
};
