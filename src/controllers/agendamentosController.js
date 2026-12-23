import { pool } from '../config/database.js';
import { enviarPushParaUsuario } from '../utils/pushNotification.js';

export async function consultarDisponibilidade(req, res) {
  const { barbeiro_id, data } = req.query;

  if (!barbeiro_id || !data) {
    return res.status(400).json({ erro: 'Informe barbeiro_id e data (YYYY-MM-DD).' });
  }

  try {
    const diaSemana = new Date(`${data}T12:00:00Z`).getUTCDay();

    const [expediente, bloqueios, agendamentos] = await Promise.all([
      pool.query(
        `SELECT horario_inicio, horario_fim
         FROM horarios_barbeiros
         WHERE barbeiro_id = $1 AND dia_semana = $2
         ORDER BY horario_inicio ASC`,
        [barbeiro_id, diaSemana]
      ),
      pool.query(
        `SELECT inicio, fim, motivo
         FROM bloqueios_agenda
         WHERE barbeiro_id = $1
           AND inicio < ($2::date + INTERVAL '1 day')
           AND fim > $2::date`,
        [barbeiro_id, data]
      ),
      pool.query(
        `SELECT id, inicio, fim, status
         FROM agendamentos
         WHERE barbeiro_id = $1
           AND status IN ('PENDENTE', 'CONFIRMADO', 'EM_ANDAMENTO')
           AND inicio < ($2::date + INTERVAL '1 day')
           AND fim > $2::date
         ORDER BY inicio ASC`,
        [barbeiro_id, data]
      )
    ]);

    return res.json({
      data,
      dia_semana: diaSemana,
      expediente: expediente.rows,
      bloqueios: bloqueios.rows,
      ocupados: agendamentos.rows
    });
  } catch {
    return res.status(500).json({ erro: 'Erro ao consultar disponibilidade.' });
  }
}

export async function criarAgendamento(req, res) {
  const { barbeiro_id, inicio, servicos_ids, observacoes, cliente_id } = req.body;
  const clienteFinal = req.usuario.perfil === 'ADMINISTRADOR' && cliente_id ? cliente_id : req.usuario.id;

  if (!barbeiro_id || !inicio || !Array.isArray(servicos_ids) || servicos_ids.length === 0) {
    return res.status(400).json({ erro: 'Informe barbeiro_id, inicio e ao menos um serviço.' });
  }

  const dataInicio = new Date(inicio);
  if (Number.isNaN(dataInicio.getTime())) {
    return res.status(400).json({ erro: 'Data de início inválida.' });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const servicosRes = await client.query(
      `SELECT id, nome, preco, duracao_minutos
       FROM servicos
       WHERE id = ANY($1::uuid[]) AND ativo = TRUE`,
      [servicos_ids]
    );

    if (servicosRes.rows.length !== servicos_ids.length) {
      await client.query('ROLLBACK');
      return res.status(400).json({ erro: 'Um ou mais serviços são inválidos ou estão inativos.' });
    }

    const duracaoTotal = servicosRes.rows.reduce((acc, s) => acc + s.duracao_minutos, 0);
    const dataFim = new Date(dataInicio.getTime() + duracaoTotal * 60 * 1000);

    const bloqueioRes = await client.query(
      `SELECT id FROM bloqueios_agenda
       WHERE barbeiro_id = $1
         AND tstzrange(inicio, fim, '[)') && tstzrange($2::timestamptz, $3::timestamptz, '[)')`,
      [barbeiro_id, dataInicio.toISOString(), dataFim.toISOString()]
    );

    if (bloqueioRes.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ erro: 'Horário bloqueado na agenda do barbeiro.' });
    }

    const agendamentoRes = await client.query(
      `INSERT INTO agendamentos (cliente_id, barbeiro_id, inicio, fim, observacoes)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [clienteFinal, barbeiro_id, dataInicio.toISOString(), dataFim.toISOString(), observacoes || null]
    );

    const agendamento = agendamentoRes.rows[0];
    const itensInseridos = [];

    for (const servico of servicosRes.rows) {
      const itemRes = await client.query(
        `INSERT INTO agendamento_servicos (agendamento_id, servico_id, nome_servico, preco_contratado, duracao_contratada)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [agendamento.id, servico.id, servico.nome, servico.preco, servico.duracao_minutos]
      );
      itensInseridos.push(itemRes.rows[0]);
    }

    const [barbeiroUserRes, clienteUserRes] = await Promise.all([
      client.query(`SELECT usuario_id FROM barbeiros WHERE id = $1`, [barbeiro_id]),
      client.query(`SELECT nome FROM usuarios WHERE id = $1`, [clienteFinal])
    ]);

    const nomeCliente = clienteUserRes.rows[0]?.nome || 'Um cliente';
    const dataFormatada = dataInicio.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const nomesServicos = servicosRes.rows.map((s) => s.nome).join(', ');
    const mensagemNotificacao = `${nomeCliente} agendou ${nomesServicos} para ${dataFormatada}.`;
    const barbeiroUsuarioId = barbeiroUserRes.rows[0]?.usuario_id;

    if (barbeiroUsuarioId) {
      await client.query(
        `INSERT INTO notificacoes (usuario_id, titulo, mensagem, tipo)
         VALUES ($1, $2, $3, 'NOVO_AGENDAMENTO')`,
        [barbeiroUsuarioId, 'Novo agendamento', mensagemNotificacao]
      );
    }

    await client.query('COMMIT');

    if (barbeiroUsuarioId) {
      enviarPushParaUsuario(barbeiroUsuarioId, 'Novo agendamento', mensagemNotificacao, {
        tipo: 'NOVO_AGENDAMENTO',
        agendamento_id: agendamento.id
      });
    }

    return res.status(201).json({ ...agendamento, servicos: itensInseridos });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23P01') {
      return res.status(409).json({ erro: 'Conflito de horário: este barbeiro já possui agendamento nesse período.' });
    }
    return res.status(500).json({ erro: 'Erro ao criar agendamento.' });
  } finally {
    client.release();
  }
}

