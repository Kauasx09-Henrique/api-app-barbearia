const MAX_TENTATIVAS = 3;
const BLOQUEIO_MS = 5 * 60 * 1000;
const tentativasMap = new Map();

function gerarChave(email, ip) {
  return `${String(email || '').trim().toLowerCase()}::${ip}`;
}

export function verificarBloqueioLogin(req, res, next) {
  const chave = gerarChave(req.body?.email, req.ip);
  const registro = tentativasMap.get(chave);

  if (registro && registro.bloqueadoAte) {
    const agora = Date.now();
    if (agora < registro.bloqueadoAte) {
      const segundosRestantes = Math.ceil((registro.bloqueadoAte - agora) / 1000);
      return res.status(429).json({
        erro: 'Muitas tentativas de login. Aguarde 5 minutos para tentar novamente.',
        segundos_restantes: segundosRestantes
      });
    }
    tentativasMap.delete(chave);
  }

  req.loginChave = chave;
  return next();
}

export function registrarFalhaLogin(chave) {
  const atual = tentativasMap.get(chave) || { falhas: 0, bloqueadoAte: null };
  const falhas = atual.falhas + 1;

  if (falhas >= MAX_TENTATIVAS) {
    const bloqueadoAte = Date.now() + BLOQUEIO_MS;
    tentativasMap.set(chave, { falhas, bloqueadoAte });
    return { bloqueado: true, tentativasRestantes: 0, segundosRestantes: BLOQUEIO_MS / 1000 };
  }

  tentativasMap.set(chave, { falhas, bloqueadoAte: null });
  return { bloqueado: false, tentativasRestantes: MAX_TENTATIVAS - falhas, segundosRestantes: 0 };
}

export function limparTentativasLogin(chave) {
  tentativasMap.delete(chave);
}

setInterval(() => {
  const agora = Date.now();
  for (const [chave, registro] of tentativasMap.entries()) {
    if (registro.bloqueadoAte && agora >= registro.bloqueadoAte) {
      tentativasMap.delete(chave);
    }
  }
}, 60 * 1000).unref();