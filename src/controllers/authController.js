import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { pool } from '../config/database.js';
import { enviarEmailRecuperacao } from '../utils/mailer.js';
import { registrarFalhaLogin, limparTentativasLogin } from '../middlewares/loginThrottle.js';

const SALT_ROUNDS = 12;

function gerarJwt(usuario) {
  return jwt.sign(
    {
      perfil: usuario.perfil,
      email: usuario.email
    },
    process.env.JWT_SECRET,
    {
      subject: usuario.id,
      expiresIn: process.env.JWT_EXPIRES_IN || '8h'
    }
  );
}

export async function registrar(req, res) {
  const { nome, email, senha, telefone } = req.body;

  if (!nome || !email || !senha || senha.length < 6) {
    return res.status(400).json({ erro: 'Informe nome, e-mail e senha com no mínimo 6 caracteres.' });
  }

  try {
    const emailNormalizado = email.trim().toLowerCase();
    const perfilRes = await pool.query(`SELECT id, nome FROM perfis WHERE nome = 'CLIENTE'`);

    if (perfilRes.rows.length === 0) {
      return res.status(500).json({ erro: 'Perfil CLIENTE não encontrado no banco.' });
    }

    const senhaHash = await bcrypt.hash(senha, SALT_ROUNDS);

    const { rows } = await pool.query(
      `INSERT INTO usuarios (perfil_id, nome, email, senha_hash, telefone)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, perfil_id, nome, email, telefone, ativo, criado_em`,
      [perfilRes.rows[0].id, nome.trim(), emailNormalizado, senhaHash, telefone || null]
    );

    const usuario = { ...rows[0], perfil: perfilRes.rows[0].nome };
    const token = gerarJwt(usuario);

    return res.status(201).json({ usuario, token });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ erro: 'E-mail já cadastrado.' });
    }
    return res.status(500).json({ erro: 'Erro ao cadastrar usuário.' });
  }
}

export async function login(req, res) {
  const { email, senha } = req.body;

  if (!email || !senha) {
    return res.status(400).json({ erro: 'E-mail e senha são obrigatórios.' });
  }

  try {
    const emailNormalizado = email.trim().toLowerCase();

    const { rows } = await pool.query(
      `SELECT u.id, u.perfil_id, p.nome AS perfil, u.nome, u.email, u.senha_hash, u.telefone, u.ativo
       FROM usuarios u
       INNER JOIN perfis p ON p.id = u.perfil_id
       WHERE u.email = $1`,
      [emailNormalizado]
    );

    const usuario = rows[0];
    const senhaValida = usuario ? await bcrypt.compare(senha, usuario.senha_hash) : false;

    if (!usuario || !senhaValida) {
      const statusFalha = registrarFalhaLogin(req.loginChave);

      if (statusFalha.bloqueado) {
        return res.status(429).json({
          erro: 'Limite de 3 tentativas excedido. Aguarde 5 minutos para tentar novamente.',
          segundos_restantes: statusFalha.segundosRestantes
        });
      }

      return res.status(401).json({
        erro: 'Credenciais inválidas.',
        tentativas_restantes: statusFalha.tentativasRestantes
      });
    }

    if (!usuario.ativo) {
      return res.status(403).json({ erro: 'Conta desativada. Contate o administrador.' });
    }

    limparTentativasLogin(req.loginChave);

    const token = gerarJwt(usuario);
    const { senha_hash, ...dadosUsuario } = usuario;

    return res.json({ usuario: dadosUsuario, token });
  } catch {
    return res.status(500).json({ erro: 'Erro ao autenticar usuário.' });
  }
}

export async function me(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT u.id, u.nome, u.email, u.telefone, u.ativo, u.criado_em, p.nome AS perfil
       FROM usuarios u
       INNER JOIN perfis p ON p.id = u.perfil_id
       WHERE u.id = $1`,
      [req.usuario.id]
    );
    return res.json(rows[0]);
  } catch {
    return res.status(500).json({ erro: 'Erro ao carregar perfil.' });
  }
}

export async function esqueciSenha(req, res) {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ erro: 'Informe o e-mail.' });
  }

  try {
    const emailNormalizado = email.trim().toLowerCase();
    const { rows } = await pool.query(
      `SELECT id, nome, email, ativo FROM usuarios WHERE email = $1`,
      [emailNormalizado]
    );

    if (rows.length > 0 && rows[0].ativo) {
      const tokenPuro = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(tokenPuro).digest('hex');
      const expiraEm = new Date(Date.now() + 15 * 60 * 1000);

      await pool.query(
        `UPDATE tokens_recuperacao_senha SET usado = TRUE WHERE usuario_id = $1 AND usado = FALSE`,
        [rows[0].id]
      );

      await pool.query(
        `INSERT INTO tokens_recuperacao_senha (usuario_id, token_hash, expira_em)
         VALUES ($1, $2, $3)`,
        [rows[0].id, tokenHash, expiraEm]
      );

      await enviarEmailRecuperacao(rows[0].email, rows[0].nome, tokenPuro);
    }

    return res.json({
      mensagem: 'Se o e-mail estiver cadastrado, as instruções de recuperação foram enviadas.'
    });
  } catch {
    return res.status(500).json({ erro: 'Erro ao processar recuperação de senha.' });
  }
}

export async function redefinirSenha(req, res) {
  const { token, nova_senha } = req.body;

  if (!token || !nova_senha || nova_senha.length < 6) {
    return res.status(400).json({ erro: 'Informe token válido e nova senha com no mínimo 6 caracteres.' });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const { rows } = await client.query(
      `SELECT id, usuario_id
       FROM tokens_recuperacao_senha
       WHERE token_hash = $1 AND usado = FALSE AND expira_em > NOW()
       FOR UPDATE`,
      [tokenHash]
    );

    if (rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ erro: 'Token inválido ou expirado.' });
    }

    const senhaHash = await bcrypt.hash(nova_senha, SALT_ROUNDS);

    await client.query(
      `UPDATE usuarios SET senha_hash = $1 WHERE id = $2`,
      [senhaHash, rows[0].usuario_id]
    );

    await client.query(
      `UPDATE tokens_recuperacao_senha SET usado = TRUE WHERE id = $1`,
      [rows[0].id]
    );

    await client.query('COMMIT');
    return res.json({ mensagem: 'Senha redefinida com sucesso.' });
  } catch {
    await client.query('ROLLBACK');
    return res.status(500).json({ erro: 'Erro ao redefinir senha.' });
  } finally {
    client.release();
  }
}

export async function alterarSenha(req, res) {
  const { senha_atual, nova_senha } = req.body;

  if (!senha_atual || !nova_senha || nova_senha.length < 6) {
    return res.status(400).json({ erro: 'Informe a senha atual e uma nova senha com no mínimo 6 caracteres.' });
  }

  try {
    const { rows } = await pool.query(
      `SELECT senha_hash FROM usuarios WHERE id = $1`,
      [req.usuario.id]
    );

    const valida = await bcrypt.compare(senha_atual, rows[0].senha_hash);
    if (!valida) {
      return res.status(401).json({ erro: 'Senha atual incorreta.' });
    }

    const novaHash = await bcrypt.hash(nova_senha, SALT_ROUNDS);
    await pool.query(`UPDATE usuarios SET senha_hash = $1 WHERE id = $2`, [novaHash, req.usuario.id]);

    return res.json({ mensagem: 'Senha atualizada com sucesso.' });
  } catch {
    return res.status(500).json({ erro: 'Erro ao alterar senha.' });
  }
}