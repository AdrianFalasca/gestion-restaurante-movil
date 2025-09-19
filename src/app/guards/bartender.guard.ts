import { inject } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';
import { AuthService } from '../servicios/auth-service';
import { Rol } from '../enums/enums';

export const bartenderCanMatch: CanMatchFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const user = auth.usuarioActual; // ya lo manejás en AuthService


  if (user?.rol === Rol.Cocinero) return true;
  
    // Redirigí a home/login si no es cocinero
    router.navigateByUrl('/home');
    return false;
  };
