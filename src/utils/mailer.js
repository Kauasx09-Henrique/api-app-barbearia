import nodemailer from 'nodemailer';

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

  await transporter.sendMail({
    from: process.env.SMTP_FROM,
    to: destinatario,
    subject: 'Sales Barbearia - Recuperação de Senha',
    html: `
      <h2>Olá, ${nome}</h2>
      <p>Recebemos uma solicitação para redefinir sua senha.</p>
      <p>Use o link abaixo em até 15 minutos:</p>
      <p><a href="${link}">${link}</a></p>
      <p>Token manual: <strong>${token}</strong></p>
      <p>Se você não solicitou esta alteração, ignore este e-mail.</p>
    `
  });
}