import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { pool } from '../config/database.js';
import { enviarEmailRecuperacao } from '../utils/mailer.js';
import { enviarPushParaUsuario } from '../utils/pushNotification.js';
import { registrarFalhaLogin, limparTentativasLogin } from '../middlewares/loginThrottle.js';
import { gerarUrlFoto } from '../middlewares/upload.js';

const SALT_ROUNDS = 12;
const googleClient = new OAuth2Client();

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

function obterGoogleClientIds() {
  const lista = [
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_ID_WEB,
    process.env.GOOGLE_CLIENT_ID_ANDROID,
    process.env.GOOGLE_CLIENT_ID_IOS,
    ...(process.env.GOOGLE_CLIENT_IDS ? process.env.GOOGLE_CLIENT_IDS.split(',') : [])
  ];

  return [...new Set(lista.map((id) => String(id || '').trim()).filter(Boolean))];
}

async function validarIdTokenGoogle(idToken) {
  const audiences = obterGoogleClientIds();

  if (audiences.length === 0) {
    const erro = new Error('Login com Google não configurado no servidor.');
    erro.code = 'GOOGLE_NAO_CONFIGURADO';
    throw erro;
  }

  const ticket = await googleClient.verifyIdToken({
    idToken,
    audience: audiences
  });

  return ticket.getPayload();
}

async function baixarFotoGoogle(url) {
  if (!url) {
    return { dados: null, mime: null };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const resposta = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (!resposta.ok) {
      return { dados: null, mime: null };
    }

    const mime = (resposta.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
      return { dados: null, mime: null };
    }

    const buffer = Buffer.from(await resposta.arrayBuffer());
    if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
      return { dados: null, mime: null };
    }

    return { dados: buffer, mime };
  } catch {
    return { dados: null, mime: null };
  }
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
    const fotoDados = req.file ? req.file.buffer : null;
    const fotoMime = req.file ? req.file.mimetype : null;

    const { rows } = await pool.query(
      `INSERT INTO usuarios (perfil_id, nome, email, senha_hash, telefone, foto_dados, foto_mime)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, perfil_id, nome, email, telefone, ativo, criado_em, atualizado_em, (foto_dados IS NOT NULL) AS tem_foto`,
      [perfilRes.rows[0].id, nome.trim(), emailNormalizado, senhaHash, telefone || null, fotoDados, fotoMime]
    );

    const { tem_foto, ...dadosUsuario } = rows[0];
    const usuario = {
      ...dadosUsuario,
      perfil: perfilRes.rows[0].nome,
      foto_url: gerarUrlFoto(
        req,
        'usuarios',
        dadosUsuario.id,
        tem_foto,
        dadosUsuario.atualizado_em || dadosUsuario.criado_em
      )
    };
    const token = gerarJwt(usuario);

    return res.status(201).json({ usuario, token });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ erro: 'E-mail já cadastrado.' });
    }
    res.locals.erroInterno = err.message;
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
      `SELECT u.id, u.perfil_id, p.nome AS perfil, u.nome, u.email, u.senha_hash, u.telefone, u.ativo,
              u.criado_em, u.atualizado_em, (u.foto_dados IS NOT NULL) AS tem_foto
       FROM usuarios u
       INNER JOIN perfis p ON p.id = u.perfil_id
       WHERE u.email = $1`,
      [emailNormalizado]
    );

    const usuario = rows[0];

    if (usuario && !usuario.senha_hash) {
      return res.status(401).json({
        erro: 'Esta conta utiliza login com Google. Entre pelo botão do Google ou use "Esqueci minha senha" para definir uma senha.'
      });
    }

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
    const { senha_hash, tem_foto, ...dadosUsuario } = usuario;

    return res.json({
      usuario: {
        ...dadosUsuario,
        foto_url: gerarUrlFoto(
          req,
          'usuarios',
          dadosUsuario.id,
          tem_foto,
          dadosUsuario.atualizado_em || dadosUsuario.criado_em
        )
      },
      token
    });
  } catch (err) {
    res.locals.erroInterno = err.message;
    return res.status(500).json({ erro: 'Erro ao autenticar usuário.' });
  }
}

