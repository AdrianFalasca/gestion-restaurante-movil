import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../servicios/auth-service';
import { Rol } from '../enums/enums';

export const bartenderGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const user = auth.usuarioActual; 


  if (user?.rol === Rol.Bartender) return true;
  
    return false;
  };
