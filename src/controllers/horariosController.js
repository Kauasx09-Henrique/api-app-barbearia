import { pool } from '../config/database.js';

export async function listarFuncionamento(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT * FROM horarios_funcionamento ORDER BY dia_semana ASC, horario_abertura ASC`
    );
    return res.json(rows);
  } catch {
    return res.status(500).json({ erro: 'Erro ao listar horários de funcionamento.' });
  }
}

export async function criarFuncionamento(req, res) {
  const { dia_semana, horario_abertura, horario_fechamento } = req.body;

  try {
    const { rows } = await pool.query(
      `INSERT INTO horarios_funcionamento (dia_semana, horario_abertura, horario_fechamento)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [dia_semana, horario_abertura, horario_fechamento]
    );
    return res.status(201).json(rows[0]);
  } catch {
    return res.status(400).json({ erro: 'Dados de horário de funcionamento inválidos.' });
  }
}

export async function atualizarFuncionamento(req, res) {
  const { dia_semana, horario_abertura, horario_fechamento } = req.body;

  try {
    const { rows } = await pool.query(
      `UPDATE horarios_funcionamento
       SET dia_semana = COALESCE($1, dia_semana),
           horario_abertura = COALESCE($2, horario_abertura),
           horario_fechamento = COALESCE($3, horario_fechamento)
       WHERE id = $4
       RETURNING *`,
      [dia_semana ?? null, horario_abertura ?? null, horario_fechamento ?? null, req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Horário não encontrado.' });
    }

    return res.json(rows[0]);
  } catch {
    return res.status(400).json({ erro: 'Erro ao atualizar horário de funcionamento.' });
  }
}

export async function removerFuncionamento(req, res) {
  try {
    const { rowCount } = await pool.query(`DELETE FROM horarios_funcionamento WHERE id = $1`, [req.params.id]);
    if (rowCount === 0) {
      return res.status(404).json({ erro: 'Horário não encontrado.' });
    }
    return res.status(204).send();
  } catch {
    return res.status(500).json({ erro: 'Erro ao remover horário de funcionamento.' });
  }
}

export async function listarHorariosBarbeiro(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT * FROM horarios_barbeiros
       WHERE barbeiro_id = $1
       ORDER BY dia_semana ASC, horario_inicio ASC`,
      [req.params.barbeiroId]
    );
    return res.json(rows);
  } catch {
    return res.status(500).json({ erro: 'Erro ao listar horários do barbeiro.' });
  }
}

export async function criarHorarioBarbeiro(req, res) {
  const { barbeiro_id, dia_semana, horario_inicio, horario_fim } = req.body;

  try {
    const { rows } = await pool.query(
      `INSERT INTO horarios_barbeiros (barbeiro_id, dia_semana, horario_inicio, horario_fim)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [barbeiro_id, dia_semana, horario_inicio, horario_fim]
    );
    return res.status(201).json(rows[0]);
  } catch {
    return res.status(400).json({ erro: 'Dados de horário do barbeiro inválidos.' });
  }
}

export async function atualizarHorarioBarbeiro(req, res) {
  const { dia_semana, horario_inicio, horario_fim } = req.body;

  try {
    const { rows } = await pool.query(
      `UPDATE horarios_barbeiros
       SET dia_semana = COALESCE($1, dia_semana),
           horario_inicio = COALESCE($2, horario_inicio),
           horario_fim = COALESCE($3, horario_fim)
       WHERE id = $4
       RETURNING *`,
      [dia_semana ?? null, horario_inicio ?? null, horario_fim ?? null, req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Horário do barbeiro não encontrado.' });
    }

    return res.json(rows[0]);
  } catch {
    return res.status(400).json({ erro: 'Erro ao atualizar horário do barbeiro.' });
  }
}

export async function removerHorarioBarbeiro(req, res) {
  try {
    const { rowCount } = await pool.query(`DELETE FROM horarios_barbeiros WHERE id = $1`, [req.params.id]);
    if (rowCount === 0) {
      return res.status(404).json({ erro: 'Horário do barbeiro não encontrado.' });
    }
    return res.status(204).send();
  } catch {
    return res.status(500).json({ erro: 'Erro ao remover horário do barbeiro.' });
  }
}

export async function listarBloqueios(req, res) {
  const { barbeiro_id } = req.query;

  try {
    const query = barbeiro_id
      ? `SELECT * FROM bloqueios_agenda WHERE barbeiro_id = $1 ORDER BY inicio DESC`
      : `SELECT * FROM bloqueios_agenda ORDER BY inicio DESC`;

    const params = barbeiro_id ? [barbeiro_id] : [];
    const { rows } = await pool.query(query, params);
    return res.json(rows);
  } catch {
    return res.status(500).json({ erro: 'Erro ao listar bloqueios.' });
  }
}

export async function criarBloqueio(req, res) {
  const { barbeiro_id, inicio, fim, motivo } = req.body;

  try {
    const { rows } = await pool.query(
      `INSERT INTO bloqueios_agenda (barbeiro_id, inicio, fim, motivo)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [barbeiro_id, inicio, fim, motivo || null]
    );
    return res.status(201).json(rows[0]);
  } catch {
    return res.status(400).json({ erro: 'Erro ao criar bloqueio de agenda.' });
  }
}

export async function removerBloqueio(req, res) {
  try {
    const { rowCount } = await pool.query(`DELETE FROM bloqueios_agenda WHERE id = $1`, [req.params.id]);
    if (rowCount === 0) {
      return res.status(404).json({ erro: 'Bloqueio não encontrado.' });
    }
    return res.status(204).send();
  } catch {
    return res.status(500).json({ erro: 'Erro ao remover bloqueio.' });
  }
}