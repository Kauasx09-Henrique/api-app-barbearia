import bcrypt from 'bcryptjs';
import { pool } from '../config/database.js';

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
      `SELECT u.id, u.nome, u.email, u.telefone, u.ativo, u.criado_em, u.atualizado_em, p.nome AS perfil
       FROM usuarios u
       INNER JOIN perfis p ON p.id = u.perfil_id
       ${where}
       ORDER BY u.criado_em DESC`,
      valores
    );

    return res.json(rows);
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
      `SELECT u.id, u.nome, u.email, u.telefone, u.ativo, u.criado_em, u.atualizado_em, p.nome AS perfil
       FROM usuarios u
       INNER JOIN perfis p ON p.id = u.perfil_id
       WHERE u.id = $1`,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Usuário não encontrado.' });
    }

    return res.json(rows[0]);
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
    const { rows } = await pool.query(
      `INSERT INTO usuarios (perfil_id, nome, email, senha_hash, telefone)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, nome, email, telefone, ativo, criado_em`,
      [perfilRes.rows[0].id, nome.trim(), email.trim().toLowerCase(), senhaHash, telefone || null]
    );

    return res.status(201).json({ ...rows[0], perfil: perfilRes.rows[0].nome });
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
    const { rows } = await pool.query(
      `UPDATE usuarios
       SET nome = COALESCE($1, nome),
           telefone = COALESCE($2, telefone)
       WHERE id = $3
       RETURNING id, nome, email, telefone, ativo, atualizado_em`,
      [nome || null, telefone || null, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Usuário não encontrado.' });
    }

    return res.json(rows[0]);
  } catch {
    return res.status(500).json({ erro: 'Erro ao atualizar usuário.' });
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
      `UPDATE usuarios SET ativo = $1 WHERE id = $2
       RETURNING id, nome, email, ativo, atualizado_em`,
      [ativo, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Usuário não encontrado.' });
    }

    return res.json(rows[0]);
  } catch {
    return res.status(500).json({ erro: 'Erro ao alterar status do usuário.' });
  }
}