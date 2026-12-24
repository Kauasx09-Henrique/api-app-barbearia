import nodemailer from 'nodemailer';
import { templateRecuperacaoSenha } from './emailTemplates.js';

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT || 587),
  secure: Number(process.env.SMTP_PORT) === 465,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS
  }
});

export async function enviarEmailRecuperacao(destinatario, nome, token) {
  const link = `${process.env.APP_URL}/redefinir-senha?token=${token}`;
  const email = templateRecuperacaoSenha({ nome, link, token });

  await transporter.sendMail({
    from: process.env.SMTP_FROM,
    to: destinatario,
    subject: email.subject,
    html: email.html,
    text: email.text
  });
}