const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const { pool, pingDatabase, withTransaction } = require('./db');
const { mapActiveBoxesResponse } = require('./box-response');
const { processNotificationQueue } = require('./notifications');
const { permanentlyDeleteArchivedRound } = require('./round-deletion');
const { assertRoundNotPaused, setRoundPaused } = require('./round-pause');
const {
  createNumberEntries,
  createNumberRange,
  missingNumberEntries,
  secureShuffle,
} = require('./ranges');
const {
  adminSession,
  checkSameOrigin,
  clearAdminSession,
  createAdminSession,
  passwordsMatch,
  requireAdmin,
  visitorSession,
} = require('./security');

const app = express();
const publicDirectory = path.join(__dirname, '..', 'public');

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet());
app.use(express.json({ limit: '32kb' }));
app.use('/api', (_request, response, next) => {
  response.set('Cache-Control', 'no-store');
  next();
});
app.use('/api', (request, response, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
    return checkSameOrigin(request, response, next);
  }
  next();
});

app.use(express.static(publicDirectory, {
  dotfiles: 'deny',
  index: false,
  maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0,
}));

app.get('/admin', (_request, response) => {
  response.sendFile(path.join(publicDirectory, 'admin.html'));
});

app.get('/', (_request, response) => {
  response.sendFile(path.join(publicDirectory, 'index.html'));
});

app.get('/api/health', async (_request, response) => {
  try {
    await pingDatabase();
    response.json({
      status: 'ok',
      database: pool ? 'connected' : 'not_configured',
    });
  } catch {
    response.status(503).json({ status: 'unavailable', database: 'unreachable' });
  }
});

app.get('/api/public/config', (_request, response) => {
  response.json({
    title: 'Jummy Contribution',
    subtitle: 'Choose your contribution number',
    shareNumber: normalizePhoneNumber(process.env.SHARE_WHATSAPP_NUMBER),
    developerNumber: normalizePhoneNumber(process.env.DEVELOPER_WHATSAPP_NUMBER),
    adminConfigured: Boolean(process.env.ADMIN_PASSWORD && process.env.SESSION_SECRET),
    databaseConfigured: Boolean(pool),
    notificationsConfigured: Boolean(
      process.env.BOT_URL
      && process.env.BOT_SECRET
      && normalizePhoneNumber(process.env.ADMIN_WHATSAPP_NUMBER),
    ),
  });
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'LOGIN_RATE_LIMITED', message: 'Too many attempts. Try again later.' },
});

app.post('/api/admin/login', loginLimiter, (request, response) => {
  const expectedPassword = process.env.ADMIN_PASSWORD;
  if (!expectedPassword) {
    return response.status(503).json({
      error: 'ADMIN_PASSWORD_NOT_CONFIGURED',
      message: 'Admin sign-in is not configured yet.',
    });
  }

  if (!passwordsMatch(request.body?.password, expectedPassword)) {
    return response.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Password not recognized.' });
  }

  try {
    createAdminSession(response);
    response.json({ ok: true });
  } catch (error) {
    response.status(503).json({
      error: error.code || 'SESSION_NOT_CONFIGURED',
      message: 'Admin sessions are not configured. Add SESSION_SECRET to the deployment environment.',
    });
  }
});

app.post('/api/admin/logout', (request, response) => {
  clearAdminSession(response);
  response.json({ ok: true });
});

app.get('/api/admin/session', (request, response) => {
  response.json({ authenticated: Boolean(adminSession(request)) });
});

app.get('/api/boxes', async (request, response, next) => {
  try {
    if (!pool) return response.status(503).json(databaseSetupError());
    const visitorId = visitorSession(request, response);
    const result = await pool.query(
      `SELECT r.id AS round_id,
              r.name AS round_name,
               COALESCE((to_jsonb(r)->>'is_paused')::boolean, FALSE) AS is_paused,
              b.id AS box_id,
              (current_pick.id IS NOT NULL) AS claimed,
              visitor_pick.id AS pick_id,
              visitor_pick.box_id AS pick_box_id,
              visitor_pick.number AS pick_number,
              visitor_pick.claimer_name AS pick_name,
              visitor_pick.picked_at AS picked_at
       FROM rounds AS r
       LEFT JOIN boxes AS b ON b.round_id = r.id
       LEFT JOIN picks AS current_pick
         ON current_pick.id = b.current_pick_id
        AND current_pick.released_at IS NULL
       LEFT JOIN picks AS visitor_pick
         ON visitor_pick.round_id = r.id
        AND visitor_pick.visitor_id = $1
        AND visitor_pick.released_at IS NULL
       WHERE r.is_active = TRUE
       ORDER BY b.display_order, b.created_at`,
      [visitorId],
    );
    response.json(mapActiveBoxesResponse(result.rows));
  } catch (error) {
    next(error);
  }
});

