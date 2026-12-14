import { pool } from '../config/database.js';

export async function listarBarbeiros(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT b.id, b.usuario_id, u.nome, u.email, u.telefone, u.ativo,
              b.especialidade, b.descricao, b.criado_em,
              COALESCE(ROUND(AVG(av.nota)::numeric, 2), 0) AS media_avaliacoes,
              COUNT(av.id)::int AS total_avaliacoes
       FROM barbeiros b
       INNER JOIN usuarios u ON u.id = b.usuario_id
       LEFT JOIN agendamentos ag ON ag.barbeiro_id = b.id
       LEFT JOIN avaliacoes av ON av.agendamento_id = ag.id
       WHERE u.ativo = TRUE
       GROUP BY b.id, u.id
       ORDER BY u.nome ASC`
    );
    return res.json(rows);
  } catch {
    return res.status(500).json({ erro: 'Erro ao listar barbeiros.' });
  }
}

export async function buscarBarbeiroPorId(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT b.id, b.usuario_id, u.nome, u.email, u.telefone, u.ativo,
              b.especialidade, b.descricao, b.criado_em
       FROM barbeiros b
       INNER JOIN usuarios u ON u.id = b.usuario_id
       WHERE b.id = $1`,
      [req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Barbeiro não encontrado.' });
    }

    return res.json(rows[0]);
  } catch {
    return res.status(500).json({ erro: 'Erro ao buscar barbeiro.' });
  }
}

export async function criarBarbeiro(req, res) {
  const { usuario_id, especialidade, descricao } = req.body;

  if (!usuario_id) {
    return res.status(400).json({ erro: 'usuario_id é obrigatório.' });
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO barbeiros (usuario_id, especialidade, descricao)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [usuario_id, especialidade || null, descricao || null]
    );
    return res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ erro: 'Este usuário já está cadastrado como barbeiro.' });
    }
    if (err.code === '23503') {
      return res.status(404).json({ erro: 'Usuário informado não existe.' });
    }
    return res.status(500).json({ erro: 'Erro ao cadastrar barbeiro.' });
  }
}

export async function atualizarBarbeiro(req, res) {
  const { especialidade, descricao } = req.body;

  try {
    const { rows } = await pool.query(
      `UPDATE barbeiros
       SET especialidade = COALESCE($1, especialidade),
           descricao = COALESCE($2, descricao)
       WHERE id = $3
       RETURNING *`,
      [especialidade ?? null, descricao ?? null, req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Barbeiro não encontrado.' });
    }

    return res.json(rows[0]);
  } catch {
    return res.status(500).json({ erro: 'Erro ao atualizar barbeiro.' });
  }
}

export async function removerBarbeiro(req, res) {
  try {
    const { rowCount } = await pool.query(`DELETE FROM barbeiros WHERE id = $1`, [req.params.id]);

    if (rowCount === 0) {
      return res.status(404).json({ erro: 'Barbeiro não encontrado.' });
    }

    return res.status(204).send();
  } catch (err) {
    if (err.code === '23503') {
      return res.status(409).json({ erro: 'Barbeiro possui vínculos ativos e não pode ser excluído.' });
    }
    return res.status(500).json({ erro: 'Erro ao remover barbeiro.' });
  }
}