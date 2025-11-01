import { serve } from "https://deno.land/std@0.201.0/http/server.ts";
import nodemailer from "npm:nodemailer";

// 🔹 Configuración CORS
const corsHeaders = {
  "Access-Control-Allow-Origin": "*", // podés reemplazar * por "http://localhost:8100" y tu dominio real si querés más seguridad
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req) => {
  // 🔸 1) Responder al preflight OPTIONS (CORS)
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders, status: 200 });
  }

  try {
    const { to, subject, text, attachmentUrl } = await req.json();

    if (!to || !subject || !text) {
      return new Response(
        JSON.stringify({ error: "Faltan parámetros obligatorios (to, subject, text)" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 🔸 2) Configurar transporte SMTP (Gmail)
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: Deno.env.get("GMAIL_USER"), // ejemplo: saosaapp@gmail.com
        pass: Deno.env.get("GMAIL_PASS"), // App Password generado desde la cuenta
      },
    });

    // 🔸 3) Preparar el correo
    const mailOptions: any = {
      from: Deno.env.get("GMAIL_USER"),
      to,
      subject,
      html: text, // se permite HTML
    };

    // 🔸 4) Adjuntar archivo si viene URL
    if (attachmentUrl) {
      mailOptions.attachments = [
        {
          filename: "factura.pdf",
          path: attachmentUrl, // URL pública del PDF
        },
      ];
    }

    // 🔸 5) Enviar
    await transporter.sendMail(mailOptions);

    return new Response(
      JSON.stringify({
        message: attachmentUrl
          ? "Email enviado con adjunto"
          : "Email enviado sin adjunto",
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (err: any) {
    console.error("Error enviando mail:", err);
    return new Response(
      JSON.stringify({ error: err.message ?? "Error interno del servidor" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