export async function listarAgendamentos(req, res) {
  const { status, data_inicio, data_fim } = req.query;
  const filtros = [];
  const valores = [];

  try {
    if (req.usuario.perfil === 'CLIENTE') {
      valores.push(req.usuario.id);
      filtros.push(`a.cliente_id = $${valores.length}`);
    } else if (req.usuario.perfil === 'BARBEIRO') {
      valores.push(req.usuario.id);
      filtros.push(`b.usuario_id = $${valores.length}`);
    }

    if (status) {
      valores.push(status.toUpperCase());
      filtros.push(`a.status = $${valores.length}`);
    }

    if (data_inicio) {
      valores.push(data_inicio);
      filtros.push(`a.inicio >= $${valores.length}::timestamptz`);
    }

    if (data_fim) {
      valores.push(data_fim);
      filtros.push(`a.fim <= $${valores.length}::timestamptz`);
    }

    const where = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';

    const { rows } = await pool.query(
      `SELECT a.*,
              c.nome AS cliente_nome,
              ub.nome AS barbeiro_nome,
              COALESCE(
                json_agg(
                  json_build_object(
                    'id', s.id,
                    'servico_id', s.servico_id,
                    'nome_servico', s.nome_servico,
                    'preco_contratado', s.preco_contratado,
                    'duracao_contratada', s.duracao_contratada
                  )
                ) FILTER (WHERE s.id IS NOT NULL),
                '[]'
              ) AS servicos
       FROM agendamentos a
       INNER JOIN usuarios c ON c.id = a.cliente_id
       INNER JOIN barbeiros b ON b.id = a.barbeiro_id
       INNER JOIN usuarios ub ON ub.id = b.usuario_id
       LEFT JOIN agendamento_servicos s ON s.agendamento_id = a.id
       ${where}
       GROUP BY a.id, c.nome, ub.nome
       ORDER BY a.inicio DESC`,
      valores
    );

    return res.json(rows);
  } catch {
    return res.status(500).json({ erro: 'Erro ao listar agendamentos.' });
  }
}

