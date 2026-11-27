import express, { type NextFunction, type Request, type Response } from 'express';
import {
  APP_NAME,
  APP_VERSION,
  MAX_DEVICES,
  type AppConfig,
} from './config.ts';
import {
  generateAgentToken,
  hashAgentToken,
  parseBearer,
  safeEqual,
} from './auth.ts';
import type { PccDatabase } from './db.ts';
import { ApiError, InputError, errorBody } from './errors.ts';
import { buildDailyReport, csvFilename, toCsv } from './reports.ts';
import { evaluateWolGate, serializeDevice } from './serialize.ts';
import { dayKey } from './time.ts';
import type { DeviceRow } from './types.ts';
import {
  validateDays,
  validateDeviceId,
  validateDeviceInput,
  validateHeartbeatInput,
} from './validation.ts';
import { sendMagicPacket } from './wol.ts';

export interface AppDependencies {
  config: AppConfig;
  db: PccDatabase;
  now?: () => Date;
  sendWake?: (mac: string, broadcast: string, port: number) => Promise<void>;
}

function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  field?: string,
): void {
  res.status(status).json(errorBody(code, message, field));
}

function requireAdmin(config: AppConfig) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!config.adminToken) {
      next();
      return;
    }
    const token = parseBearer(req.get('authorization'));
    if (!token || !safeEqual(token, config.adminToken)) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      sendError(res, 401, 'UNAUTHORIZED', 'Yönetim anahtarı gerekli veya geçersiz.');
      return;
    }
    next();
  };
}

function requireAgent(db: PccDatabase) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const token = parseBearer(req.get('authorization'));
    if (!token) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      sendError(res, 401, 'UNAUTHORIZED', 'Ajan token’ı gerekli.');
      return;
    }
    const tokenHash = hashAgentToken(token);
    const device = db.getDeviceByTokenHash(tokenHash);
    if (!device || !safeEqual(tokenHash, device.agent_token_hash)) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      sendError(res, 401, 'UNAUTHORIZED', 'Ajan token’ı geçersiz.');
      return;
    }
    res.locals.device = device;
    next();
  };
}

function apiErrorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (res.headersSent) return;

  if (error instanceof InputError) {
    sendError(res, 400, 'INVALID_INPUT', error.message, error.field);
    return;
  }
  if (error instanceof ApiError) {
    sendError(res, error.status, error.code, error.message, error.field);
    return;
  }

  const maybeType =
    typeof error === 'object' && error !== null && 'type' in error
      ? (error as { type?: unknown }).type
      : undefined;

  if (maybeType === 'entity.too.large') {
    sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'İstek gövdesi 64 KB sınırını aşıyor.');
    return;
  }
  if (maybeType === 'entity.parse.failed') {
    sendError(res, 400, 'INVALID_JSON', 'İstek gövdesi geçerli JSON değil.');
    return;
  }

  console.error('Beklenmeyen API hatası:', error);
  sendError(res, 500, 'INTERNAL_ERROR', 'Beklenmeyen bir sunucu hatası oluştu.');
}

