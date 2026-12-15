import express from 'express';
import 'express-async-errors';
import cors from 'cors';
import helmet from 'helmet';
import { logger } from './config/logger';

export const app = express();

const defaultAllowedOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'https://hims-n-o9bv.vercel.app',
  'https://hims-n-hjas.vercel.app',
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
  logger.info({ method: req.method, url: req.originalUrl }, 'HTTP request');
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
