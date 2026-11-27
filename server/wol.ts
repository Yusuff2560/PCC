import dgram from 'node:dgram';
import { normalizeMac } from './validation.ts';

export const MAGIC_PACKET_LENGTH = 102;

/**
 * 6 x 0xFF + 16 x hedef MAC = 102 bayt.
 * Bu fonksiyon ağa çıkmaz; testte yalnızca baytlar doğrulanır.
 */
export function buildMagicPacket(mac: string): Buffer {
  const normalized = normalizeMac(mac);
  const macBytes = Buffer.from(normalized.replace(/:/g, ''), 'hex');
  const packet = Buffer.alloc(MAGIC_PACKET_LENGTH, 0xff);
  for (let index = 0; index < 16; index += 1) {
    macBytes.copy(packet, 6 + index * 6);
  }
  return packet;
}

/**
 * Yalnızca UDP sihirli paketini gönderir. Cihazın açıldığını doğrulamaz.
 */
export async function sendMagicPacket(mac: string, broadcast: string, port: number): Promise<void> {
  const packet = buildMagicPacket(mac);
  const socket = dgram.createSocket('udp4');
  await new Promise<void>((resolve, reject) => {
    socket.once('error', (error) => {
      socket.close();
      reject(error);
    });
    socket.bind(() => {
      try {
        socket.setBroadcast(true);
        socket.send(packet, port, broadcast, (error) => {
          socket.close();
          if (error) reject(error);
          else resolve();
        });
      } catch (error) {
        socket.close();
        reject(error);
      }
    });
  });
}
