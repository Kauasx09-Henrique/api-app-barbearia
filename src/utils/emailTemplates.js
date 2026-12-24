function escaparHtml(texto) {
  return String(texto || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function layoutBaseEmail({ preheader, conteudoHtml }) {
  const anoAtual = new Date().getFullYear();

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="dark" />
  <meta name="supported-color-schemes" content="dark" />
  <title>Sales Barbearia</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,500;0,600;1,500&display=swap');
  </style>
</head>
<body style="margin:0;padding:0;background-color:#080808;font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#ffffff;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
    ${escaparHtml(preheader)}
  </div>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#080808;padding:40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:540px;background-color:#111111;border:1px solid #242424;border-radius:20px;overflow:hidden;">
          <tr>
            <td style="padding:28px 32px 22px 32px;border-bottom:1px solid #1f1f1f;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="left" valign="middle">
                    <span style="font-family:'Playfair Display',Georgia,'Times New Roman',serif;font-style:italic;font-size:22px;font-weight:500;color:#ffffff;letter-spacing:-0.2px;">Sales</span>
                    <span style="font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:9px;font-weight:600;letter-spacing:2.4px;color:#8a8a8a;text-transform:uppercase;padding-left:6px;">BARBEARIA</span>
                  </td>
                  <td align="right" valign="middle">
                    <span style="font-size:10px;font-weight:500;letter-spacing:1.8px;color:#666666;text-transform:uppercase;">
                      SEGURANÇA
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:36px 32px 32px 32px;">
              ${conteudoHtml}
            </td>
          </tr>

          <tr>
            <td style="padding:22px 32px;background-color:#0c0c0c;border-top:1px solid #1f1f1f;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="center">
                    <p style="margin:0 0 6px 0;font-size:11px;letter-spacing:1.6px;text-transform:uppercase;color:#71717a;">
                      Sales Barbearia &middot; Seu corte, seu horário.
                    </p>
                    <p style="margin:0;font-size:12px;color:#52525b;line-height:1.5;">
                      &copy; ${anoAtual} Sales Barbearia. E-mail automático, não responda.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function templateRecuperacaoSenha({ nome, link, token }) {
  const nomeSeguro = escaparHtml(nome);
  const linkSeguro = escaparHtml(link);
  const tokenSeguro = escaparHtml(token);

  const conteudoHtml = `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 24px 0;">
      <tr>
        <td align="center">
          <div style="width:56px;height:56px;line-height:56px;border-radius:999px;background-color:#ffffff;color:#0a0a0a;text-align:center;font-size:22px;font-weight:700;">
            &#9993;
          </div>
        </td>
      </tr>
    </table>

    <h1 style="margin:0 0 12px 0;text-align:center;font-family:'Playfair Display',Georgia,'Times New Roman',serif;font-size:28px;font-weight:500;line-height:1.2;color:#ffffff;letter-spacing:-0.3px;">
      Redefina sua senha.
    </h1>

    <p style="margin:0 0 28px 0;text-align:center;font-size:14px;line-height:1.65;color:#9e9e9e;">
      Olá, <strong style="color:#ffffff;font-weight:600;">${nomeSeguro}</strong>. Recebemos um pedido para criar uma nova senha na sua conta da Sales Barbearia.
    </p>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 28px 0;">
      <tr>
        <td align="center">
          <a href="${linkSeguro}" target="_blank" style="display:inline-block;background-color:#ffffff;color:#0a0a0a;text-decoration:none;font-size:14px;font-weight:600;padding:15px 38px;border-radius:999px;letter-spacing:0.2px;">
            Criar nova senha
          </a>
        </td>
      </tr>
    </table>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#161616;border:1px solid #262626;border-radius:14px;margin:0 0 24px 0;">
      <tr>
        <td style="padding:18px 20px;border-bottom:1px solid #242424;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
            <tr>
              <td align="left" style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#71717a;">
                Validade do acesso
              </td>
              <td align="right" style="font-size:13px;font-weight:600;color:#ffffff;">
                15 minutos &middot; uso único
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 20px;">
          <p style="margin:0 0 8px 0;font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#71717a;">
            Código manual (se precisar colar no app)
          </p>
          <p style="margin:0;font-family:'Courier New',Courier,monospace;font-size:12px;line-height:1.6;color:#e5e5e5;word-break:break-all;background-color:#0c0c0c;border:1px solid #222222;border-radius:8px;padding:10px 12px;">
            ${tokenSeguro}
          </p>
        </td>
      </tr>
    </table>

    <p style="margin:0 0 8px 0;font-size:12px;line-height:1.6;color:#71717a;">
      Se o botão não funcionar, copie e cole este link no navegador:
    </p>
    <p style="margin:0 0 24px 0;font-size:12px;line-height:1.5;color:#a1a1aa;word-break:break-all;">
      ${linkSeguro}
    </p>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-top:1px solid #222222;">
      <tr>
        <td style="padding-top:18px;">
          <p style="margin:0;font-size:12px;line-height:1.6;color:#71717a;text-align:center;">
            Não solicitou essa alteração? Ignore este e-mail com segurança — sua senha permanece a mesma.
          </p>
        </td>
      </tr>
    </table>
  `;

  return {
    subject: 'Sales Barbearia — Redefina sua senha',
    html: layoutBaseEmail({
      preheader: 'Use este link em até 15 minutos para criar uma nova senha na Sales Barbearia.',
      conteudoHtml
    }),
    text: [
      `Olá, ${nome}.`,
      '',
      'Recebemos um pedido para criar uma nova senha na sua conta da Sales Barbearia.',
      `Acesse o link abaixo (validade de 15 minutos, uso único): ${link}`,
      '',
      `Código manual: ${token}`,
      '',
      'Se você não solicitou essa alteração, ignore este e-mail.'
    ].join('\n')
  };
}