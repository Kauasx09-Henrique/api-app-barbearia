import { pool } from '../config/database.js';

export async function criarAvaliacao(req, res) {
  const { agendamento_id, nota, comentario } = req.body;

  if (!agendamento_id || !nota) {
    return res.status(400).json({ erro: 'Informe agendamento_id e nota (1 a 5).' });
  }

  try {
    const agRes = await pool.query(
      `SELECT id, cliente_id, status FROM agendamentos WHERE id = $1`,
      [agendamento_id]
    );

    if (agRes.rows.length === 0) {
      return res.status(404).json({ erro: 'Agendamento não encontrado.' });
    }

    if (agRes.rows[0].cliente_id !== req.usuario.id) {
      return res.status(403).json({ erro: 'Você só pode avaliar seus próprios agendamentos.' });
    }

    if (agRes.rows[0].status !== 'CONCLUIDO') {
      return res.status(400).json({ erro: 'A avaliação só pode ser feita após a conclusão do atendimento.' });
    }

    const { rows } = await pool.query(
      `INSERT INTO avaliacoes (agendamento_id, nota, comentario)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [agendamento_id, nota, comentario || null]
    );

    return res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ erro: 'Este agendamento já foi avaliado.' });
    }
    return res.status(400).json({ erro: 'Erro ao registrar avaliação.' });
  }
}

export async function listarAvaliacoesBarbeiro(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT av.id, av.nota, av.comentario, av.criado_em, u.nome AS cliente_nome
       FROM avaliacoes av
       INNER JOIN agendamentos a ON a.id = av.agendamento_id
       INNER JOIN usuarios u ON u.id = a.cliente_id
       WHERE a.barbeiro_id = $1
       ORDER BY av.criado_em DESC`,
      [req.params.barbeiroId]
    );

    return res.json(rows);
  } catch {
    return res.status(500).json({ erro: 'Erro ao listar avaliações.' });
  }
}