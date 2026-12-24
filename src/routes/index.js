import { Router } from 'express';
import { autenticar, autorizar } from '../middlewares/auth.js';
import { verificarBloqueioLogin } from '../middlewares/loginThrottle.js';
import { uploadFoto } from '../middlewares/upload.js';
import * as auth from '../controllers/authController.js';
import * as usuarios from '../controllers/usuariosController.js';
import * as barbeiros from '../controllers/barbeirosController.js';
import * as servicos from '../controllers/servicosController.js';
import * as horarios from '../controllers/horariosController.js';
import * as agendamentos from '../controllers/agendamentosController.js';
import * as pagamentos from '../controllers/pagamentosController.js';
import * as avaliacoes from '../controllers/avaliacoesController.js';
import * as notificacoes from '../controllers/notificacoesController.js';
import * as logs from '../controllers/logsController.js';

const router = Router();

router.post('/auth/registrar', uploadFoto.single('foto'), auth.registrar);
router.post('/auth/login', verificarBloqueioLogin, auth.login);
router.post('/auth/esqueci-senha', auth.esqueciSenha);
router.post('/auth/redefinir-senha', auth.redefinirSenha);
router.get('/auth/me', autenticar, auth.me);
router.put('/auth/alterar-senha', autenticar, auth.alterarSenha);
router.delete('/auth/conta', autenticar, auth.excluirConta);
router.post('/auth/registrar', uploadFoto.single('foto'), auth.registrar);
router.post('/auth/login', verificarBloqueioLogin, auth.login);
router.post('/auth/google', auth.loginGoogle);
router.post('/auth/esqueci-senha', auth.esqueciSenha);

router.get('/usuarios', autenticar, autorizar('ADMINISTRADOR'), usuarios.listarUsuarios);
router.post('/usuarios', autenticar, autorizar('ADMINISTRADOR'), uploadFoto.single('foto'), usuarios.criarUsuarioInterno);
router.get('/usuarios/:id/foto', usuarios.obterFotoUsuario);
router.get('/usuarios/:id', autenticar, usuarios.buscarUsuarioPorId);
router.put('/usuarios/:id', autenticar, uploadFoto.single('foto'), usuarios.atualizarUsuario);
router.patch('/usuarios/:id/foto', autenticar, uploadFoto.single('foto'), usuarios.atualizarFotoUsuario);
router.patch('/usuarios/:id/status', autenticar, autorizar('ADMINISTRADOR'), usuarios.alterarStatusUsuario);

router.get('/barbeiros', barbeiros.listarBarbeiros);
router.get('/barbeiros/:id/foto', barbeiros.obterFotoBarbeiro);
router.get('/barbeiros/:id', barbeiros.buscarBarbeiroPorId);
router.post('/barbeiros', autenticar, autorizar('ADMINISTRADOR'), uploadFoto.single('foto'), barbeiros.criarBarbeiro);
router.put('/barbeiros/:id', autenticar, autorizar('ADMINISTRADOR', 'BARBEIRO'), uploadFoto.single('foto'), barbeiros.atualizarBarbeiro);
router.patch('/barbeiros/:id/foto', autenticar, autorizar('ADMINISTRADOR', 'BARBEIRO'), uploadFoto.single('foto'), barbeiros.atualizarFotoBarbeiro);
router.delete('/barbeiros/:id', autenticar, autorizar('ADMINISTRADOR'), barbeiros.removerBarbeiro);

router.get('/servicos', servicos.listarServicos);
router.get('/servicos/:id/foto', servicos.obterFotoServico);
router.get('/servicos/:id', servicos.buscarServicoPorId);
router.post('/servicos', autenticar, autorizar('ADMINISTRADOR'), uploadFoto.single('foto'), servicos.criarServico);
router.put('/servicos/:id', autenticar, autorizar('ADMINISTRADOR'), uploadFoto.single('foto'), servicos.atualizarServico);
router.patch('/servicos/:id/foto', autenticar, autorizar('ADMINISTRADOR'), uploadFoto.single('foto'), servicos.atualizarFotoServico);
router.delete('/servicos/:id', autenticar, autorizar('ADMINISTRADOR'), servicos.removerServico);

router.get('/horarios-funcionamento', horarios.listarFuncionamento);
router.post('/horarios-funcionamento', autenticar, autorizar('ADMINISTRADOR'), horarios.criarFuncionamento);
router.put('/horarios-funcionamento/:id', autenticar, autorizar('ADMINISTRADOR'), horarios.atualizarFuncionamento);
router.delete('/horarios-funcionamento/:id', autenticar, autorizar('ADMINISTRADOR'), horarios.removerFuncionamento);

router.get('/horarios-barbeiros/:barbeiroId', horarios.listarHorariosBarbeiro);
router.post('/horarios-barbeiros', autenticar, autorizar('ADMINISTRADOR', 'BARBEIRO'), horarios.criarHorarioBarbeiro);
router.put('/horarios-barbeiros/:id', autenticar, autorizar('ADMINISTRADOR', 'BARBEIRO'), horarios.atualizarHorarioBarbeiro);
router.delete('/horarios-barbeiros/:id', autenticar, autorizar('ADMINISTRADOR', 'BARBEIRO'), horarios.removerHorarioBarbeiro);

router.get('/bloqueios', autenticar, horarios.listarBloqueios);
router.post('/bloqueios', autenticar, autorizar('ADMINISTRADOR', 'BARBEIRO'), horarios.criarBloqueio);
router.delete('/bloqueios/:id', autenticar, autorizar('ADMINISTRADOR', 'BARBEIRO'), horarios.removerBloqueio);

router.get('/agendamentos/disponibilidade', agendamentos.consultarDisponibilidade);
router.post('/agendamentos', autenticar, agendamentos.criarAgendamento);
router.get('/agendamentos', autenticar, agendamentos.listarAgendamentos);
router.get('/agendamentos/:id', autenticar, agendamentos.buscarAgendamentoPorId);
router.patch('/agendamentos/:id/status', autenticar, agendamentos.atualizarStatusAgendamento);

router.get('/pagamentos', autenticar, autorizar('ADMINISTRADOR', 'BARBEIRO'), pagamentos.listarPagamentos);
router.post('/pagamentos', autenticar, autorizar('ADMINISTRADOR', 'BARBEIRO'), pagamentos.criarPagamento);
router.patch('/pagamentos/:id/status', autenticar, autorizar('ADMINISTRADOR', 'BARBEIRO'), pagamentos.atualizarStatusPagamento);

router.post('/avaliacoes', autenticar, autorizar('CLIENTE'), avaliacoes.criarAvaliacao);
router.get('/barbeiros/:barbeiroId/avaliacoes', avaliacoes.listarAvaliacoesBarbeiro);

router.get('/notificacoes', autenticar, notificacoes.listarNotificacoes);
router.post('/notificacoes/dispositivo', autenticar, notificacoes.registrarDispositivoPush);
router.delete('/notificacoes/dispositivo', autenticar, notificacoes.removerDispositivoPush);
router.patch('/notificacoes/ler-todas', autenticar, notificacoes.marcarTodasLidas);
router.patch('/notificacoes/:id/ler', autenticar, notificacoes.marcarNotificacaoLida);
router.delete('/notificacoes/:id', autenticar, notificacoes.removerNotificacao);

router.get('/logs', autenticar, autorizar('ADMINISTRADOR'), logs.listarLogs);
router.delete('/logs/antigos', autenticar, autorizar('ADMINISTRADOR'), logs.limparLogsAntigos);

export default router;