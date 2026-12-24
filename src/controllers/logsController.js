import { pool } from '../config/database.js';

export async function listarLogs(req, res) {
  try {
    const {
      usuario_id,
      acao,
      entidade,
      metodo,
      status,
      data_inicio,
      data_fim,
      pagina = '1',
      limite = '50'
    } = req.query;

    const paginaNum = Math.max(1, Number.parseInt(pagina, 10) || 1);
    const limiteNum = Math.min(200, Math.max(1, Number.parseInt(limite, 10) || 50));
    const offset = (paginaNum - 1) * limiteNum;

    const filtros = [];
    const valores = [];

    if (usuario_id) {
      valores.push(usuario_id);
      filtros.push(`l.usuario_id = $${valores.length}`);
    }

    if (acao) {
      valores.push(`%${acao.trim().toUpperCase()}%`);
      filtros.push(`l.acao ILIKE $${valores.length}`);
    }

    if (entidade) {
      valores.push(entidade.trim().toLowerCase());
      filtros.push(`l.entidade = $${valores.length}`);
    }

    if (metodo) {
      valores.push(metodo.trim().toUpperCase());
      filtros.push(`l.metodo = $${valores.length}`);
    }

    if (status) {
      const statusNum = Number.parseInt(status, 10);
      if (Number.isNaN(statusNum)) {
        return res.status(400).json({ erro: 'Parâmetro status inválido.' });
      }
      valores.push(statusNum);
      filtros.push(`l.status_http = $${valores.length}`);
    }

    if (data_inicio) {
      valores.push(data_inicio);
      filtros.push(`l.criado_em >= $${valores.length}`);
    }

    if (data_fim) {
      valores.push(data_fim);
      filtros.push(`l.criado_em <= $${valores.length}`);
    }

    const where = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';

    const totalRes = await pool.query(
      `SELECT COUNT(*)::int AS total FROM logs_auditoria l ${where}`,
      valores
    );

    const valoresPaginacao = [...valores, limiteNum, offset];
    const dadosRes = await pool.query(
      `SELECT l.id, l.usuario_id, u.nome AS usuario_nome, u.email AS usuario_email,
              l.perfil, l.acao, l.entidade, l.entidade_id, l.metodo, l.rota,
              l.status_http, l.duracao_ms, l.ip, l.user_agent, l.detalhes, l.criado_em
       FROM logs_auditoria l
       LEFT JOIN usuarios u ON u.id = l.usuario_id
       ${where}
       ORDER BY l.criado_em DESC
       LIMIT $${valores.length + 1} OFFSET $${valores.length + 2}`,
      valoresPaginacao
    );

    return res.json({
      total: totalRes.rows[0].total,
      pagina: paginaNum,
      limite: limiteNum,
      dados: dadosRes.rows
    });
  } catch {
    return res.status(500).json({ erro: 'Erro ao listar logs de auditoria.' });
  }
}

export async function limparLogsAntigos(req, res) {
  const dias = Number.parseInt(req.query.dias || '90', 10);

  if (Number.isNaN(dias) || dias < 7) {
    return res.status(400).json({ erro: 'Informe um período mínimo de 7 dias.' });
  }

  try {
    const { rowCount } = await pool.query(
      `DELETE FROM logs_auditoria WHERE criado_em < NOW() - MAKE_INTERVAL(days => $1)`,
      [dias]
    );

    return res.json({
      mensagem: `Logs anteriores a ${dias} dias removidos com sucesso.`,
      removidos: rowCount
    });
  } catch {
    return res.status(500).json({ erro: 'Erro ao limpar logs antigos.' });
  }
}