app.post('/api/claim', async (request, response, next) => {
  try {
    if (!pool) return response.status(503).json(databaseSetupError());
    const visitorId = visitorSession(request, response);
    const boxId = typeof request.body?.boxId === 'string' ? request.body.boxId : '';
    const name = typeof request.body?.name === 'string' ? request.body.name.trim() : '';
    if (!/^[0-9a-f-]{36}$/i.test(boxId)) {
      return response.status(400).json({ error: 'INVALID_BOX', message: 'Choose a valid available box.' });
    }
    if (!name || name.length > 100 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(name)) {
      return response.status(400).json({ error: 'INVALID_NAME', message: 'Enter a name of 1 to 100 characters.' });
    }

    const pick = await withTransaction(async (client) => {
      const roundResult = await client.query(
        `SELECT r.id, r.name,
                COALESCE((to_jsonb(r)->>'is_paused')::boolean, FALSE) AS is_paused
         FROM rounds AS r
         WHERE r.is_active = TRUE
         FOR UPDATE`,
      );
      const round = roundResult.rows[0];
      if (!round) {
        const error = new Error('There are no boxes available yet.');
        error.status = 409;
        throw error;
      }
      assertRoundNotPaused(round);

      const existing = await client.query(
        `SELECT p.id, p.box_id, p.number, p.claimer_name, p.picked_at, r.name AS round_name
         FROM picks AS p
         JOIN rounds AS r ON r.id = p.round_id
         WHERE p.round_id = $1 AND p.visitor_id = $2 AND p.released_at IS NULL
         LIMIT 1`,
        [round.id, visitorId],
      );
      if (existing.rows[0]) {
        const error = new Error(
          `You already picked number ${existing.rows[0].number}. You can't pick another until this round ends.`,
        );
        error.status = 409;
        error.code = 'ALREADY_PICKED';
        error.pick = existing.rows[0];
        throw error;
      }

      const boxResult = await client.query(
        `SELECT b.id, b.number, b.current_pick_id
         FROM boxes AS b
         WHERE b.id = $1 AND b.round_id = $2
         FOR UPDATE`,
        [boxId, round.id],
      );
      const box = boxResult.rows[0];
      if (!box) {
        const error = new Error('This box is no longer available.');
        error.status = 404;
        throw error;
      }
      if (box.current_pick_id) {
        const error = new Error('Someone has already picked this box. Choose another one.');
        error.status = 409;
        throw error;
      }

      const pickId = crypto.randomUUID();
      const inserted = await client.query(
        `INSERT INTO picks (id, round_id, box_id, number, claimer_name, visitor_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, box_id, number, claimer_name, picked_at`,
        [pickId, round.id, box.id, box.number, name, visitorId],
      );
      const created = { ...inserted.rows[0], round_name: round.name };
      await client.query('UPDATE boxes SET current_pick_id = $1 WHERE id = $2', [pickId, box.id]);
      await client.query(
        `INSERT INTO audit_log (actor_type, actor_id, action, subject_id, after_data)
         VALUES ('visitor', $1, 'pick_claimed', $2, $3::jsonb)`,
        [visitorId, pickId, JSON.stringify({
          number: created.number,
          name: created.claimer_name,
          roundId: round.id,
        })],
      );
      await client.query(
        `INSERT INTO notification_outbox (id, pick_id, payload)
         VALUES ($1, $2, $3::jsonb)
         ON CONFLICT (pick_id) DO NOTHING`,
        [crypto.randomUUID(), pickId, JSON.stringify({
          event: 'pick.created',
          recipient: normalizePhoneNumber(process.env.ADMIN_WHATSAPP_NUMBER),
          pick: {
            id: pickId,
            number: created.number,
            name: created.claimer_name,
            pickedAt: created.picked_at,
            roundName: round.name,
          },
        })],
      );
      return created;
    });

    response.status(201).json({ pick });
    processNotificationQueue().catch((error) => {
      console.error('Could not process the notification queue:', error.message);
    });
  } catch (error) {
    if (error.code === '23505') {
      return response.status(409).json({
        error: 'PICK_ALREADY_EXISTS',
        message: 'A pick has already been recorded for this session.',
      });
    }
    next(error);
  }
});

