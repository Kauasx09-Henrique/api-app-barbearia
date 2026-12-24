import dotenv from 'dotenv';
import nodemailer from 'nodemailer';
import { pool } from './src/config/database.js';

dotenv.config();

const emailDestino = (process.argv[2] || process.env.SMTP_USER || '').trim().toLowerCase();
const baseUrl = `http://localhost:${process.env.PORT || 3000}`;

async function testarSmtpERecuperacao() {
  const variaveis = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'];
  const faltando = variaveis.filter((chave) => !process.env[chave]);

  if (faltando.length > 0) {
    console.error('Variáveis ausentes no .env:', faltando.join(', '));
    process.exit(1);
  }

  if (!emailDestino) {
    console.error('Informe um e-mail de destino: node test-smtp.js seu_email@gmail.com');
    process.exit(1);
  }

  console.log('1. Testando conexão e autenticação SMTP...');
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });

  try {
    await transporter.verify();
    console.log('[OK] Conexão SMTP autenticada com sucesso.');
  } catch (err) {
    console.error('[FALHOU] Erro na conexão SMTP:', err.message);
    await pool.end();
    process.exit(1);
  }

  console.log(`2. Verificando se ${emailDestino} existe e está ativo no banco...`);
  let usuarioId = null;

  try {
    const { rows } = await pool.query(
      `SELECT id, nome, ativo FROM usuarios WHERE email = $1`,
      [emailDestino]
    );

    if (rows.length === 0) {
      console.error('[FALHOU] Este e-mail não está cadastrado na tabela usuarios. Cadastre primeiro ou informe um e-mail existente.');
      await pool.end();
      process.exit(1);
    }

    if (!rows[0].ativo) {
      console.error('[FALHOU] O usuário existe, mas está inativo no banco.');
      await pool.end();
      process.exit(1);
    }

    usuarioId = rows[0].id;
    console.log(`[OK] Usuário encontrado: ${rows[0].nome} (${usuarioId})`);
  } catch (err) {
    console.error('[FALHOU] Erro ao consultar o PostgreSQL:', err.message);
    await pool.end();
    process.exit(1);
  }

  console.log(`3. Chamando POST ${baseUrl}/api/auth/esqueci-senha...`);
  try {
    const response = await fetch(`${baseUrl}/api/auth/esqueci-senha`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailDestino })
    });

    const data = await response.json().catch(() => ({}));
    console.log(`Status HTTP: ${response.status}`);
    console.log('Resposta da API:', data);

    if (!response.ok) {
      console.error('[FALHOU] A rota retornou erro.');
      await pool.end();
      process.exit(1);
    }
  } catch (err) {
    console.error('[FALHOU] Não foi possível conectar à API. Confirme se "npm run dev" está rodando:', err.message);
    await pool.end();
    process.exit(1);
  }

  console.log('4. Confirmando geração do token em tokens_recuperacao_senha...');
  try {
    const { rows } = await pool.query(
      `SELECT id, expira_em, usado, criado_em
       FROM tokens_recuperacao_senha
       WHERE usuario_id = $1 AND usado = FALSE AND expira_em > NOW()
       ORDER BY criado_em DESC
       LIMIT 1`,
      [usuarioId]
    );

    if (rows.length === 0) {
      console.error('[FALHOU] Nenhum token ativo foi encontrado no banco.');
      await pool.end();
      process.exit(1);
    }

    console.log('[OK] Token salvo no banco com sucesso:', rows[0]);
    console.log(`\nVerifique a caixa de entrada (e o spam) de ${emailDestino}.`);
  } catch (err) {
    console.error('[FALHOU] Erro ao validar token no banco:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

testarSmtpERecuperacao();