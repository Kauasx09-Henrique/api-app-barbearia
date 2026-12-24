import bcrypt from 'bcryptjs';
import { pool } from '../config/database.js';
import { gerarUrlFoto, enviarImagemDoBanco } from '../middlewares/upload.js';

function formatarUsuario(req, row) {
  const { tem_foto, ...dados } = row;
  return {
    ...dados,
    foto_url: gerarUrlFoto(req, 'usuarios', row.id, tem_foto, row.atualizado_em || row.criado_em)
  };
}

export async function listarUsuarios(req, res) {
  try {
    const { perfil, ativo } = req.query;
    const filtros = [];
    const valores = [];

    if (perfil) {
      valores.push(perfil.toUpperCase());
      filtros.push(`p.nome = $${valores.length}`);
    }

    if (ativo !== undefined) {
      valores.push(ativo === 'true');
      filtros.push(`u.ativo = $${valores.length}`);
    }

    const where = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';

    const { rows } = await pool.query(
      `SELECT u.id, u.nome, u.email, u.telefone, u.ativo, u.criado_em, u.atualizado_em,
              p.nome AS perfil,
              (u.foto_dados IS NOT NULL) AS tem_foto
       FROM usuarios u
       INNER JOIN perfis p ON p.id = u.perfil_id
       ${where}
       ORDER BY u.criado_em DESC`,
      valores
    );

    return res.json(rows.map((row) => formatarUsuario(req, row)));
  } catch {
    return res.status(500).json({ erro: 'Erro ao listar usuários.' });
  }
}

export async function buscarUsuarioPorId(req, res) {
  const { id } = req.params;

  if (req.usuario.perfil !== 'ADMINISTRADOR' && req.usuario.id !== id) {
    return res.status(403).json({ erro: 'Acesso negado.' });
  }

  try {
    const { rows } = await pool.query(
      `SELECT u.id, u.nome, u.email, u.telefone, u.ativo, u.criado_em, u.atualizado_em,
              p.nome AS perfil,
              (u.foto_dados IS NOT NULL) AS tem_foto
       FROM usuarios u
       INNER JOIN perfis p ON p.id = u.perfil_id
       WHERE u.id = $1`,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Usuário não encontrado.' });
    }

    return res.json(formatarUsuario(req, rows[0]));
  } catch {
    return res.status(500).json({ erro: 'Erro ao buscar usuário.' });
  }
}

export async function criarUsuarioInterno(req, res) {
  const { nome, email, senha, telefone, perfil } = req.body;

  if (!nome || !email || !senha || !perfil) {
    return res.status(400).json({ erro: 'Informe nome, email, senha e perfil.' });
  }

  try {
    const perfilRes = await pool.query(`SELECT id, nome FROM perfis WHERE nome = $1`, [perfil.toUpperCase()]);
    if (perfilRes.rows.length === 0) {
      return res.status(400).json({ erro: 'Perfil inválido.' });
    }

    const senhaHash = await bcrypt.hash(senha, 12);
    const fotoDados = req.file ? req.file.buffer : null;
    const fotoMime = req.file ? req.file.mimetype : null;

    const { rows } = await pool.query(
      `INSERT INTO usuarios (perfil_id, nome, email, senha_hash, telefone, foto_dados, foto_mime)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, nome, email, telefone, ativo, criado_em, atualizado_em, (foto_dados IS NOT NULL) AS tem_foto`,
      [perfilRes.rows[0].id, nome.trim(), email.trim().toLowerCase(), senhaHash, telefone || null, fotoDados, fotoMime]
    );

    return res.status(201).json(formatarUsuario(req, { ...rows[0], perfil: perfilRes.rows[0].nome }));
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ erro: 'E-mail já cadastrado.' });
    }
    return res.status(500).json({ erro: 'Erro ao criar usuário.' });
  }
}

export async function atualizarUsuario(req, res) {
  const { id } = req.params;
  const { nome, telefone } = req.body;

  if (req.usuario.perfil !== 'ADMINISTRADOR' && req.usuario.id !== id) {
    return res.status(403).json({ erro: 'Acesso negado.' });
  }

  try {
    const fotoDados = req.file ? req.file.buffer : null;
    const fotoMime = req.file ? req.file.mimetype : null;

    const { rows } = await pool.query(
      `UPDATE usuarios
       SET nome = COALESCE($1, nome),
           telefone = COALESCE($2, telefone),
           foto_dados = COALESCE($3::bytea, foto_dados),
           foto_mime = COALESCE($4::varchar, foto_mime),
           atualizado_em = NOW()
       WHERE id = $5
       RETURNING id, nome, email, telefone, ativo, atualizado_em, (foto_dados IS NOT NULL) AS tem_foto`,
      [nome || null, telefone || null, fotoDados, fotoMime, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Usuário não encontrado.' });
    }

    return res.json(formatarUsuario(req, rows[0]));
  } catch {
    return res.status(500).json({ erro: 'Erro ao atualizar usuário.' });
  }
}

export async function atualizarFotoUsuario(req, res) {
  const { id } = req.params;

  if (req.usuario.perfil !== 'ADMINISTRADOR' && req.usuario.id !== id) {
    return res.status(403).json({ erro: 'Acesso negado.' });
  }

  if (!req.file) {
    return res.status(400).json({ erro: 'Envie o arquivo de imagem no campo "foto".' });
  }

  try {
    const { rows } = await pool.query(
      `UPDATE usuarios
       SET foto_dados = $1,
           foto_mime = $2,
           atualizado_em = NOW()
       WHERE id = $3
       RETURNING id, nome, email, telefone, atualizado_em, (foto_dados IS NOT NULL) AS tem_foto`,
      [req.file.buffer, req.file.mimetype, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Usuário não encontrado.' });
    }

    return res.json(formatarUsuario(req, rows[0]));
  } catch {
    return res.status(500).json({ erro: 'Erro ao atualizar foto do usuário.' });
  }
}

export async function obterFotoUsuario(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT foto_dados, foto_mime FROM usuarios WHERE id = $1 AND ativo = TRUE`,
      [req.params.id]
    );

    if (rows.length === 0 || !rows[0].foto_dados) {
      return res.status(404).json({ erro: 'Foto não encontrada.' });
    }

    return enviarImagemDoBanco(res, rows[0].foto_dados, rows[0].foto_mime);
  } catch {
    return res.status(500).json({ erro: 'Erro ao carregar foto do usuário.' });
  }
}

export async function alterarStatusUsuario(req, res) {
  const { id } = req.params;
  const { ativo } = req.body;

  if (typeof ativo !== 'boolean') {
    return res.status(400).json({ erro: 'Informe ativo como booleano.' });
  }

  try {
    const { rows } = await pool.query(
      `UPDATE usuarios
       SET ativo = $1,
           atualizado_em = NOW()
       WHERE id = $2
       RETURNING id, nome, email, ativo, atualizado_em, (foto_dados IS NOT NULL) AS tem_foto`,
      [ativo, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Usuário não encontrado.' });
    }

    return res.json(formatarUsuario(req, rows[0]));
  } catch {
    return res.status(500).json({ erro: 'Erro ao alterar status do usuário.' });
  }
}