export async function buscarAgendamentoPorId(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT a.*, c.nome AS cliente_nome, ub.nome AS barbeiro_nome, b.usuario_id AS barbeiro_usuario_id
       FROM agendamentos a
       INNER JOIN usuarios c ON c.id = a.cliente_id
       INNER JOIN barbeiros b ON b.id = a.barbeiro_id
       INNER JOIN usuarios ub ON ub.id = b.usuario_id
       WHERE a.id = $1`,
      [req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Agendamento não encontrado.' });
    }

    const agendamento = rows[0];
    const permitido =
      req.usuario.perfil === 'ADMINISTRADOR' ||
      agendamento.cliente_id === req.usuario.id ||
      agendamento.barbeiro_usuario_id === req.usuario.id;

    if (!permitido) {
      return res.status(403).json({ erro: 'Acesso negado.' });
    }

    const servicosRes = await pool.query(
      `SELECT * FROM agendamento_servicos WHERE agendamento_id = $1`,
      [agendamento.id]
    );

    return res.json({ ...agendamento, servicos: servicosRes.rows });
  } catch {
    return res.status(500).json({ erro: 'Erro ao buscar agendamento.' });
  }
}

export async function atualizarStatusAgendamento(req, res) {
  const { status, observacoes } = req.body;
  const statusValidos = ['PENDENTE', 'CONFIRMADO', 'EM_ANDAMENTO', 'CONCLUIDO', 'CANCELADO', 'NAO_COMPARECEU'];

  if (!status || !statusValidos.includes(status)) {
    return res.status(400).json({ erro: 'Status inválido.' });
  }

  try {
    const busca = await pool.query(
      `SELECT a.id, a.cliente_id, a.inicio, c.nome AS cliente_nome, b.usuario_id AS barbeiro_usuario_id
       FROM agendamentos a
       INNER JOIN usuarios c ON c.id = a.cliente_id
       INNER JOIN barbeiros b ON b.id = a.barbeiro_id
       WHERE a.id = $1`,
      [req.params.id]
    );

    if (busca.rows.length === 0) {
      return res.status(404).json({ erro: 'Agendamento não encontrado.' });
    }

    const ag = busca.rows[0];

    if (req.usuario.perfil === 'CLIENTE') {
      if (ag.cliente_id !== req.usuario.id || status !== 'CANCELADO') {
        return res.status(403).json({ erro: 'Clientes só podem cancelar seus próprios agendamentos.' });
      }
    }

    if (req.usuario.perfil === 'BARBEIRO' && ag.barbeiro_usuario_id !== req.usuario.id) {
      return res.status(403).json({ erro: 'Você só pode atualizar seus próprios agendamentos.' });
    }

    const { rows } = await pool.query(
      `UPDATE agendamentos
       SET status = $1,
           observacoes = COALESCE($2, observacoes)
       WHERE id = $3
       RETURNING *`,
      [status, observacoes ?? null, req.params.id]
    );

    const dataFormatada = new Date(ag.inicio).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });

    if (status === 'CANCELADO' && req.usuario.id !== ag.barbeiro_usuario_id) {
      const msgBarbeiro = `${ag.cliente_nome} cancelou o agendamento de ${dataFormatada}.`;
      await pool.query(
        `INSERT INTO notificacoes (usuario_id, titulo, mensagem, tipo)
         VALUES ($1, $2, $3, 'AGENDAMENTO_CANCELADO')`,
        [ag.barbeiro_usuario_id, 'Agendamento cancelado', msgBarbeiro]
      );
      enviarPushParaUsuario(ag.barbeiro_usuario_id, 'Agendamento cancelado', msgBarbeiro, {
        tipo: 'AGENDAMENTO_CANCELADO',
        agendamento_id: ag.id
      });
    }

    if (req.usuario.id !== ag.cliente_id) {
      const msgCliente = `Seu agendamento de ${dataFormatada} agora está: ${status}.`;
      await pool.query(
        `INSERT INTO notificacoes (usuario_id, titulo, mensagem, tipo)
         VALUES ($1, $2, $3, 'STATUS_AGENDAMENTO')`,
        [ag.cliente_id, 'Status do agendamento atualizado', msgCliente]
      );
      enviarPushParaUsuario(ag.cliente_id, 'Status do agendamento atualizado', msgCliente, {
        tipo: 'STATUS_AGENDAMENTO',
        agendamento_id: ag.id,
        status
      });
    }

    return res.json(rows[0]);
  } catch (err) {
    if (err.code === '23P01') {
      return res.status(409).json({ erro: 'Não é possível reativar este horário devido a conflito na agenda.' });
    }
    return res.status(500).json({ erro: 'Erro ao atualizar status do agendamento.' });
  }
}