app.use('/api/admin', requireAdmin);

app.get('/api/admin/overview', async (_request, response, next) => {
  try {
    if (!pool) return response.status(503).json(databaseSetupError());
    const activeResult = await pool.query(
      `SELECT r.id, r.name, r.created_at,
              COALESCE((to_jsonb(r)->>'is_paused')::boolean, FALSE) AS "isPaused"
       FROM rounds AS r WHERE r.is_active = TRUE LIMIT 1`,
    );
    const round = activeResult.rows[0] || null;
    if (!round) return response.json({ round: null, boxes: [], picks: [], pickedCount: 0, totalCount: 0 });

    const result = await pool.query(
      `SELECT b.id AS box_id, b.number, b.display_order,
              p.id AS pick_id, p.claimer_name, p.picked_at, p.released_at
       FROM boxes AS b
       LEFT JOIN picks AS p
         ON p.id = b.current_pick_id AND p.released_at IS NULL
       WHERE b.round_id = $1
       ORDER BY b.number`,
      [round.id],
    );
    const boxes = result.rows;
    const picks = boxes.filter((box) => box.pick_id).map((box) => ({
      id: box.pick_id,
      boxId: box.box_id,
      number: box.number,
      name: box.claimer_name,
      pickedAt: box.picked_at,
    }));
    response.json({
      round,
      boxes,
      picks,
      pickedCount: picks.length,
      totalCount: boxes.length,
    });
  } catch (error) {
    next(error);
  }
});

app.patch('/api/admin/rounds/:id', async (request, response, next) => {
  const roundId = request.params.id;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(roundId)) {
    return response.status(400).json({ error: 'INVALID_ROUND_ID', message: 'Choose a valid active round.' });
  }
  if (typeof request.body?.isPaused !== 'boolean') {
    return response.status(400).json({ error: 'INVALID_PAUSE_STATE', message: 'Choose whether to pause or resume the round.' });
  }
  if (!pool) return response.status(503).json(databaseSetupError());

  try {
    const isPaused = request.body.isPaused;
    const result = await withTransaction((client) => setRoundPaused(client, roundId, isPaused));

    if (result.error === 'ROUND_NOT_FOUND') {
      return response.status(404).json({ error: result.error, message: 'The round was not found.' });
    }
    if (result.error === 'ROUND_NOT_ACTIVE') {
      return response.status(409).json({ error: result.error, message: 'Only the active round can be paused or resumed.' });
    }

    response.json({
      round: result.round,
      message: result.round.isPaused
        ? 'The public board is paused. Existing picks are saved.'
        : 'The public board is visible again. Visitors can pick from available boxes.',
    });
  } catch (error) {
    if (error.code === '42703') {
      return response.status(503).json({
        error: 'PAUSE_MIGRATION_REQUIRED',
        message: 'The Neon database needs the pause update before this round can be paused or resumed.',
      });
    }
    next(error);
  }
});