export async function loginGoogle(req, res) {
  const { id_token } = req.body;

  if (!id_token) {
    return res.status(400).json({ erro: 'Informe o id_token do Google.' });
  }

  let payload;
  try {
    payload = await validarIdTokenGoogle(id_token);
  } catch (err) {
    if (err.code === 'GOOGLE_NAO_CONFIGURADO') {
      res.locals.erroInterno = err.message;
      return res.status(500).json({ erro: err.message });
    }
    return res.status(401).json({ erro: 'Token do Google inválido ou expirado.' });
  }

  if (!payload?.sub || !payload?.email || !payload?.email_verified) {
    return res.status(401).json({ erro: 'Conta Google sem e-mail verificado.' });
  }

  const googleId = payload.sub;
  const emailNormalizado = payload.email.trim().toLowerCase();
  const nomeGoogle = (payload.name || emailNormalizado.split('@')[0]).trim();

  try {
    const busca = await pool.query(
      `SELECT u.id, u.perfil_id, p.nome AS perfil, u.nome, u.email, u.google_id, u.telefone, u.ativo,
              u.criado_em, u.atualizado_em, (u.foto_dados IS NOT NULL) AS tem_foto
       FROM usuarios u
       INNER JOIN perfis p ON p.id = u.perfil_id
       WHERE u.google_id = $1 OR u.email = $2
       LIMIT 1`,
      [googleId, emailNormalizado]
    );

    if (busca.rows.length > 0) {
      let usuarioEncontrado = busca.rows[0];

      if (!usuarioEncontrado.ativo) {
        return res.status(403).json({ erro: 'Conta desativada. Contate o administrador.' });
      }

      if (!usuarioEncontrado.google_id) {
        const foto = usuarioEncontrado.tem_foto
          ? { dados: null, mime: null }
          : await baixarFotoGoogle(payload.picture);

        const atualizado = await pool.query(
          `UPDATE usuarios
           SET google_id = $1,
               foto_dados = COALESCE(foto_dados, $2::bytea),
               foto_mime = COALESCE(foto_mime, $3::varchar),
               atualizado_em = NOW()
           WHERE id = $4
           RETURNING id, perfil_id, nome, email, telefone, ativo, criado_em, atualizado_em,
                     (foto_dados IS NOT NULL) AS tem_foto`,
          [googleId, foto.dados, foto.mime, usuarioEncontrado.id]
        );

        usuarioEncontrado = {
          ...atualizado.rows[0],
          perfil: usuarioEncontrado.perfil
        };
      }

      const { tem_foto, google_id, ...dadosUsuario } = usuarioEncontrado;
      const usuario = {
        ...dadosUsuario,
        foto_url: gerarUrlFoto(
          req,
          'usuarios',
          dadosUsuario.id,
          tem_foto,
          dadosUsuario.atualizado_em || dadosUsuario.criado_em
        )
      };

      const token = gerarJwt(usuario);
      return res.json({ usuario, token });
    }

    const perfilRes = await pool.query(`SELECT id, nome FROM perfis WHERE nome = 'CLIENTE'`);
    if (perfilRes.rows.length === 0) {
      return res.status(500).json({ erro: 'Perfil CLIENTE não encontrado no banco.' });
    }

    const foto = await baixarFotoGoogle(payload.picture);

    const { rows } = await pool.query(
      `INSERT INTO usuarios (perfil_id, nome, email, google_id, foto_dados, foto_mime)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, perfil_id, nome, email, telefone, ativo, criado_em, atualizado_em,
                 (foto_dados IS NOT NULL) AS tem_foto`,
      [perfilRes.rows[0].id, nomeGoogle, emailNormalizado, googleId, foto.dados, foto.mime]
    );

    const { tem_foto, ...dadosUsuario } = rows[0];
    const usuario = {
      ...dadosUsuario,
      perfil: perfilRes.rows[0].nome,
      foto_url: gerarUrlFoto(
        req,
        'usuarios',
        dadosUsuario.id,
        tem_foto,
        dadosUsuario.atualizado_em || dadosUsuario.criado_em
      )
    };

    const token = gerarJwt(usuario);
    return res.status(201).json({ usuario, token });
  } catch (err) {
    res.locals.erroInterno = err.message;
    return res.status(500).json({ erro: 'Erro ao autenticar com o Google.' });
  }
}

