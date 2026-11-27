import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import express from 'express';
import { createApp } from './app.ts';
import { isLoopbackHost, loadConfig } from './config.ts';
import { PccDatabase } from './db.ts';

try {
  process.loadEnvFile();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
    throw error;
  }
}

let config;
try {
  config = loadConfig();
} catch (error) {
  console.error(`PCC başlatılamadı: ${(error as Error).message}`);
  process.exit(1);
}

const db = new PccDatabase(config.dbPath);
const app = createApp({ config, db });

if (config.serveStatic) {
  const distPath = resolve(process.cwd(), 'dist');
  const indexPath = join(distPath, 'index.html');
  if (existsSync(indexPath)) {
    app.use(express.static(distPath, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method === 'GET' && !req.path.startsWith('/api')) {
        res.sendFile(indexPath);
        return;
      }
      next();
    });
  } else {
    console.warn('PCC_SERVE_STATIC=true ancak dist/index.html bulunamadı. Önce pnpm build çalıştırın.');
  }
}

const server = app.listen(config.port, config.host, () => {
  const shownHost = config.host.includes(':') ? `[${config.host}]` : config.host;
  console.log(`PCC API: http://${shownHost}:${config.port}`);
  console.log(`SQLite: ${config.dbPath}`);
  console.log(`Saat dilimi: ${config.timezone} · Cihaz sınırı: 14`);
  console.log(
    config.adminToken
      ? 'Yönetim API’si: bearer anahtarı gerekli.'
      : 'Yönetim API’si: PCC_ADMIN_TOKEN yok; yalnızca loopback modu.',
  );
  if (!isLoopbackHost(config.host)) {
    console.warn(
      'UYARI: API loopback dışında dinliyor. HTTPS kullanın, yalnızca yönetim LAN’ına açın ve port yönlendirme yapmayın.',
    );
  }
  console.log(
    config.enableWol
      ? `Wake-on-LAN: açık (${config.wolBroadcast}:${config.wolPort}${config.wolSubnetCidr ? `, ${config.wolSubnetCidr}` : ', sınırlı broadcast'}). Yalnızca sihirli paket gönderilir; cihazın açıldığı doğrulanmaz.`
      : 'Wake-on-LAN: kapalı (PCC_ENABLE_WOL=true değil).',
  );
  console.log(
    config.meshcentralUrl
      ? 'MeshCentral: yapılandırıldı; arayüz yalnızca dış sekme bağlantısı açar.'
      : 'MeshCentral: yapılandırılmadı (PCC_MESHCENTRAL_URL yok).',
  );
  if (!config.publicApiUrl) {
    console.log(
      'Ajan API adresi (PCC_PUBLIC_API_URL) tanımlı değil; arayüz 127.0.0.1 önerir ve hedef PC uyarısı gösterir.',
    );
  }
});

server.on('error', (error) => {
  console.error(`HTTP sunucusu başlatılamadı: ${(error as Error).message}`);
  db.close();
  process.exit(1);
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} alındı; kapatılıyor.`);
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => {
    db.close();
    process.exit(1);
  }, 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