app.post('/api/admin/boxes/range', async (request, response, next) => {
  try {
    if (!pool) return response.status(503).json(databaseSetupError());
    const mode = request.body?.mode;
    if (!['add', 'new', 'replace', 'delete'].includes(mode)) {
      return response.status(400).json({ error: 'INVALID_MODE', message: 'Choose a valid box action.' });
    }
    if (mode === 'delete') {
      const archived = await withTransaction(async (client) => {
        const current = await client.query(
          'SELECT id, name FROM rounds WHERE is_active = TRUE FOR UPDATE',
        );
        if (!current.rows[0]) return null;
        const round = current.rows[0];
        await client.query(
          'UPDATE rounds SET is_active = FALSE, archived_at = NOW() WHERE id = $1',
          [round.id],
        );
        await client.query(
          `INSERT INTO audit_log (actor_type, action, subject_id, before_data, after_data)
           VALUES ('admin', 'round_archived', $1, $2::jsonb, $3::jsonb)`,
          [round.id, JSON.stringify({ name: round.name }), JSON.stringify({ archived: true })],
        );
        return round;
      });
      return response.json({
        archived: Boolean(archived),
        message: archived ? 'The round was archived and can still be reviewed.' : 'There is no active round to archive.',
      });
    }

    let numbers;
    let entries;
    const repeatCount = request.body?.repeatNumbers === true
      ? Number(request.body?.repeatCount)
      : 1;
    try {
      numbers = createNumberRange(request.body?.from, request.body?.to, request.body?.skipNumbers);
      entries = createNumberEntries(
        request.body?.from,
        request.body?.to,
        request.body?.skipNumbers,
        repeatCount,
      );
    } catch (error) {
      return response.status(400).json({ error: 'INVALID_RANGE', message: error.message });
    }
    const shuffled = secureShuffle(entries);
    const roundName = typeof request.body?.roundName === 'string'
      ? request.body.roundName.trim().slice(0, 80)
      : '';

    const result = await withTransaction(async (client) => {
      let current = (await client.query(
        'SELECT id, name FROM rounds WHERE is_active = TRUE FOR UPDATE',
      )).rows[0] || null;

      if (mode === 'new' && current) {
        const error = new Error('An active round already exists. Confirm Replace to archive it and start over.');
        error.status = 409;
        error.code = 'CONFIRM_REPLACE_REQUIRED';
        throw error;
      }
      if (mode === 'new' || mode === 'replace') {
        if (current) {
          await client.query(
            'UPDATE rounds SET is_active = FALSE, archived_at = NOW() WHERE id = $1',
            [current.id],
          );
          await client.query(
            `INSERT INTO audit_log (actor_type, action, subject_id, before_data, after_data)
             VALUES ('admin', 'round_archived', $1, $2::jsonb, $3::jsonb)`,
            [current.id, JSON.stringify({ name: current.name }), JSON.stringify({ archived: true, replaced: true })],
          );
        }
        current = null;
      }

      if (!current) {
        const newRound = await client.query(
          `INSERT INTO rounds (id, name)
           VALUES ($1, $2)
           RETURNING id, name`,
          [crypto.randomUUID(), roundName || 'Contribution round'],
        );
        current = newRound.rows[0];
      } else if (roundName) {
        await client.query('UPDATE rounds SET name = $1 WHERE id = $2', [roundName, current.id]);
        current.name = roundName;
      }

      const existing = await client.query(
        'SELECT number, occurrence FROM boxes WHERE round_id = $1 AND number = ANY($2::int[])',
        [current.id, numbers],
      );
      const toInsert = missingNumberEntries(shuffled, existing.rows);
      let positionResult = await client.query(
        'SELECT COALESCE(MAX(display_order) + 1, 0) AS next FROM boxes WHERE round_id = $1',
        [current.id],
      );
      let position = Number(positionResult.rows[0].next);
      if (toInsert.length) {
        await client.query(
          `INSERT INTO boxes (id, round_id, number, occurrence, display_order)
           SELECT box.id, $1, box.number, box.occurrence, box.display_order
           FROM UNNEST($2::uuid[], $3::integer[], $4::integer[], $5::integer[])
             AS box(id, number, occurrence, display_order)`,
          [
            current.id,
            toInsert.map(() => crypto.randomUUID()),
            toInsert.map((entry) => entry.number),
            toInsert.map((entry) => entry.occurrence),
            toInsert.map(() => position++),
          ],
        );
      }
      await client.query(
        `INSERT INTO audit_log (actor_type, action, subject_id, after_data)
         VALUES ('admin', $1, $2, $3::jsonb)`,
        [mode === 'add' ? 'boxes_added' : 'boxes_created', current.id, JSON.stringify({
          range: { from: Math.min(...numbers), to: Math.max(...numbers) },
          requestedCount: shuffled.length,
          addedCount: toInsert.length,
          duplicateCount: shuffled.length - toInsert.length,
          repeatCount,
          roundName: current.name,
        })],
      );
      return {
        round: current,
        addedCount: toInsert.length,
        duplicateCount: shuffled.length - toInsert.length,
      };
    });

    response.json({
      ...result,
      message: result.duplicateCount
        ? `Added ${result.addedCount} boxes; skipped ${result.duplicateCount} copies already in this round.`
        : `Added ${result.addedCount} boxes${repeatCount > 1 ? ` (${repeatCount} copies per number)` : ''}.`,
    });
  } catch (error) {
    if (
      error.code === '42703'
      || (error.code === '23505' && error.constraint === 'boxes_round_id_number_key')
    ) {
      return response.status(503).json({
        error: 'REPEAT_MIGRATION_REQUIRED',
        message: 'The Neon database needs the repeat-number update before boxes can be added.',
      });
    }
    next(error);
  }
});

