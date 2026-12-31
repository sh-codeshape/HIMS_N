import express from 'express';
import 'express-async-errors';
import cors from 'cors';
import helmet from 'helmet';
import crypto from 'crypto';
import { logger } from './config/logger';

export const app = express();

const SENSITIVE_KEYS = new Set([
  'password',
  'currentpassword',
  'newpassword',
  'confirmpassword',
  'token',
  'accesstoken',
  'refreshtoken',
  'jwt',
  'secret',
  'authorization',
  'cookie',
  'set-cookie',
]);

const sanitizeForLog = (value: any, depth = 0): any => {
  if (value === null || value === undefined) return value;
  if (depth > 4) return '[MaxDepth]';
  if (Array.isArray(value)) {
    return value.length > 20
      ? [...value.slice(0, 20).map((item) => sanitizeForLog(item, depth + 1)), `...(${value.length - 20} more)`]
      : value.map((item) => sanitizeForLog(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [key, val] of Object.entries(value)) {
      out[key] = SENSITIVE_KEYS.has(key.toLowerCase())
        ? '[REDACTED]'
        : sanitizeForLog(val, depth + 1);
    }
    return out;
  }
  if (typeof value === 'string' && value.length > 500) {
    return `${value.slice(0, 500)}...[truncated]`;
  }
  return value;
};

const summarizeResponseBody = (body: any, statusCode: number, url: string) => {
  if (body === undefined || body === null) return undefined;
  if (statusCode >= 400 || url.startsWith('/api/v1/auth')) {
    return sanitizeForLog(body);
  }
  if (typeof body === 'object') {
    const summary: Record<string, any> = {};
    if ('success' in body) summary.success = body.success;
    if ('message' in body) summary.message = body.message;
    if ('count' in body) summary.count = body.count;
    if (Array.isArray(body.data)) summary.dataCount = body.data.length;
    else if (body.data && typeof body.data === 'object') summary.dataKeys = Object.keys(body.data).slice(0, 10);
    return Object.keys(summary).length > 0 ? summary : undefined;
  }
  return undefined;
};

const formatActivityLine = (
  tag: 'REQ' | 'RES' | 'ERR',
  requestId: string,
  message: string,
  meta: Record<string, any>
) => {
  const ts = new Date().toISOString();
  const details = Object.entries(meta)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`)
    .join(' | ');
  return `[${ts}] [${tag}] [${requestId}] ${message}${details ? ` | ${details}` : ''}`;
};

// Track every incoming HTTP request & final response (including CORS & errors) for Render logs
app.use((req, res, next) => {
  const requestId = (req.headers['x-request-id'] as string) || crypto.randomUUID().slice(0, 8);
  const startTime = Date.now();
  const origin = req.headers.origin || undefined;
  const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || req.socket.remoteAddress;

  res.locals.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const originalJson = res.json.bind(res);
  res.json = (body: any) => {
    res.locals.logResponseBody = body;
    return originalJson(body);
  };

  res.on('finish', () => {
    const durationMs = Date.now() - startTime;
    const statusCode = res.statusCode;
    const user = (req as any).user;
    const response =
      res.locals.logResponseBody !== undefined
        ? summarizeResponseBody(res.locals.logResponseBody, statusCode, req.originalUrl)
        : undefined;
    const line = formatActivityLine(
      'RES',
      requestId,
      `<-- ${req.method} ${req.originalUrl} ${statusCode} (${durationMs}ms)`,
      {
        ip,
        origin,
        userId: user?.id,
        role: user?.role,
        response,
      }
    );
    if (statusCode >= 500) {
      console.error(line);
    } else if (statusCode >= 400) {
      console.warn(line);
    } else {
      console.log(line);
    }
  });

  next();
});

const defaultAllowedOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'https://hims-n-o9bv.vercel.app',
  'https://hims-n-hjas.vercel.app',
  'https://hims-n-seven.vercel.app',
];

const normalizeOrigin = (value: string) =>
  value.trim().replace(/^['"]|['"]$/g, '').replace(/\/+$/, '');

const envOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map(normalizeOrigin).filter(Boolean)
  : [];

const allowedOrigins = Array.from(new Set([...defaultAllowedOrigins, ...envOrigins]));

const isOriginAllowed = (origin: string) => {
  const normalized = normalizeOrigin(origin);
  return (
    allowedOrigins.includes('*') ||
    allowedOrigins.includes(normalized) ||
    /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(normalized)
  );
};

const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    if (!origin || isOriginAllowed(origin)) {
      return callback(null, true);
    }
    logger.warn({ origin, allowedOrigins }, 'Blocked CORS request from disallowed origin');
    const corsError: any = new Error(`Not allowed by CORS: ${origin}`);
    corsError.statusCode = 403;
    corsError.code = 'CORS_FORBIDDEN';
    return callback(corsError);
  },
  credentials: true,
  methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));
app.use(express.json());

app.use((req, res, next) => {
  const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || req.socket.remoteAddress;
  const origin = req.headers.origin || undefined;
  const hasQuery = req.query && Object.keys(req.query).length > 0;
  const hasBody = req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0;

  console.log(
    formatActivityLine('REQ', res.locals.requestId, `--> ${req.method} ${req.originalUrl}`, {
      ip,
      origin,
      query: hasQuery ? sanitizeForLog(req.query) : undefined,
      body: hasBody ? sanitizeForLog(req.body) : undefined,
    })
  );
  next();
});

import authRoutes from './modules/auth/auth.routes';
import patientRoutes from './modules/patient/patient.routes';
import { opdRoutes } from './modules/opd/opd.routes';
import { ipdRoutes } from './modules/ipd/ipd.routes';
import { billingRoutes } from './modules/billing/billing.routes';
import { bedRoutes } from './modules/bed/bed.routes';
import { staffRoutes } from './modules/staff/staff.routes';
import { practitionerRoutes } from './modules/staff/practitioner.routes';
import { labRoutes } from './modules/laboratory/lab.routes';
import { pharmacyRoutes } from './modules/pharmacy/pharmacy.routes';
import { inventoryRoutes } from './modules/inventory/inventory.routes';

import { rolesRoutes } from './modules/roles/roles.routes';
import { modulesRoutes } from './modules/modules/modules.routes';
import { settingsRoutes } from './modules/settings/settings.routes';

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/patients', patientRoutes);
app.use('/api/v1/opd', opdRoutes);
app.use('/api/v1/ipd', ipdRoutes);
app.use('/api/v1/billing', billingRoutes);
app.use('/api/v1/beds', bedRoutes);
app.use('/api/v1/staff', staffRoutes);
app.use('/api/v1/practitioners', practitionerRoutes);
app.use('/api/v1/laboratory', labRoutes);
app.use('/api/v1/pharmacy', pharmacyRoutes);
app.use('/api/v1/inventory', inventoryRoutes);
app.use('/api/v1/roles', rolesRoutes);
app.use('/api/v1/modules', modulesRoutes);
app.use('/api/v1/settings', settingsRoutes);

// Global Error Handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  logger.error(err);
  
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal Server Error';

  if (err?.code === '23505') {
    statusCode = 409;
    if (err.constraint === 'patient_identifiers_organization_id_id_type_id_value_key') {
      message = 'A patient with this government identifier (Aadhaar or PAN) is already registered.';
    } else if (err.constraint?.includes('uhid')) {
      message = 'A patient with this UHID already exists.';
    } else if (err.constraint?.includes('phone')) {
      message = 'A record with this phone number already exists.';
    } else {
      message = 'A record with duplicate unique identifier already exists.';
    }
  }
  
  res.status(statusCode).json({
    success: false,
    message,
    error: {
      code: err.code || 'INTERNAL_ERROR',
      message,
      ...(err.details && { details: err.details }),
      ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
    }
  });
});
