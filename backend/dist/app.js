"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.app = void 0;
const express_1 = __importDefault(require("express"));
require("express-async-errors");
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const logger_1 = require("./config/logger");
exports.app = (0, express_1.default)();
const defaultAllowedOrigins = [
    'http://localhost:5173',
    'http://localhost:5174',
    'http://localhost:5175',
    'https://hims-n-o9bv.vercel.app',
    'https://hims-n-hjas.vercel.app',
];
const normalizeOrigin = (value) => value.trim().replace(/^['"]|['"]$/g, '').replace(/\/+$/, '');
const envOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map(normalizeOrigin).filter(Boolean)
    : [];
const allowedOrigins = Array.from(new Set([...defaultAllowedOrigins, ...envOrigins]));
const isOriginAllowed = (origin) => {
    const normalized = normalizeOrigin(origin);
    return (allowedOrigins.includes('*') ||
        allowedOrigins.includes(normalized) ||
        /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(normalized));
};
const corsOptions = {
    origin: (origin, callback) => {
        if (!origin || isOriginAllowed(origin)) {
            return callback(null, true);
        }
        logger_1.logger.warn({ origin, allowedOrigins }, 'Blocked CORS request from disallowed origin');
        const corsError = new Error(`Not allowed by CORS: ${origin}`);
        corsError.statusCode = 403;
        corsError.code = 'CORS_FORBIDDEN';
        return callback(corsError);
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    optionsSuccessStatus: 204,
};
exports.app.use((0, cors_1.default)(corsOptions));
exports.app.options('*', (0, cors_1.default)(corsOptions));
exports.app.use((0, helmet_1.default)({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
}));
exports.app.use(express_1.default.json());
exports.app.use((req, res, next) => {
    logger_1.logger.info({ method: req.method, url: req.originalUrl }, 'HTTP request');
    next();
});
const auth_routes_1 = __importDefault(require("./modules/auth/auth.routes"));
const patient_routes_1 = __importDefault(require("./modules/patient/patient.routes"));
const opd_routes_1 = require("./modules/opd/opd.routes");
const ipd_routes_1 = require("./modules/ipd/ipd.routes");
const billing_routes_1 = require("./modules/billing/billing.routes");
const bed_routes_1 = require("./modules/bed/bed.routes");
const staff_routes_1 = require("./modules/staff/staff.routes");
const practitioner_routes_1 = require("./modules/staff/practitioner.routes");
const lab_routes_1 = require("./modules/laboratory/lab.routes");
const pharmacy_routes_1 = require("./modules/pharmacy/pharmacy.routes");
const inventory_routes_1 = require("./modules/inventory/inventory.routes");
const roles_routes_1 = require("./modules/roles/roles.routes");
const modules_routes_1 = require("./modules/modules/modules.routes");
const settings_routes_1 = require("./modules/settings/settings.routes");
// Health check
exports.app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});
// Routes
exports.app.use('/api/v1/auth', auth_routes_1.default);
exports.app.use('/api/v1/patients', patient_routes_1.default);
exports.app.use('/api/v1/opd', opd_routes_1.opdRoutes);
exports.app.use('/api/v1/ipd', ipd_routes_1.ipdRoutes);
exports.app.use('/api/v1/billing', billing_routes_1.billingRoutes);
exports.app.use('/api/v1/beds', bed_routes_1.bedRoutes);
exports.app.use('/api/v1/staff', staff_routes_1.staffRoutes);
exports.app.use('/api/v1/practitioners', practitioner_routes_1.practitionerRoutes);
exports.app.use('/api/v1/laboratory', lab_routes_1.labRoutes);
exports.app.use('/api/v1/pharmacy', pharmacy_routes_1.pharmacyRoutes);
exports.app.use('/api/v1/inventory', inventory_routes_1.inventoryRoutes);
exports.app.use('/api/v1/roles', roles_routes_1.rolesRoutes);
exports.app.use('/api/v1/modules', modules_routes_1.modulesRoutes);
exports.app.use('/api/v1/settings', settings_routes_1.settingsRoutes);
// Global Error Handler
exports.app.use((err, req, res, next) => {
    logger_1.logger.error(err);
    let statusCode = err.statusCode || 500;
    let message = err.message || 'Internal Server Error';
    if (err?.code === '23505') {
        statusCode = 409;
        if (err.constraint === 'patient_identifiers_organization_id_id_type_id_value_key') {
            message = 'A patient with this government identifier (Aadhaar or PAN) is already registered.';
        }
        else if (err.constraint?.includes('uhid')) {
            message = 'A patient with this UHID already exists.';
        }
        else if (err.constraint?.includes('phone')) {
            message = 'A record with this phone number already exists.';
        }
        else {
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
