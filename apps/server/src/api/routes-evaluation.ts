// Avaliação e sugestões da plataforma (Figma "Index Discovery" · "Avaliação e sugestões · uma pergunta por vez").
//
// ROTAS QUE O BACKEND EXPÕE (prefixo /api/v1):
//   POST /api/v1/platform-evaluations                  recebe as respostas do formulário (corpo: platformEvaluationInput)
//   GET  /api/v1/platform-evaluations/status           diz se o leitor logado já avaliou (para o lembrete parar)
//   POST /api/v1/platform-evaluations/reminder-events  registra lembrete mostrado / aceito / dispensado
// Formulário no site: /avaliacao. Painel do admin para ler as respostas: GET /api/v1/admin/evaluations (routes-staff.ts).
import { evaluationReminderInput, platformEvaluationInput, EVALUATION_SCREENSHOT_MAX_BYTES } from '@jm/contracts';
import { AppError, id, nowIso } from '../lib/util.ts';
import { takeSlot } from '../lib/rate-limits.ts';
import { sniffMime } from '../modules/support.ts';
import type { Ctx } from './app.ts';
import type { FastifyInstance, FastifyRequest } from 'fastify';

export async function evaluationRoutes(app: FastifyInstance, { db, cfg }: Ctx) {
  const who = (req: FastifyRequest) => req.user?.id ?? `ip:${req.ip}`;
  const limit = (req: FastifyRequest, kind: string, max: number) => {
    if (cfg.NODE_ENV !== 'test' && !takeSlot(db, `eval:${kind}:${who(req)}`, max, 3_600_000)) throw new AppError(429, 'rate_limited', 'Muitos envios em pouco tempo. Tente mais tarde.');
  };

  app.post('/platform-evaluations', { bodyLimit: 2 * 1024 * 1024 }, async (req, reply) => {
    limit(req, 'send', 5);
    const b = platformEvaluationInput.parse(req.body);
    let shot: { filename: string; mime: string; data: string } | null = null;
    if (b.q8Screenshot) {
      if (b.q8Problem !== true) throw new AppError(400, 'validation_error', 'O anexo só vale quando há um problema descrito.');
      const buf = Buffer.from(b.q8Screenshot.dataBase64, 'base64');
      if (!buf.length || buf.length > EVALUATION_SCREENSHOT_MAX_BYTES) throw new AppError(413, 'too_large', 'A captura pode ter no máximo 1 MB.');
      if (sniffMime(buf) !== b.q8Screenshot.mime) throw new AppError(400, 'bad_file', 'Use uma imagem PNG, JPEG ou WebP.');
      shot = { filename: b.q8Screenshot.filename.replace(/[^\p{L}\p{N}._ -]/gu, '_'), mime: b.q8Screenshot.mime, data: buf.toString('base64') };
    }
    const { anonymous, ...answers } = { ...b, q8Screenshot: undefined };
    if (answers.q4Improve === 'nenhum' || !answers.q4Improve.includes('outros')) answers.q4Other = null;
    if (answers.q8Problem !== true) answers.q8Description = null;
    const eid = id();
    db.run(
      'INSERT INTO platform_evaluations (id, user_id, anonymous, answers_json, nps, screenshot_filename, screenshot_mime, screenshot_base64, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      eid, anonymous ? null : (req.user?.id ?? null), anonymous ? 1 : 0, JSON.stringify(answers), answers.q10Nps, shot?.filename ?? null, shot?.mime ?? null, shot?.data ?? null, nowIso(),
    );
    return reply.status(201).send({ ok: true, id: eid });
  });

  // Envio anônimo não fica ligado ao usuário; nesse caso o próprio navegador lembra que já avaliou.
  app.get('/platform-evaluations/status', async (req) => {
    const r = req.user ? db.get<{ created_at: string }>('SELECT created_at FROM platform_evaluations WHERE user_id = ? ORDER BY created_at DESC LIMIT 1', req.user.id) : undefined;
    return { answered: !!r, lastAt: r?.created_at ?? null };
  });

  app.post('/platform-evaluations/reminder-events', async (req) => {
    limit(req, 'reminder', 60);
    const b = evaluationReminderInput.parse(req.body);
    db.run('INSERT INTO evaluation_reminder_events (id, user_id, trigger, action, created_at) VALUES (?,?,?,?,?)', id(), req.user?.id ?? null, b.trigger, b.action, nowIso());
    return { ok: true };
  });
}
