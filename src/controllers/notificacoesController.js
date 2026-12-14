import { pool } from '../config/database.js';

export async function listarNotificacoes(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT * FROM notificacoes
       WHERE usuario_id = $1
       ORDER BY criado_em DESC`,
      [req.usuario.id]
    );
    return res.json(rows);
  } catch {
    return res.status(500).json({ erro: 'Erro ao listar notificações.' });
  }
}

export async function marcarNotificacaoLida(req, res) {
  try {
    const { rows } = await pool.query(
      `UPDATE notificacoes
       SET lida = TRUE
       WHERE id = $1 AND usuario_id = $2
       RETURNING *`,
      [req.params.id, req.usuario.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Notificação não encontrada.' });
    }

    return res.json(rows[0]);
  } catch {
    return res.status(500).json({ erro: 'Erro ao atualizar notificação.' });
  }
}

export async function marcarTodasLidas(req, res) {
  try {
    await pool.query(
      `UPDATE notificacoes SET lida = TRUE WHERE usuario_id = $1 AND lida = FALSE`,
      [req.usuario.id]
    );
    return res.json({ mensagem: 'Todas as notificações foram marcadas como lidas.' });
  } catch {
    return res.status(500).json({ erro: 'Erro ao atualizar notificações.' });
  }
}

export async function removerNotificacao(req, res) {
  try {
    const { rowCount } = await pool.query(
      `DELETE FROM notificacoes WHERE id = $1 AND usuario_id = $2`,
      [req.params.id, req.usuario.id]
    );

    if (rowCount === 0) {
      return res.status(404).json({ erro: 'Notificação não encontrada.' });
    }

    return res.status(204).send();
  } catch {
    return res.status(500).json({ erro: 'Erro ao remover notificação.' });
  }
}