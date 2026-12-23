import { pool } from '../config/database.js';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const TOKEN_REGEX = /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/;

export async function enviarPushParaUsuario(usuarioId, titulo, mensagem, dados = {}) {
  try {
    const { rows } = await pool.query(
      `SELECT token FROM dispositivos_push WHERE usuario_id = $1`,
      [usuarioId]
    );

    const tokensValidos = rows
      .map((row) => row.token)
      .filter((token) => TOKEN_REGEX.test(token));

    if (tokensValidos.length === 0) {
      return;
    }

    const payloads = tokensValidos.map((token) => ({
      to: token,
      sound: 'default',
      priority: 'high',
      title: titulo,
      body: mensagem,
      data: dados
    }));

    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-encoding': 'gzip, deflate',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payloads)
    });

    if (!response.ok) {
      return;
    }

    const resultado = await response.json();
    const tickets = Array.isArray(resultado.data) ? resultado.data : [];

    for (let i = 0; i < tickets.length; i += 1) {
      if (tickets[i]?.details?.error === 'DeviceNotRegistered') {
        await pool.query(`DELETE FROM dispositivos_push WHERE token = $1`, [tokensValidos[i]]);
      }
    }
  } catch {
    return;
  }
}