app.get('/api/admin/backup.json', async (_request, response, next) => {
  if (!pool) return response.status(503).json(databaseSetupError());

  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const rounds = await client.query(
      `SELECT id, name, is_active AS "isActive", created_at AS "createdAt",
              archived_at AS "archivedAt"
       FROM rounds ORDER BY created_at, id`,
    );
    const boxes = await client.query(
      `SELECT id, round_id AS "roundId", number, occurrence, display_order AS "displayOrder",
              current_pick_id AS "currentPickId", created_at AS "createdAt"
       FROM boxes ORDER BY round_id, display_order, id`,
    );
    const picks = await client.query(
      `SELECT id, round_id AS "roundId", box_id AS "boxId", number,
              claimer_name AS name, visitor_id AS "visitorId",
              picked_at AS "pickedAt", updated_at AS "updatedAt",
              released_at AS "releasedAt"
       FROM picks ORDER BY picked_at, id`,
    );
    const auditLog = await client.query(
      `SELECT id, actor_type AS "actorType", actor_id AS "actorId", action,
              subject_id AS "subjectId", before_data AS "beforeData",
              after_data AS "afterData", created_at AS "createdAt"
       FROM audit_log ORDER BY id`,
    );
    const notifications = await client.query(
      `SELECT id, pick_id AS "pickId", payload, status, attempts,
              next_attempt_at AS "nextAttemptAt", locked_at AS "lockedAt",
              last_error AS "lastError", sent_at AS "sentAt",
              created_at AS "createdAt"
       FROM notification_outbox ORDER BY created_at, id`,
    );
    await client.query('COMMIT');

    const exportedAt = new Date().toISOString();
    const timestamp = exportedAt.replace(/[:.]/g, '-');
    response.set('Content-Disposition', `attachment; filename="jummy-contribution-backup-${timestamp}.json"`);
    response.json({
      format: 'jummy-contribution-backup',
      version: 1,
      exportedAt,
      data: {
        rounds: rounds.rows,
        boxes: boxes.rows,
        picks: picks.rows,
        auditLog: auditLog.rows,
        notifications: notifications.rows,
      },
    });
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(error);
  } finally {
    client?.release();
  }
});

app.get('/api/admin/picks', async (request, response, next) => {
  try {
    if (!pool) return response.status(503).json(databaseSetupError());
    const sort = request.query.sort === 'picked' ? 'picked_at' : 'number';
    const search = String(request.query.search || '').trim().slice(0, 100);
    const roundResult = await pool.query('SELECT id FROM rounds WHERE is_active = TRUE LIMIT 1');
    const roundId = roundResult.rows[0]?.id;
    if (!roundId) return response.json({ picks: [], available: [] });

    const picksResult = await pool.query(
      `SELECT p.id, p.box_id, p.number, p.claimer_name AS name, p.picked_at AS "pickedAt"
       FROM picks AS p
       WHERE p.round_id = $1 AND p.released_at IS NULL
         AND ($2 = '' OR p.claimer_name ILIKE '%' || $2 || '%'
              OR p.number::text ILIKE '%' || $2 || '%')
       ORDER BY ${sort === 'picked_at' ? 'p.picked_at, p.number' : 'p.number, p.picked_at'}`,
      [roundId, search],
    );
    const availableResult = await pool.query(
      `SELECT b.number
       FROM boxes AS b
       LEFT JOIN picks AS p ON p.id = b.current_pick_id AND p.released_at IS NULL
       WHERE b.round_id = $1 AND p.id IS NULL
       ORDER BY b.number`,
      [roundId],
    );
    response.json({
      picks: picksResult.rows,
      available: availableResult.rows.map((row) => row.number),
    });
  } catch (error) {
    next(error);
  }
});

