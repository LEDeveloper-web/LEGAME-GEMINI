import net from 'node:net';
import tls from 'node:tls';
import dotenv from 'dotenv';
import { verifyGmailSmtpConnection } from './mailer.ts';

dotenv.config();

async function probeStartTlsHandshake(host: string, port: number): Promise<{ reachable: boolean; tlsUpgradeOk: boolean; banner?: string; error?: string }> {
  return await new Promise((resolve) => {
    const socket = net.createConnection({ host, port, timeout: 8000 });
    let stage: 'banner' | 'ehlo' | 'starttls' | 'done' = 'banner';
    let banner = '';

    const finish = (result: { reachable: boolean; tlsUpgradeOk: boolean; banner?: string; error?: string }) => {
      if (stage === 'done') return;
      stage = 'done';
      socket.destroy();
      resolve(result);
    };

    socket.on('timeout', () => {
      finish({ reachable: false, tlsUpgradeOk: false, error: 'TCP connection timed out' });
    });

    socket.on('error', (err) => {
      finish({ reachable: false, tlsUpgradeOk: false, error: err.message });
    });

    socket.on('data', (chunk) => {
      const line = chunk.toString('utf8');
      if (stage === 'banner') {
        banner = line.trim().split('\n')[0] || '';
        if (line.includes('220')) {
          stage = 'ehlo';
          socket.write('EHLO lefps.local\r\n');
        }
      } else if (stage === 'ehlo') {
        if (line.includes('250 STARTTLS') || line.includes('250-STARTTLS')) {
          stage = 'starttls';
          socket.write('STARTTLS\r\n');
        }
      } else if (stage === 'starttls') {
        if (line.startsWith('220')) {
          const tlsSocket = tls.connect(
            {
              socket,
              servername: host,
              minVersion: 'TLSv1.2',
            },
            () => {
              const protocol = tlsSocket.getProtocol();
              tlsSocket.write('QUIT\r\n');
              tlsSocket.end();
              stage = 'done';
              resolve({
                reachable: true,
                tlsUpgradeOk: true,
                banner: `${banner} (${protocol || 'TLS'})`,
              });
            }
          );
          tlsSocket.on('error', (err) => {
            finish({ reachable: true, tlsUpgradeOk: false, banner, error: err.message });
          });
        } else {
          finish({ reachable: true, tlsUpgradeOk: false, banner, error: `Unexpected STARTTLS response: ${line.trim()}` });
        }
      }
    });
  });
}

async function main() {
  const result = await verifyGmailSmtpConnection();
  const networkProbe = await probeStartTlsHandshake(result.host, result.port);

  console.log(
    JSON.stringify(
      {
        smtpCheck: result,
        networkStartTlsProbe: networkProbe,
      },
      null,
      2
    )
  );
}

void main();
