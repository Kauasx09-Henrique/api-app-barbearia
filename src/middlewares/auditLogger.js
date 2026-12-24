import { pool } from '../config/database.js';

const CAMPOS_SENSIVEIS = new Set([
  'senha',
  'senha_atual',
  'nova_senha',
  'senha_hash',
  'password',
  'token',
  'id_token',
  'refresh_token',
  'authorization',
  'foto_dados'
]);

const VERBOS_ACAO = {
  POST: 'CRIAR',
  PUT: 'ATUALIZAR',
  PATCH: 'ALTERAR',
  DELETE: 'REMOVER',
  GET: 'CONSULTAR'
};

const REGEX_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REGEX_NUMERO = /^\d+$/;

function sanitizarValor(valor, profundidade = 0) {
  if (valor === null || valor === undefined) {
    return valor;
  }

  if (profundidade > 4) {
    return '[OBJETO_PROFUNDO]';
  }

  if (Buffer.isBuffer(valor)) {
    return `[BUFFER:${valor.length}B]`;
  }

  if (typeof valor === 'string') {
    return valor.length > 500 ? `${valor.slice(0, 500)}...` : valor;
  }

  if (typeof valor !== 'object') {
    return valor;
  }

  if (Array.isArray(valor)) {
    return valor.slice(0, 50).map((item) => sanitizarValor(item, profundidade + 1));
  }

  const resultado = {};
  for (const [chave, val] of Object.entries(valor)) {
    if (CAMPOS_SENSIVEIS.has(chave.toLowerCase())) {
      resultado[chave] = '[OCULTO]';
    } else {
      resultado[chave] = sanitizarValor(val, profundidade + 1);
    }
  }
  return resultado;
}

function normalizarIdentificador(texto) {
  return String(texto || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function extrairContextoRota(metodo, urlOriginal) {
  const caminhoLimpo = (urlOriginal || '/').split('?')[0];
  const segmentosBrutos = caminhoLimpo.split('/').filter(Boolean);
  const segmentos = segmentosBrutos[0] === 'api' ? segmentosBrutos.slice(1) : segmentosBrutos;

  const entidade = segmentos[0] || 'sistema';
  const entidadeId = segmentos.find((seg) => REGEX_UUID.test(seg) || REGEX_NUMERO.test(seg)) || null;
  const subacao = segmentos
    .slice(1)
    .find((seg) => !REGEX_UUID.test(seg) && !REGEX_NUMERO.test(seg));

  let acao;
  if (entidade === 'auth' && subacao) {
    acao = `AUTH_${normalizarIdentificador(subacao)}`;
  } else {
    const verbo = VERBOS_ACAO[metodo] || normalizarIdentificador(metodo);
    const entidadeNorm = normalizarIdentificador(entidade);
    acao = subacao
      ? `${verbo}_${entidadeNorm}_${normalizarIdentificador(subacao)}`
      : `${verbo}_${entidadeNorm}`;
  }

  return {
    rota: caminhoLimpo,
    entidade,
    entidadeId,
    acao
  };
}

function obterIpCliente(req) {
  const encaminhado = req.headers['x-forwarded-for'];
  if (typeof encaminhado === 'string' && encaminhado.length > 0) {
    return encaminhado.split(',')[0].trim().slice(0, 64);
  }
  return String(req.ip || req.socket?.remoteAddress || '').slice(0, 64);
}

function montarDetalhes(req) {
  const detalhes = {};

  if (req.query && Object.keys(req.query).length > 0) {
    detalhes.query = sanitizarValor(req.query);
  }

  if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
    detalhes.body = sanitizarValor(req.body);
  }

  if (req.file) {
    detalhes.arquivo = {
      campo: req.file.fieldname,
      tipo: req.file.mimetype,
      tamanho_bytes: req.file.size
    };
  }

  return Object.keys(detalhes).length > 0 ? detalhes : null;
}

export function registrarLogs(req, res, next) {
  const caminho = (req.originalUrl || req.url || '').split('?')[0];

  if (caminho === '/health') {
    return next();
  }

  const inicio = process.hrtime.bigint();

  res.on('finish', () => {
    const duracaoMs = Math.max(0, Math.round(Number(process.hrtime.bigint() - inicio) / 1e6));
    const status = res.statusCode;
    const nivel = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';
    const ip = obterIpCliente(req);
    const userAgent = String(req.headers['user-agent'] || '').slice(0, 300) || null;
    const usuarioId = req.usuario?.id || null;
    const perfil = req.usuario?.perfil || null;
    const contexto = extrairContextoRota(req.method, req.originalUrl || req.url);

    const linhaServidor = JSON.stringify({
      timestamp: new Date().toISOString(),
      nivel,
      acao: contexto.acao,
      metodo: req.method,
      rota: contexto.rota,
      status,
      duracao_ms: duracaoMs,
      usuario_id: usuarioId,
      perfil,
      ip
    });

    if (nivel === 'error') {
      console.error(linhaServidor);
    } else {
      console.log(linhaServidor);
    }

    const ehRotaApi = contexto.rota.startsWith('/api');
    const ehMutacao = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
    const ehEventoSegurancaOuErro = status === 401 || status === 403 || status === 429 || status >= 500;

    if (!ehRotaApi || (!ehMutacao && !ehEventoSegurancaOuErro)) {
      return;
    }

    const detalhes = montarDetalhes(req);

    pool
      .query(
        `INSERT INTO logs_auditoria (
           usuario_id, perfil, acao, entidade, entidade_id,
           metodo, rota, status_http, duracao_ms, ip, user_agent, detalhes
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          usuarioId,
          perfil,
          contexto.acao,
          contexto.entidade,
          contexto.entidadeId,
          req.method,
          contexto.rota,
          status,
          duracaoMs,
          ip,
          userAgent,
          detalhes ? JSON.stringify(detalhes) : null
        ]
      )
      .catch((err) => {
        console.error(
          JSON.stringify({
            timestamp: new Date().toISOString(),
            nivel: 'error',
            acao: 'ERRO_GRAVAR_LOG_BANCO',
            mensagem: err.message
          })
        );
      });
  });

  return next();
}