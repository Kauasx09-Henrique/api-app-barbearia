import { pool } from '../config/database.js';

export async function listarServicos(req, res) {
  const incluirInativos = req.query.todos === 'true';

  try {
    const query = incluirInativos
      ? `SELECT * FROM servicos ORDER BY nome ASC`
      : `SELECT * FROM servicos WHERE ativo = TRUE ORDER BY nome ASC`;

    const { rows } = await pool.query(query);
    return res.json(rows);
  } catch {
    return res.status(500).json({ erro: 'Erro ao listar serviços.' });
  }
}

export async function buscarServicoPorId(req, res) {
  try {
    const { rows } = await pool.query(`SELECT * FROM servicos WHERE id = $1`, [req.params.id]);

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Serviço não encontrado.' });
    }

    return res.json(rows[0]);
  } catch {
    return res.status(500).json({ erro: 'Erro ao buscar serviço.' });
  }
}

export async function criarServico(req, res) {
  const { nome, descricao, preco, duracao_minutos } = req.body;

  if (!nome || preco === undefined || !duracao_minutos) {
    return res.status(400).json({ erro: 'Informe nome, preco e duracao_minutos.' });
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO servicos (nome, descricao, preco, duracao_minutos)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [nome.trim(), descricao || null, preco, duracao_minutos]
    );
    return res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ erro: 'Já existe um serviço com este nome.' });
    }
    return res.status(500).json({ erro: 'Erro ao criar serviço.' });
  }
}

export async function atualizarServico(req, res) {
  const { nome, descricao, preco, duracao_minutos, ativo } = req.body;

  try {
    const { rows } = await pool.query(
      `UPDATE servicos
       SET nome = COALESCE($1, nome),
           descricao = COALESCE($2, descricao),
           preco = COALESCE($3, preco),
           duracao_minutos = COALESCE($4, duracao_minutos),
           ativo = COALESCE($5, ativo)
       WHERE id = $6
       RETURNING *`,
      [nome ?? null, descricao ?? null, preco ?? null, duracao_minutos ?? null, ativo ?? null, req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Serviço não encontrado.' });
    }

    return res.json(rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ erro: 'Já existe um serviço com este nome.' });
    }
    return res.status(500).json({ erro: 'Erro ao atualizar serviço.' });
  }
}

export async function removerServico(req, res) {
  try {
    const { rows } = await pool.query(
      `UPDATE servicos SET ativo = FALSE WHERE id = $1 RETURNING *`,
      [req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Serviço não encontrado.' });
    }

    return res.json({ mensagem: 'Serviço desativado com sucesso.', servico: rows[0] });
  } catch {
    return res.status(500).json({ erro: 'Erro ao desativar serviço.' });
  }
}