app.patch('/api/admin/picks/:id', async (request, response, next) => {
  try {
    if (!pool) return response.status(503).json(databaseSetupError());
    const name = typeof request.body?.name === 'string' ? request.body.name.trim() : '';
    if (!name || name.length > 100) {
      return response.status(400).json({ error: 'INVALID_NAME', message: 'Enter a name of 1 to 100 characters.' });
    }
    const updated = await withTransaction(async (client) => {
      const current = await client.query(
        `SELECT id, number, claimer_name, visitor_id
         FROM picks WHERE id = $1 AND released_at IS NULL FOR UPDATE`,
        [request.params.id],
      );
      if (!current.rows[0]) return null;
      const before = current.rows[0];
      const result = await client.query(
        `UPDATE picks SET claimer_name = $1, updated_at = NOW()
         WHERE id = $2
         RETURNING id, number, claimer_name AS name`,
        [name, before.id],
      );
      await client.query(
        `INSERT INTO audit_log (actor_type, action, subject_id, before_data, after_data)
         VALUES ('admin', 'pick_name_changed', $1, $2::jsonb, $3::jsonb)`,
        [
          before.id,
          JSON.stringify({ name: before.claimer_name, number: before.number }),
          JSON.stringify({ name, number: before.number }),
        ],
      );
      return result.rows[0];
    });
    if (!updated) return response.status(404).json({ error: 'PICK_NOT_FOUND' });
    response.json({ pick: updated });
  } catch (error) {
    next(error);
  }
});

app.post('/api/admin/picks/:id/release', async (request, response, next) => {
  try {
    if (!pool) return response.status(503).json(databaseSetupError());
    const released = await withTransaction(async (client) => {
      const result = await client.query(
        `SELECT id, box_id, number, claimer_name, visitor_id
         FROM picks WHERE id = $1 AND released_at IS NULL FOR UPDATE`,
        [request.params.id],
      );
      if (!result.rows[0]) return null;
      const pick = result.rows[0];
      await client.query('UPDATE picks SET released_at = NOW(), updated_at = NOW() WHERE id = $1', [pick.id]);
      await client.query('UPDATE boxes SET current_pick_id = NULL WHERE id = $1', [pick.box_id]);
      await client.query(
        `INSERT INTO audit_log (actor_type, action, subject_id, before_data, after_data)
         VALUES ('admin', 'pick_released', $1, $2::jsonb, $3::jsonb)`,
        [
          pick.id,
          JSON.stringify({ number: pick.number, name: pick.claimer_name }),
          JSON.stringify({ released: true }),
        ],
      );
      return { id: pick.id, number: pick.number };
    });
    if (!released) return response.status(404).json({ error: 'PICK_NOT_FOUND' });
    response.json({ released });
  } catch (error) {
    next(error);
  }
});

app.get('/api/admin/export.csv', async (_request, response, next) => {
  try {
    if (!pool) return response.status(503).json(databaseSetupError());
    const round = await pool.query('SELECT id, name FROM rounds WHERE is_active = TRUE LIMIT 1');
    if (!round.rows[0]) {
      response.setHeader('content-type', 'text/csv; charset=utf-8');
      response.setHeader('content-disposition', 'attachment; filename="jummy-picks.csv"');
      return response.send('Number,Name,Picked at\r\n');
    }
    const result = await pool.query(
      `SELECT number, claimer_name, picked_at
       FROM picks
       WHERE round_id = $1 AND released_at IS NULL
       ORDER BY number`,
      [round.rows[0].id],
    );
    const csv = [
      'Number,Name,Picked at',
      ...result.rows.map((row) => [
        row.number,
        csvCell(row.claimer_name),
        csvCell(row.picked_at.toISOString()),
      ].join(',')),
    ].join('\r\n');
    response.setHeader('content-type', 'text/csv; charset=utf-8');
    response.setHeader('content-disposition', 'attachment; filename="jummy-picks.csv"');
    response.send(csv);
  } catch (error) {
    next(error);
  }
});

