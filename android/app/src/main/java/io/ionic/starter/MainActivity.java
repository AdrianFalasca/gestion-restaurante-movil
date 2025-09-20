package io.ionic.starter;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.os.Build;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);

    // Crear el canal solo si es Android 8 (API 26) o superior
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      NotificationChannel channel = new NotificationChannel(
          "saosa_default_channel",                // 👈 ID debe coincidir con el manifest
          "SaosaApp Notificaciones",              // Nombre que aparece en ajustes
          NotificationManager.IMPORTANCE_DEFAULT  // Nivel de importancia
      );
      channel.setDescription("Canal por defecto para notificaciones de SaosaApp");

      NotificationManager manager = getSystemService(NotificationManager.class);
      if (manager != null) {
        manager.createNotificationChannel(channel);
      }
    }
  }
}
