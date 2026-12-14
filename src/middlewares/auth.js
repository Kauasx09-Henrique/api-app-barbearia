import jwt from 'jsonwebtoken';
import { pool } from '../config/database.js';

export async function autenticar(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ erro: 'Token de autenticação não informado.' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const { rows } = await pool.query(
      `SELECT u.id, u.nome, u.email, u.ativo, u.perfil_id, p.nome AS perfil
       FROM usuarios u
       INNER JOIN perfis p ON p.id = u.perfil_id
       WHERE u.id = $1`,
      [decoded.sub]
    );

    if (rows.length === 0 || !rows[0].ativo) {
      return res.status(401).json({ erro: 'Usuário inválido ou inativo.' });
    }

    req.usuario = rows[0];
    return next();
  } catch {
    return res.status(401).json({ erro: 'Token inválido ou expirado.' });
  }
}

export function autorizar(...perfisPermitidos) {
  return (req, res, next) => {
    if (!req.usuario || !perfisPermitidos.includes(req.usuario.perfil)) {
      return res.status(403).json({ erro: 'Acesso negado para este perfil.' });
    }
    return next();
  };
}