app.get('/api/admin/history', async (request, response, next) => {
  try {
    if (!pool) return response.status(503).json(databaseSetupError());
    const limit = Math.min(Math.max(Number.parseInt(request.query.limit, 10) || 100, 1), 200);
    const [events, rounds] = await Promise.all([
      pool.query(
        `SELECT id, actor_type AS "actorType", action, subject_id AS "subjectId",
                before_data AS "beforeData", after_data AS "afterData", created_at AS "createdAt"
         FROM audit_log ORDER BY created_at DESC LIMIT $1`,
        [limit],
      ),
      pool.query(
        `SELECT id, name, created_at AS "createdAt", archived_at AS "archivedAt"
         FROM rounds WHERE is_active = FALSE ORDER BY archived_at DESC NULLS LAST LIMIT $1`,
        [limit],
      ),
    ]);
    response.json({ events: events.rows, archivedRounds: rounds.rows });
  } catch (error) {
    next(error);
  }
});

app.get('/api/admin/rounds/:id', async (request, response, next) => {
  try {
    if (!pool) return response.status(503).json(databaseSetupError());
    const roundResult = await pool.query(
      `SELECT id, name, created_at AS "createdAt", archived_at AS "archivedAt"
       FROM rounds WHERE id = $1 AND is_active = FALSE`,
      [request.params.id],
    );
    const round = roundResult.rows[0];
    if (!round) return response.status(404).json({ error: 'ROUND_NOT_FOUND' });
    const picksResult = await pool.query(
      `SELECT id, number, claimer_name AS name, picked_at AS "pickedAt",
              released_at AS "releasedAt"
       FROM picks WHERE round_id = $1
       ORDER BY number, picked_at`,
      [round.id],
    );
    response.json({ round, picks: picksResult.rows });
  } catch (error) {
    next(error);
  }
});

app.delete('/api/admin/rounds/:id', async (request, response, next) => {
  const roundId = request.params.id;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(roundId)) {
    return response.status(400).json({ error: 'INVALID_ROUND_ID', message: 'Choose a valid archived round.' });
  }
  if (request.body?.backupConfirmed !== true) {
    return response.status(428).json({
      error: 'BACKUP_REQUIRED',
      message: 'Download and confirm a full backup before permanently deleting a round.',
    });
  }
  if (!pool) return response.status(503).json(databaseSetupError());

  try {
    const result = await withTransaction((client) => permanentlyDeleteArchivedRound(client, roundId));
    if (result.error === 'ROUND_NOT_FOUND') {
      return response.status(404).json({ error: result.error, message: 'The archived round was not found.' });
    }
    if (result.error === 'ROUND_MUST_BE_ARCHIVED') {
      return response.status(409).json({
        error: result.error,
        message: 'Archive the active round before permanently deleting it.',
      });
    }
    if (result.error === 'ROUND_NOTIFICATIONS_IN_PROGRESS') {
      return response.status(409).json({
        error: result.error,
        message: 'A WhatsApp notification for this round is still sending. Try again after it finishes.',
      });
    }

    response.json({
      deleted: true,
      round: result.round,
      counts: result.counts,
      message: `${result.round.name} was permanently deleted. Its audit entry remains in history.`,
    });
  } catch (error) {
    next(error);
  }
});

app.post('/api/admin/rounds/:id/restore', async (request, response, next) => {
  try {
    if (!pool) return response.status(503).json(databaseSetupError());
    const restored = await withTransaction(async (client) => {
      const targetResult = await client.query(
        `SELECT id, name
         FROM rounds
         WHERE id = $1 AND is_active = FALSE
         FOR UPDATE`,
        [request.params.id],
      );
      const target = targetResult.rows[0];
      if (!target) return null;

      const activeResult = await client.query(
        'SELECT id, name FROM rounds WHERE is_active = TRUE FOR UPDATE',
      );
      const active = activeResult.rows[0] || null;
      if (active) {
        await client.query(
          'UPDATE rounds SET is_active = FALSE, archived_at = NOW() WHERE id = $1',
          [active.id],
        );
        await client.query(
          `INSERT INTO audit_log (actor_type, action, subject_id, before_data, after_data)
           VALUES ('admin', 'round_archived', $1, $2::jsonb, $3::jsonb)`,
          [
            active.id,
            JSON.stringify({ name: active.name, active: true }),
            JSON.stringify({ archived: true, replacedByRestore: target.id }),
          ],
        );
      }

      await client.query(
        'UPDATE rounds SET is_active = TRUE, archived_at = NULL WHERE id = $1',
        [target.id],
      );
      await client.query(
        `INSERT INTO audit_log (actor_type, action, subject_id, before_data, after_data)
         VALUES ('admin', 'round_restored', $1, $2::jsonb, $3::jsonb)`,
        [
          target.id,
          JSON.stringify({ name: target.name, archived: true }),
          JSON.stringify({ name: target.name, active: true }),
        ],
      );
      return target;
    });

    if (!restored) return response.status(404).json({ error: 'ROUND_NOT_FOUND' });
    response.json({
      round: restored,
      message: `${restored.name} is active again. The previous round remains archived in history.`,
    });
  } catch (error) {
    next(error);
  }
});

