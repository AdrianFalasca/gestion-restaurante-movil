import { serve } from "https://deno.land/std@0.201.0/http/server.ts";
import nodemailer from "npm:nodemailer";

serve(async (req) => {
  try {
    const { to, subject, text } = await req.json();

    // Configuración del SMTP de Gmail
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: Deno.env.get("GMAIL_USER"),   // saosaapp@gmail.com
        pass: Deno.env.get("GMAIL_PASS"),   // App Password
      },
    });

    await transporter.sendMail({
      from: Deno.env.get("GMAIL_USER"),
      to,
      subject,
      text,
    });

    return new Response(JSON.stringify({ message: "Email enviado" }), { status: 200 });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
});