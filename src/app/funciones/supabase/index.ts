// import { serve } from "https://deno.land/std/http/server.ts";
// import nodemailer from "nodemailer";

// serve(async (req) => {
//   const { to, subject, body } = await req.json();

//   const transporter = nodemailer.createTransport({
//     host: "smtp.gmail.com",
//     port: 587,
//     secure: false,
//     auth: {
//       user: "tucuenta@gmail.com",
//       pass: DENO.env.get("GMAIL_APP_PASSWORD")
//     }
//   });

//   await transporter.sendMail({
//     from: '"Mi App" <tucuenta@gmail.com>',
//     to,
//     subject,
//     html: body
//   });

//   return new Response("ok");
// });