app.get('/api/admin/notifications', async (_request, response, next) => {
  try {
    if (!pool) return response.status(503).json(databaseSetupError());
    const result = await pool.query(
      `SELECT n.id, n.status, n.attempts, n.last_error AS "lastError",
              n.created_at AS "createdAt", n.sent_at AS "sentAt",
              p.number, p.claimer_name AS name
       FROM notification_outbox AS n
       JOIN picks AS p ON p.id = n.pick_id
       ORDER BY n.created_at DESC
       LIMIT 100`,
    );
    response.json({
      notifications: result.rows,
      configured: Boolean(
        process.env.BOT_URL
        && process.env.BOT_SECRET
        && normalizePhoneNumber(process.env.ADMIN_WHATSAPP_NUMBER),
      ),
    });
  } catch (error) {
    next(error);
  }
});

app.post('/api/admin/notifications/:id/retry', async (request, response, next) => {
  try {
    if (!pool) return response.status(503).json(databaseSetupError());
    const updated = await pool.query(
      `UPDATE notification_outbox
       SET status = 'pending', next_attempt_at = NOW(), locked_at = NULL, last_error = NULL
       WHERE id = $1 AND status IN ('failed', 'pending')
       RETURNING id`,
      [request.params.id],
    );
    if (!updated.rows[0]) return response.status(404).json({ error: 'NOTIFICATION_NOT_RETRYABLE' });
    const result = await processNotificationQueue(1);
    response.json({ queued: true, processed: result.processed, configured: result.configured });
  } catch (error) {
    next(error);
  }
});

app.get('/api/cron/notifications', async (request, response, next) => {
  try {
    const secret = process.env.CRON_SECRET;
    if (!secret) return response.status(503).json({ error: 'CRON_SECRET_NOT_CONFIGURED' });
    const authorization = request.get('authorization') || '';
    if (!passwordsMatch(authorization, `Bearer ${secret}`)) {
      return response.status(401).json({ error: 'UNAUTHORIZED' });
    }
    response.json(await processNotificationQueue(20));
  } catch (error) {
    next(error);
  }
});

function normalizePhoneNumber(value) {
  if (!value) return null;
  const number = String(value).replace(/[^\d]/g, '');
  return number.length >= 8 && number.length <= 15 ? number : null;
}

function databaseSetupError() {
  return {
    error: 'DATABASE_NOT_CONFIGURED',
    message: 'The Neon database is not connected. Add NEON_DATABASE_URL in Replit Secrets.',
  };
}

function csvCell(value) {
  const text = String(value ?? '');
  return `"${text.replace(/"/g, '""')}"`;
}

app.use('/api', (error, _request, response, _next) => {
  if (error.code === 'DATABASE_NOT_CONFIGURED') {
    return response.status(503).json(databaseSetupError());
  }
  if (error.code === 'SESSION_NOT_CONFIGURED') {
    return response.status(503).json({
      error: error.code,
      message: 'Session security is not configured.',
    });
  }
  if (error.code === 'CONFIRM_REPLACE_REQUIRED') {
    return response.status(409).json({
      error: error.code,
      message: error.message,
    });
  }
  if (error.code === 'ALREADY_PICKED') {
    return response.status(409).json({
      error: error.code,
      message: error.message,
      pick: error.pick,
    });
  }
  if (error.code === 'ROUND_PAUSED') {
    return response.status(409).json({
      error: error.code,
      message: error.message,
    });
  }
  const status = Number.isInteger(error.status) ? error.status : 500;
  if (status >= 500) console.error('API request failed:', error.message);
  response.status(status).json({
    error: status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_FAILED',
    message: status >= 500 ? 'The request could not be completed.' : error.message,
  });
});

app.use((_request, response) => {
  response.status(404).json({ error: 'NOT_FOUND' });
});

module.exports = app;