export async function me(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT u.id, u.nome, u.email, u.telefone, u.ativo, u.criado_em, u.atualizado_em, p.nome AS perfil,
              (u.google_id IS NOT NULL) AS possui_google,
              (u.senha_hash IS NOT NULL) AS possui_senha,
              (u.foto_dados IS NOT NULL) AS tem_foto
       FROM usuarios u
       INNER JOIN perfis p ON p.id = u.perfil_id
       WHERE u.id = $1`,
      [req.usuario.id]
    );
    const { tem_foto, ...dados } = rows[0];
    return res.json({
      ...dados,
      foto_url: gerarUrlFoto(req, 'usuarios', dados.id, tem_foto, dados.atualizado_em || dados.criado_em)
    });
  } catch (err) {
    res.locals.erroInterno = err.message;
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
  } catch (err) {
    res.locals.erroInterno = err.message;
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
      `UPDATE usuarios SET senha_hash = $1, atualizado_em = NOW() WHERE id = $2`,
      [senhaHash, rows[0].usuario_id]
    );

    await client.query(
      `UPDATE tokens_recuperacao_senha SET usado = TRUE WHERE id = $1`,
      [rows[0].id]
    );

    await client.query('COMMIT');
    return res.json({ mensagem: 'Senha redefinida com sucesso.' });
  } catch (err) {
    await client.query('ROLLBACK');
    res.locals.erroInterno = err.message;
    return res.status(500).json({ erro: 'Erro ao redefinir senha.' });
  } finally {
    client.release();
  }
}

export async function alterarSenha(req, res) {
  const { senha_atual, nova_senha } = req.body;

  if (!nova_senha || nova_senha.length < 6) {
    return res.status(400).json({ erro: 'Informe uma nova senha com no mínimo 6 caracteres.' });
  }

  try {
    const { rows } = await pool.query(
      `SELECT senha_hash FROM usuarios WHERE id = $1`,
      [req.usuario.id]
    );

    if (!rows[0]?.senha_hash) {
      return res.status(400).json({
        erro: 'Sua conta foi criada com o Google e ainda não possui senha. Use "Esqueci minha senha" para cadastrar uma.'
      });
    }

    if (!senha_atual) {
      return res.status(400).json({ erro: 'Informe a senha atual.' });
    }

    const valida = await bcrypt.compare(senha_atual, rows[0].senha_hash);
    if (!valida) {
      return res.status(401).json({ erro: 'Senha atual incorreta.' });
    }

    const novaHash = await bcrypt.hash(nova_senha, SALT_ROUNDS);
    await pool.query(
      `UPDATE usuarios SET senha_hash = $1, atualizado_em = NOW() WHERE id = $2`,
      [novaHash, req.usuario.id]
    );

    return res.json({ mensagem: 'Senha atualizada com sucesso.' });
  } catch (err) {
    res.locals.erroInterno = err.message;
    return res.status(500).json({ erro: 'Erro ao alterar senha.' });
  }
}

export async function excluirConta(req, res) {
  const { senha, id_token } = req.body;

  const client = await pool.connect();
  const pushesPendentes = [];

  try {
    await client.query('BEGIN');

    const userRes = await client.query(
      `SELECT u.id, u.nome, u.senha_hash, u.google_id, p.nome AS perfil
       FROM usuarios u
       INNER JOIN perfis p ON p.id = u.perfil_id
       WHERE u.id = $1 AND u.ativo = TRUE
       FOR UPDATE`,
      [req.usuario.id]
    );

    if (userRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ erro: 'Usuário não encontrado.' });
    }

    const usuario = userRes.rows[0];

    if (usuario.senha_hash) {
      if (!senha) {
        await client.query('ROLLBACK');
        return res.status(400).json({ erro: 'Informe sua senha atual para confirmar a exclusão da conta.' });
      }

      const senhaValida = await bcrypt.compare(senha, usuario.senha_hash);
      if (!senhaValida) {
        await client.query('ROLLBACK');
        return res.status(401).json({ erro: 'Senha incorreta.' });
      }
    } else {
      if (!id_token) {
        await client.query('ROLLBACK');
        return res.status(400).json({ erro: 'Reautentique com o Google para confirmar a exclusão da conta.' });
      }

      let payload;
      try {
        payload = await validarIdTokenGoogle(id_token);
      } catch {
        await client.query('ROLLBACK');
        return res.status(401).json({ erro: 'Token do Google inválido ou expirado.' });
      }

      if (!payload?.sub || payload.sub !== usuario.google_id) {
        await client.query('ROLLBACK');
        return res.status(403).json({ erro: 'Conta Google informada não corresponde a este usuário.' });
      }
    }

    if (usuario.perfil === 'BARBEIRO') {
      const agendaBarbeiro = await client.query(
        `SELECT a.id
         FROM agendamentos a
         INNER JOIN barbeiros b ON b.id = a.barbeiro_id
         WHERE b.usuario_id = $1
           AND a.status IN ('PENDENTE', 'CONFIRMADO', 'EM_ANDAMENTO')
           AND a.inicio > NOW()
         LIMIT 1`,
        [usuario.id]
      );

      if (agendaBarbeiro.rows.length > 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          erro: 'Cancele ou transfira seus agendamentos futuros antes de excluir a conta.'
        });
      }
    }

    const futurosCliente = await client.query(
      `UPDATE agendamentos a
       SET status = 'CANCELADO',
           observacoes = COALESCE(observacoes || ' | ', '') || 'Cancelado por exclusão de conta do cliente'
       FROM barbeiros b
       WHERE a.barbeiro_id = b.id
         AND a.cliente_id = $1
         AND a.status IN ('PENDENTE', 'CONFIRMADO')
         AND a.inicio > NOW()
       RETURNING a.id, a.inicio, b.usuario_id AS barbeiro_usuario_id`,
      [usuario.id]
    );

    for (const ag of futurosCliente.rows) {
      const dataFormatada = new Date(ag.inicio).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
      const msg = `${usuario.nome} cancelou o agendamento de ${dataFormatada} ao excluir a conta.`;

      await client.query(
        `INSERT INTO notificacoes (usuario_id, titulo, mensagem, tipo)
         VALUES ($1, $2, $3, 'AGENDAMENTO_CANCELADO')`,
        [ag.barbeiro_usuario_id, 'Agendamento cancelado', msg]
      );

      pushesPendentes.push({
        usuarioId: ag.barbeiro_usuario_id,
        titulo: 'Agendamento cancelado',
        mensagem: msg,
        dados: { tipo: 'AGENDAMENTO_CANCELADO', agendamento_id: ag.id }
      });
    }

    await client.query(`DELETE FROM dispositivos_push WHERE usuario_id = $1`, [usuario.id]);
    await client.query(`DELETE FROM tokens_recuperacao_senha WHERE usuario_id = $1`, [usuario.id]);
    await client.query(`DELETE FROM notificacoes WHERE usuario_id = $1`, [usuario.id]);

    const vinculos = await client.query(
      `SELECT
         EXISTS(SELECT 1 FROM agendamentos WHERE cliente_id = $1) AS tem_agendamentos,
         EXISTS(SELECT 1 FROM barbeiros WHERE usuario_id = $1) AS eh_barbeiro`,
      [usuario.id]
    );

    const { tem_agendamentos, eh_barbeiro } = vinculos.rows[0];

    if (!tem_agendamentos && !eh_barbeiro) {
      await client.query(`DELETE FROM usuarios WHERE id = $1`, [usuario.id]);
    } else {
      const hashInutilizavel = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), SALT_ROUNDS);
      const emailAnonimo = `excluido_${usuario.id}@anon.local`;

      await client.query(
        `UPDATE usuarios
         SET nome = 'Usuário excluído',
             email = $1,
             google_id = NULL,
             telefone = NULL,
             foto_dados = NULL,
             foto_mime = NULL,
             senha_hash = $2,
             ativo = FALSE,
             excluido_em = NOW(),
             atualizado_em = NOW()
         WHERE id = $3`,
        [emailAnonimo, hashInutilizavel, usuario.id]
      );
    }

    await client.query('COMMIT');

    for (const push of pushesPendentes) {
      enviarPushParaUsuario(push.usuarioId, push.titulo, push.mensagem, push.dados);
    }

    return res.json({ mensagem: 'Conta excluída com sucesso.' });
  } catch (err) {
    await client.query('ROLLBACK');
    res.locals.erroInterno = err.message;
    return res.status(500).json({ erro: 'Erro ao excluir conta.' });
  } finally {
    client.release();
  }
}