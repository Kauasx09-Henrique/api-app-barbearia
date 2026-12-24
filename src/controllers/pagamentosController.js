import { pool } from '../config/database.js';

export async function listarPagamentos(req, res) {
  const { status, agendamento_id } = req.query;
  const filtros = [];
  const valores = [];

  try {
    if (status) {
      valores.push(status.toUpperCase());
      filtros.push(`status = $${valores.length}`);
    }

    if (agendamento_id) {
      valores.push(agendamento_id);
      filtros.push(`agendamento_id = $${valores.length}`);
    }

    const where = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';
    const { rows } = await pool.query(`SELECT * FROM pagamentos ${where} ORDER BY criado_em DESC`, valores);
    return res.json(rows);
  } catch {
    return res.status(500).json({ erro: 'Erro ao listar pagamentos.' });
  }
}

export async function criarPagamento(req, res) {
  const { agendamento_id, valor, forma_pagamento, status } = req.body;

  if (!agendamento_id || !valor || !forma_pagamento) {
    return res.status(400).json({ erro: 'Informe agendamento_id, valor e forma_pagamento.' });
  }

  try {
    const statusFinal = status ? status.toUpperCase() : 'PENDENTE';
    const pagoEm = statusFinal === 'PAGO' ? new Date().toISOString() : null;

    const { rows } = await pool.query(
      `INSERT INTO pagamentos (agendamento_id, valor, forma_pagamento, status, pago_em)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [agendamento_id, valor, forma_pagamento.toUpperCase(), statusFinal, pagoEm]
    );

    return res.status(201).json(rows[0]);
  } catch {
    return res.status(400).json({ erro: 'Erro ao registrar pagamento.' });
  }
}

export async function atualizarStatusPagamento(req, res) {
  const { status } = req.body;
  const statusNormalizado = typeof status === 'string' ? status.toUpperCase() : '';

  if (!['PENDENTE', 'PAGO', 'ESTORNADO'].includes(statusNormalizado)) {
    return res.status(400).json({ erro: 'Status de pagamento inválido.' });
  }

  try {
    const pagoEm = statusNormalizado === 'PAGO' ? new Date().toISOString() : null;

    const { rows } = await pool.query(
      `UPDATE pagamentos
       SET status = $1,
           pago_em = COALESCE(pago_em, $2::timestamptz)
       WHERE id = $3
       RETURNING *`,
      [statusNormalizado, pagoEm, req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Pagamento não encontrado.' });
    }

    return res.json(rows[0]);
  } catch {
    return res.status(500).json({ erro: 'Erro ao atualizar pagamento.' });
  }
}