export function createApp({
  config,
  db,
  now = () => new Date(),
  sendWake = sendMagicPacket,
}: AppDependencies): express.Express {
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    if (req.path.startsWith('/api')) {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });

  app.use(express.json({ limit: '64kb', strict: true }));

  app.get('/api/health', (_req, res) => {
    try {
      const databaseOk = db.ping();
      res.status(databaseOk ? 200 : 503).json({
        status: databaseOk ? 'ok' : 'degraded',
        database: databaseOk ? 'ok' : 'error',
        time: now().toISOString(),
        version: APP_VERSION,
      });
    } catch {
      res.status(503).json({
        status: 'degraded',
        database: 'error',
        time: now().toISOString(),
        version: APP_VERSION,
      });
    }
  });

  app.get('/api/config', (_req, res) => {
    res.json({
      appName: APP_NAME,
      version: APP_VERSION,
      maxDevices: MAX_DEVICES,
      timezone: config.timezone,
      offlineAfterSeconds: config.offlineAfterSeconds,
      adminAuthRequired: Boolean(config.adminToken),
      wol: {
        enabled: config.enableWol,
        broadcast: config.enableWol ? config.wolBroadcast : null,
        subnetCidr: config.enableWol ? config.wolSubnetCidr : null,
        port: config.enableWol ? config.wolPort : null,
      },
      meshcentral: {
        configured: Boolean(config.meshcentralUrl),
        url: config.meshcentralUrl,
      },
      agent: {
        heartbeatPath: '/api/agent/heartbeat',
        apiBaseUrl: config.publicApiUrl,
        intervalSecondsHint: 60,
      },
    });
  });

  app.post('/api/agent/heartbeat', requireAgent(db), (req, res) => {
    const device = res.locals.device as DeviceRow;
    const input = validateHeartbeatInput(req.body);
    const receivedAt = now();
    const day = dayKey(receivedAt, config.timezone);
    const daily = db.recordHeartbeat(
      device.id,
      {
        receivedAt: receivedAt.toISOString(),
        hostname: input.hostname,
        adapters: input.adapters,
      },
      day,
    );
    const updated = db.getDeviceById(device.id);
    if (!updated) {
      sendError(res, 404, 'DEVICE_NOT_FOUND', 'Cihaz kaydı bulunamadı.');
      return;
    }
    res.json({
      accepted: true,
      serverTime: receivedAt.toISOString(),
      day,
      device: serializeDevice(
        updated,
        daily,
        db.listAdapterStates(device.id),
        config,
        receivedAt,
      ),
    });
  });

  const admin = express.Router();
  admin.use(requireAdmin(config));

  admin.get('/devices', (_req, res) => {
    const current = now();
    const today = dayKey(current, config.timezone);
    const devices = db
      .listDeviceRows()
      .map((row) =>
        serializeDevice(
          row,
          db.getDailyStat(row.id, today),
          db.listAdapterStates(row.id),
          config,
          current,
        ),
      );

    res.json({
      devices,
      maxDevices: MAX_DEVICES,
      timezone: config.timezone,
      offlineAfterSeconds: config.offlineAfterSeconds,
      serverTime: current.toISOString(),
    });
  });

  admin.post('/devices', (req, res) => {
    const input = validateDeviceInput(req.body);
    const createdAt = now();
    const agentToken = generateAgentToken();
    const device = db.createDevice({
      name: input.name,
      hostname: input.hostname,
      mac: input.mac,
      agentToken,
      createdAt: createdAt.toISOString(),
      identityVerifiedAt: createdAt.toISOString(),
    });
    const today = dayKey(createdAt, config.timezone);

    res.status(201).json({
      device: serializeDevice(
        device,
        db.getDailyStat(device.id, today),
        db.listAdapterStates(device.id),
        config,
        createdAt,
      ),
      agentToken,
      agentTokenCreatedAt: device.agent_token_created_at,
    });
  });

  admin.post('/devices/:id/rotate-token', (req, res) => {
    const id = validateDeviceId(req.params.id);
    const rotatedAt = now();
    const agentToken = generateAgentToken();
    const device = db.rotateAgentToken(id, agentToken, rotatedAt.toISOString());
    if (!device) {
      sendError(res, 404, 'DEVICE_NOT_FOUND', 'Cihaz kaydı bulunamadı.');
      return;
    }
    const today = dayKey(rotatedAt, config.timezone);
    res.json({
      device: serializeDevice(
        device,
        db.getDailyStat(device.id, today),
        db.listAdapterStates(device.id),
        config,
        rotatedAt,
      ),
      agentToken,
      agentTokenCreatedAt: device.agent_token_created_at,
    });
  });

  admin.post('/devices/:id/wake', async (req, res) => {
    if (!config.enableWol) {
      sendError(
        res,
        403,
        'WOL_DISABLED',
        'Wake-on-LAN kapalı. Etkinleştirmek için PCC_ENABLE_WOL=true kullanın.',
      );
      return;
    }
    const id = validateDeviceId(req.params.id);
    const device = db.getDeviceById(id);
    if (!device) {
      sendError(res, 404, 'DEVICE_NOT_FOUND', 'Cihaz kaydı bulunamadı.');
      return;
    }

    const gate = evaluateWolGate(device, config, now());
    if (!gate.eligible) {
      sendError(
        res,
        409,
        gate.code ?? 'WOL_NOT_ELIGIBLE',
        gate.reason ?? 'Cihaz WoL için uygun değil.',
      );
      return;
    }

    try {
      await sendWake(device.mac, config.wolBroadcast, config.wolPort);
    } catch (error) {
      console.error('WoL paketi gönderilemedi:', error);
      sendError(res, 502, 'WOL_SEND_FAILED', 'Sihirli paket gönderilemedi.');
      return;
    }

    res.json({
      sent: true,
      mac: device.mac,
      broadcast: config.wolBroadcast,
      port: config.wolPort,
      note: 'Sihirli paket gönderildi. Cihazın açıldığı doğrulanmadı.',
    });
  });

  admin.get('/reports/daily', (req, res) => {
    const days = validateDays(req.query.days);
    const report = buildDailyReport(db, days, config.timezone, now());
    res.json(report);
  });

  admin.get('/reports/daily.csv', (req, res) => {
    const days = validateDays(req.query.days);
    const current = now();
    const report = buildDailyReport(db, days, config.timezone, current);
    const csv = `\uFEFF${toCsv(report.rows)}`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${csvFilename(current, config.timezone)}"`,
    );
    res.send(csv);
  });

  app.use('/api/admin', admin);

  app.use('/api', (_req, res) => {
    sendError(res, 404, 'NOT_FOUND', 'API yolu bulunamadı.');
  });

  app.use(apiErrorHandler);

  return app;
}
