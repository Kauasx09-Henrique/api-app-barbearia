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

export async function registrarDispositivoPush(req, res) {
  const { token, plataforma } = req.body;

  if (!token || !['ios', 'android', 'web'].includes(plataforma)) {
    return res.status(400).json({ erro: 'Informe token válido e plataforma (ios, android ou web).' });
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO dispositivos_push (usuario_id, token, plataforma)
       VALUES ($1, $2, $3)
       ON CONFLICT (token)
       DO UPDATE SET usuario_id = EXCLUDED.usuario_id,
                     plataforma = EXCLUDED.plataforma,
                     atualizado_em = NOW()
       RETURNING *`,
      [req.usuario.id, token.trim(), plataforma]
    );

    return res.status(201).json(rows[0]);
  } catch {
    return res.status(500).json({ erro: 'Erro ao registrar dispositivo para notificações.' });
  }
}

export async function removerDispositivoPush(req, res) {
  const { token } = req.body;

  if (!token) {
    return res.status(400).json({ erro: 'Informe o token do dispositivo.' });
  }

  try {
    await pool.query(
      `DELETE FROM dispositivos_push WHERE token = $1 AND usuario_id = $2`,
      [token.trim(), req.usuario.id]
    );
    return res.status(204).send();
  } catch {
    return res.status(500).json({ erro: 'Erro ao remover dispositivo.' });
  }
}