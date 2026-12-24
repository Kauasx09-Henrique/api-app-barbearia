import { pool } from '../config/database.js';
import { gerarUrlFoto, enviarImagemDoBanco } from '../middlewares/upload.js';

function formatarBarbeiro(req, row) {
  const { tem_foto, foto_versao, ...dados } = row;
  return {
    ...dados,
    foto_url: gerarUrlFoto(
      req,
      'barbeiros',
      row.id,
      tem_foto,
      foto_versao || row.atualizado_em || row.criado_em
    )
  };
}

export async function listarBarbeiros(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT b.id, b.usuario_id, u.nome, u.email, u.telefone, u.ativo,
              (b.foto_dados IS NOT NULL OR u.foto_dados IS NOT NULL) AS tem_foto,
              CASE WHEN b.foto_dados IS NOT NULL THEN b.atualizado_em ELSE u.atualizado_em END AS foto_versao,
              b.especialidade, b.descricao, b.criado_em, b.atualizado_em,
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
    return res.json(rows.map((row) => formatarBarbeiro(req, row)));
  } catch {
    return res.status(500).json({ erro: 'Erro ao listar barbeiros.' });
  }
}

export async function buscarBarbeiroPorId(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT b.id, b.usuario_id, u.nome, u.email, u.telefone, u.ativo,
              (b.foto_dados IS NOT NULL OR u.foto_dados IS NOT NULL) AS tem_foto,
              CASE WHEN b.foto_dados IS NOT NULL THEN b.atualizado_em ELSE u.atualizado_em END AS foto_versao,
              b.especialidade, b.descricao, b.criado_em, b.atualizado_em
       FROM barbeiros b
       INNER JOIN usuarios u ON u.id = b.usuario_id
       WHERE b.id = $1`,
      [req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: 'Barbeiro não encontrado.' });
    }

    return res.json(formatarBarbeiro(req, rows[0]));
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
    const fotoDados = req.file ? req.file.buffer : null;
    const fotoMime = req.file ? req.file.mimetype : null;

    const { rows } = await pool.query(
      `INSERT INTO barbeiros (usuario_id, especialidade, descricao, foto_dados, foto_mime)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, usuario_id, especialidade, descricao, criado_em, atualizado_em, (foto_dados IS NOT NULL) AS tem_foto`,
      [usuario_id, especialidade || null, descricao || null, fotoDados, fotoMime]
    );
    return res.status(201).json(formatarBarbeiro(req, rows[0]));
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
    const atual = await pool.query(`SELECT usuario_id FROM barbeiros WHERE id = $1`, [req.params.id]);

    if (atual.rows.length === 0) {
      return res.status(404).json({ erro: 'Barbeiro não encontrado.' });
    }

    if (req.usuario.perfil === 'BARBEIRO' && atual.rows[0].usuario_id !== req.usuario.id) {
      return res.status(403).json({ erro: 'Você só pode editar o seu próprio perfil de barbeiro.' });
    }

    const fotoDados = req.file ? req.file.buffer : null;
    const fotoMime = req.file ? req.file.mimetype : null;

    const { rows } = await pool.query(
      `UPDATE barbeiros
       SET especialidade = COALESCE($1, especialidade),
           descricao = COALESCE($2, descricao),
           foto_dados = COALESCE($3::bytea, foto_dados),
           foto_mime = COALESCE($4::varchar, foto_mime),
           atualizado_em = NOW()
       WHERE id = $5
       RETURNING id, usuario_id, especialidade, descricao, criado_em, atualizado_em, (foto_dados IS NOT NULL) AS tem_foto`,
      [especialidade ?? null, descricao ?? null, fotoDados, fotoMime, req.params.id]
    );

    return res.json(formatarBarbeiro(req, rows[0]));
  } catch {
    return res.status(500).json({ erro: 'Erro ao atualizar barbeiro.' });
  }
}

export async function atualizarFotoBarbeiro(req, res) {
  if (!req.file) {
    return res.status(400).json({ erro: 'Envie o arquivo de imagem no campo "foto".' });
  }

  try {
    const atual = await pool.query(`SELECT usuario_id FROM barbeiros WHERE id = $1`, [req.params.id]);

    if (atual.rows.length === 0) {
      return res.status(404).json({ erro: 'Barbeiro não encontrado.' });
    }

    if (req.usuario.perfil === 'BARBEIRO' && atual.rows[0].usuario_id !== req.usuario.id) {
      return res.status(403).json({ erro: 'Você só pode alterar a foto do seu próprio perfil.' });
    }

    const { rows } = await pool.query(
      `UPDATE barbeiros
       SET foto_dados = $1,
           foto_mime = $2,
           atualizado_em = NOW()
       WHERE id = $3
       RETURNING id, usuario_id, especialidade, descricao, criado_em, atualizado_em, (foto_dados IS NOT NULL) AS tem_foto`,
      [req.file.buffer, req.file.mimetype, req.params.id]
    );

    return res.json(formatarBarbeiro(req, rows[0]));
  } catch {
    return res.status(500).json({ erro: 'Erro ao atualizar foto do barbeiro.' });
  }
}

export async function obterFotoBarbeiro(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT COALESCE(b.foto_dados, u.foto_dados) AS foto_dados,
              COALESCE(b.foto_mime, u.foto_mime) AS foto_mime
       FROM barbeiros b
       INNER JOIN usuarios u ON u.id = b.usuario_id
       WHERE b.id = $1 AND u.ativo = TRUE`,
      [req.params.id]
    );

    if (rows.length === 0 || !rows[0].foto_dados) {
      return res.status(404).json({ erro: 'Foto do barbeiro não encontrada.' });
    }

    return enviarImagemDoBanco(res, rows[0].foto_dados, rows[0].foto_mime);
  } catch {
    return res.status(500).json({ erro: 'Erro ao carregar foto do barbeiro.' });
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