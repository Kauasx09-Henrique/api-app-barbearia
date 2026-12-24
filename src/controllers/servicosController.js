import { pool } from '../config/database.js';
import { gerarUrlFoto, enviarImagemDoBanco } from '../middlewares/upload.js';

function formatarServico(req, row) {
  const { tem_foto, ...dados } = row;
  return {
    ...dados,
    foto_url: gerarUrlFoto(req, 'servicos', row.id, tem_foto, row.atualizado_em || row.criado_em)
  };
}

export async function listarServicos(req, res) {
  const incluirInativos = req.query.todos === 'true';

  try {
    const query = incluirInativos
      ? `SELECT id, nome, descricao, preco, duracao_minutos, ativo, criado_em, atualizado_em,
                (foto_dados IS NOT NULL) AS tem_foto
         FROM servicos
         ORDER BY nome ASC`
      : `SELECT id, nome, descricao, preco, duracao_minutos, ativo, criado_em, atualizado_em,
                (foto_dados IS NOT NULL) AS tem_foto
         FROM servicos
         WHERE ativo = TRUE
         ORDER BY nome ASC`;

    const { rows } = await pool.query(query);
    return res.json(rows.map((row) => formatarServico(req, row)));
  } catch {
    return res.status(500).json({ erro: 'Erro ao listar serviços.' });
  }
}

export async function buscarServicoPorId(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT id, nome, descricao, preco, duracao_minutos, ativo, criado_em, atualizado_em,
              (foto_dados IS NOT NULL) AS tem_foto
       FROM servicos
       WHERE id = $1`,
      [req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Serviço não encontrado.' });
    }

    return res.json(formatarServico(req, rows[0]));
  } catch {
    return res.status(500).json({ erro: 'Erro ao buscar serviço.' });
  }
}

export async function criarServico(req, res) {
  const { nome, descricao, preco, duracao_minutos } = req.body;

  if (!nome || preco === undefined || !duracao_minutos) {
    return res.status(400).json({ erro: 'Informe nome, preco e duracao_minutos.' });
  }

  const precoNumero = Number(preco);
  const duracaoNumero = Number(duracao_minutos);

  if (Number.isNaN(precoNumero) || Number.isNaN(duracaoNumero)) {
    return res.status(400).json({ erro: 'Preço e duração devem ser números válidos.' });
  }

  try {
    const fotoDados = req.file ? req.file.buffer : null;
    const fotoMime = req.file ? req.file.mimetype : null;

    const { rows } = await pool.query(
      `INSERT INTO servicos (nome, descricao, preco, duracao_minutos, foto_dados, foto_mime)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, nome, descricao, preco, duracao_minutos, ativo, criado_em, atualizado_em,
                 (foto_dados IS NOT NULL) AS tem_foto`,
      [nome.trim(), descricao || null, precoNumero, duracaoNumero, fotoDados, fotoMime]
    );
    return res.status(201).json(formatarServico(req, rows[0]));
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
    const precoNormalizado = preco !== undefined && preco !== '' ? Number(preco) : null;
    const duracaoNormalizada = duracao_minutos !== undefined && duracao_minutos !== '' ? Number(duracao_minutos) : null;
    let ativoNormalizado = null;

    if (ativo !== undefined && ativo !== '') {
      ativoNormalizado = ativo === true || ativo === 'true';
    }

    const fotoDados = req.file ? req.file.buffer : null;
    const fotoMime = req.file ? req.file.mimetype : null;

    const { rows } = await pool.query(
      `UPDATE servicos
       SET nome = COALESCE($1, nome),
           descricao = COALESCE($2, descricao),
           preco = COALESCE($3, preco),
           duracao_minutos = COALESCE($4, duracao_minutos),
           ativo = COALESCE($5, ativo),
           foto_dados = COALESCE($6::bytea, foto_dados),
           foto_mime = COALESCE($7::varchar, foto_mime),
           atualizado_em = NOW()
       WHERE id = $8
       RETURNING id, nome, descricao, preco, duracao_minutos, ativo, criado_em, atualizado_em,
                 (foto_dados IS NOT NULL) AS tem_foto`,
      [nome ?? null, descricao ?? null, precoNormalizado, duracaoNormalizada, ativoNormalizado, fotoDados, fotoMime, req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Serviço não encontrado.' });
    }

    return res.json(formatarServico(req, rows[0]));
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ erro: 'Já existe um serviço com este nome.' });
    }
    return res.status(500).json({ erro: 'Erro ao atualizar serviço.' });
  }
}

export async function atualizarFotoServico(req, res) {
  if (!req.file) {
    return res.status(400).json({ erro: 'Envie o arquivo de imagem no campo "foto".' });
  }

  try {
    const { rows } = await pool.query(
      `UPDATE servicos
       SET foto_dados = $1,
           foto_mime = $2,
           atualizado_em = NOW()
       WHERE id = $3
       RETURNING id, nome, descricao, preco, duracao_minutos, ativo, criado_em, atualizado_em,
                 (foto_dados IS NOT NULL) AS tem_foto`,
      [req.file.buffer, req.file.mimetype, req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Serviço não encontrado.' });
    }

    return res.json(formatarServico(req, rows[0]));
  } catch {
    return res.status(500).json({ erro: 'Erro ao atualizar foto do serviço.' });
  }
}

export async function obterFotoServico(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT foto_dados, foto_mime FROM servicos WHERE id = $1`,
      [req.params.id]
    );

    if (rows.length === 0 || !rows[0].foto_dados) {
      return res.status(404).json({ erro: 'Foto do serviço não encontrada.' });
    }

    return enviarImagemDoBanco(res, rows[0].foto_dados, rows[0].foto_mime);
  } catch {
    return res.status(500).json({ erro: 'Erro ao carregar foto do serviço.' });
  }
}

export async function removerServico(req, res) {
  try {
    const { rows } = await pool.query(
      `UPDATE servicos
       SET ativo = FALSE,
           atualizado_em = NOW()
       WHERE id = $1
       RETURNING id, nome, descricao, preco, duracao_minutos, ativo, criado_em, atualizado_em,
                 (foto_dados IS NOT NULL) AS tem_foto`,
      [req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Serviço não encontrado.' });
    }

    return res.json({ mensagem: 'Serviço desativado com sucesso.', servico: formatarServico(req, rows[0]) });
  } catch {
    return res.status(500).json({ erro: 'Erro ao desativar serviço.' });
  }
}