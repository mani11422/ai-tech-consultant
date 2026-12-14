import { Router } from 'express';
import { z } from 'zod';

import { autonomyRows, setAutonomy } from '../autonomy/streak.js';
import { EmailNotFound } from '../errors.js';
import { processEmail, threadBefore, type Pipeline } from '../pipeline.js';
import type { Email } from '../records.js';
import { parseBody, reviewDraft } from '../review/review.js';
import { requirePasscode } from './passcode.js';

const autonomyBody = z.object({ enabled: z.boolean(), reviewer: z.string().trim().min(1) });

export function createRoutes(pipeline: Pipeline): Router {
  const { settings, mailbox } = pipeline;
  const threshold = settings.INBOX_AUTONOMY_THRESHOLD;

  const summary = ({ body, ...email }: Email) => ({
    ...email,
    preview: body.replace(/\s+/g, ' ').trim().slice(0, settings.INBOX_PREVIEW_CHARS),
  });
  const full = (email: Email) => ({ ...summary(email), body: email.body });
  const find = (id: string): Email => {
    const email = mailbox.email(id);
    if (!email) throw new EmailNotFound(`No email ${id}.`);
    return email;
  };

  const router = Router();
  router.use(requirePasscode(settings.DEMO_PASSCODE));

  router.get('/v1/emails', (req, res) => {
    const { status } = req.query;
    const wanted = typeof status === 'string' ? status.split(',').filter(Boolean) : [];
    const emails = mailbox.emails().filter((e) => wanted.length === 0 || wanted.includes(e.status));
    res.json(emails.map(summary));
  });

  router.get('/v1/emails/:id', (req, res) => {
    const email = find(req.params.id);
    res.json({
      email: full(email),
      thread: threadBefore(mailbox, email).map(full),
      draft: mailbox.latestDraft(email.id),
      review: mailbox.review(email.id),
    });
  });

  router.get('/v1/emails/:id/audit', (req, res) => {
    res.json(mailbox.audit(find(req.params.id).id));
  });

  router.post('/v1/emails/:id/process', async (req, res) => {
    res.json(await processEmail(pipeline, req.params.id));
  });

  router.post('/v1/drafts/:id/review', (req, res) => {
    res.json(reviewDraft(mailbox, threshold, req.params.id, req.body));
  });

  router.get('/v1/autonomy', (_req, res) => {
    res.json(autonomyRows(mailbox, threshold));
  });

  router.post('/v1/autonomy/:category', (req, res) => {
    const input = parseBody(autonomyBody, req.body);
    res.json(setAutonomy(mailbox, threshold, req.params.category, input));
  });

  return router;
}
