import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface ServerSupabaseConfig {
  configured: boolean;
  url: string | null;
  publishableKey: string | null;
  reason?: string;
}

function isSecretOrServiceRoleKey(key: string): boolean {
  const trimmed = key.trim();
  if (trimmed.startsWith('sb_secret_')) {
    return true;
  }
  const parts = trimmed.split('.');
  if (parts.length === 3) {
    try {
      const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
      const payload = JSON.parse(payloadJson) as { role?: unknown };
      if (payload.role === 'service_role') {
        return true;
      }
    } catch {
      // Non-JWT publishable keys (e.g. sb_publishable_...) are allowed
    }
  }
  return false;
}

function getServerSupabaseConfig(): ServerSupabaseConfig {
  const rawUrl = (process.env.SUPABASE_URL ?? '').trim();
  const rawKey = (process.env.SUPABASE_PUBLISHABLE_KEY ?? '').trim();

  if (!rawUrl || !rawKey) {
    return {
      configured: false,
      url: null,
      publishableKey: null,
      reason: 'Falta configurar SUPABASE_URL o SUPABASE_PUBLISHABLE_KEY en el servidor.',
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    return {
      configured: false,
      url: null,
      publishableKey: null,
      reason: 'SUPABASE_URL no tiene un formato de URL válido.',
    };
  }

  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    return {
      configured: false,
      url: null,
      publishableKey: null,
      reason: 'SUPABASE_URL debe usar protocolo https://.',
    };
  }

  if (isSecretOrServiceRoleKey(rawKey)) {
    return {
      configured: false,
      url: null,
      publishableKey: null,
      reason: 'Se detectó una clave secreta/service_role. Usa únicamente la Publishable Key.',
    };
  }

  return {
    configured: true,
    url: rawUrl.replace(/\/+$/, ''),
    publishableKey: rawKey,
  };
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'control-de-pagos-eliab' });
  });

  // Provides only public client configuration (Project URL + Publishable Key) from server env
  app.get('/api/supabase/config', (_req, res) => {
    const config = getServerSupabaseConfig();
    if (!config.configured) {
      res.status(200).json({
        configured: false,
        url: null,
        publishableKey: null,
      });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      configured: true,
      url: config.url,
      publishableKey: config.publishableKey,
    });
  });

  // Safe server-side connectivity check (never exposes key values)
  app.get('/api/supabase/health', async (_req, res) => {
    const config = getServerSupabaseConfig();
    if (!config.configured || !config.url || !config.publishableKey) {
      res.status(200).json({
        configured: false,
        connected: false,
        authStatus: null,
        restStatus: null,
        message: config.reason ?? 'Supabase no está configurado en el servidor.',
      });
      return;
    }

    try {
      const [settingsRes, healthRes] = await Promise.all([
        fetch(`${config.url}/auth/v1/settings`, {
          method: 'GET',
          headers: { apikey: config.publishableKey },
        }),
        fetch(`${config.url}/auth/v1/health`, {
          method: 'GET',
          headers: { apikey: config.publishableKey },
        }),
      ]);

      const connected = settingsRes.ok && healthRes.ok;
      res.json({
        configured: true,
        connected,
        authStatus: settingsRes.status,
        restStatus: healthRes.status,
        message: connected
          ? 'Conexión exitosa con Supabase utilizando Project URL y Publishable Key.'
          : 'Supabase respondió con un error de autenticación o configuración.',
      });
    } catch (err) {
      res.status(502).json({
        configured: true,
        connected: false,
        authStatus: null,
        restStatus: null,
        message:
          err instanceof Error
            ? `Error de red al conectar con Supabase: ${err.message}`
            : 'Error desconocido al conectar con Supabase.',
      });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Aplicación no compilada.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Control de Pagos - I.E.P. ELIAB escuchando en http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Error al iniciar el servidor:', err);
  process.exit(1);
});
