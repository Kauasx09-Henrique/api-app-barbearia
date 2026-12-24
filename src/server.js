import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import multer from 'multer';
import routes from './routes/index.js';
import { pool } from './config/database.js';
import { registrarLogs } from './middlewares/auditLogger.js';

dotenv.config();

const app = express();

app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(registrarLogs);

const limiterGeral = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_MAX || 800),
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) =>
    req.path === '/health' ||
    (req.method === 'GET' && /^\/api\/(usuarios|barbeiros|servicos)\/[^/]+\/foto$/.test(req.path)),
  message: { erro: 'Muitas requisições deste IP. Tente novamente em instantes.' }
});

app.use(limiterGeral);

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.json({ status: 'ok' });
  } catch {
    return res.status(500).json({ status: 'erro_banco' });
  }
});

app.use('/api', routes);

app.use((req, res) => {
  return res.status(404).json({ erro: 'Rota não encontrada.' });
});

app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ erro: 'A imagem deve ter no máximo 2 MB.' });
    }
    return res.status(400).json({ erro: 'Erro no envio da imagem.' });
  }
  if (err?.code === 'ERRO_UPLOAD_TIPO') {
    return res.status(400).json({ erro: err.message });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ erro: 'JSON inválido no corpo da requisição.' });
  }
  return res.status(500).json({ erro: 'Erro interno do servidor.' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Sales Barbearia API rodando na porta ${PORT}`);
});