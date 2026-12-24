import crypto from 'crypto';
import multer from 'multer';

const TIPOS_PERMITIDOS = ['image/jpeg', 'image/png', 'image/webp'];

export const uploadFoto = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!TIPOS_PERMITIDOS.includes(file.mimetype)) {
      const erro = new Error('Formato de imagem inválido. Envie JPG, PNG ou WEBP.');
      erro.code = 'ERRO_UPLOAD_TIPO';
      return cb(erro, false);
    }
    return cb(null, true);
  }
});

export function gerarUrlFoto(req, recurso, id, temFoto, versao = null) {
  if (!temFoto) {
    return null;
  }

  const baseUrl = `${req.protocol}://${req.get('host')}/api/${recurso}/${id}/foto`;

  if (!versao) {
    return baseUrl;
  }

  const timestamp = new Date(versao).getTime();
  return Number.isNaN(timestamp) ? baseUrl : `${baseUrl}?v=${timestamp}`;
}

export function enviarImagemDoBanco(res, dados, mime) {
  const etag = `"${crypto.createHash('md5').update(dados).digest('hex')}"`;
  const possuiVersao = Boolean(res.req?.query?.v);

  res.set('Content-Type', mime || 'image/jpeg');
  res.set('ETag', etag);
  res.set(
    'Cache-Control',
    possuiVersao ? 'public, max-age=86400' : 'public, max-age=300, must-revalidate'
  );

  if (res.req?.headers?.['if-none-match'] === etag) {
    return res.status(304).end();
  }

  return res.send(dados);
}