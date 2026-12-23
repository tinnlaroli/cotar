import { crc32 } from 'node:zlib';

export interface ZipFile { name: string; data: Buffer; /** AAAA-MM-DD HH:mm */ at: string }

const MAX32 = 0xffffffff;
const MAX16 = 0xffff;

/**
 * ZIP sin compresión (las fotos ya vienen comprimidas), un archivo en memoria a la vez.
 * Usa ZIP64 solo si pasa de 4 GB o de 65 535 archivos. Cada archivo debe medir menos de 4 GB.
 */
export async function* zip(files: AsyncIterable<ZipFile>): AsyncGenerator<Buffer> {
  const central: Buffer[] = [];
  let offset = 0;
  for await (const { name, data, at } of files) {
    const path = Buffer.from(name.normalize('NFC'));
    const [y, mo, d, h, mi] = at.split(/\D/).map(Number) as [number, number, number, number, number];
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0); // versión para extraer
    common.writeUInt16LE(0x0800, 2); // nombres en UTF-8
    common.writeUInt16LE((h << 11) | (mi << 5), 6);
    common.writeUInt16LE(((y - 1980) << 9) | (mo << 5) | d, 8);
    common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(path.length, 22);
    yield Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), common, path]);
    yield data;

    const far = offset >= MAX32;
    const extra = Buffer.alloc(far ? 12 : 0);
    if (far) { extra.writeUInt16LE(1, 0); extra.writeUInt16LE(8, 2); extra.writeBigUInt64LE(BigInt(offset), 4); }
    const head = Buffer.alloc(6);
    head.write('PK\x01\x02', 'latin1');
    head.writeUInt16LE(45, 4);
    if (far) common.writeUInt16LE(45, 0);
    common.writeUInt16LE(extra.length, 24);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(far ? MAX32 : offset, 10);
    central.push(head, common, tail, path, extra);
    offset += 30 + path.length + data.length;
  }

  const count = central.length / 5;
  const directory = Buffer.concat(central);
  yield directory;
  if (offset >= MAX32 || count >= MAX16) {
    const end64 = Buffer.alloc(76);
    end64.write('PK\x06\x06', 0, 'latin1');
    end64.writeBigUInt64LE(44n, 4);
    end64.writeUInt16LE(45, 12); end64.writeUInt16LE(45, 14);
    end64.writeBigUInt64LE(BigInt(count), 24); end64.writeBigUInt64LE(BigInt(count), 32);
    end64.writeBigUInt64LE(BigInt(directory.length), 40); end64.writeBigUInt64LE(BigInt(offset), 48);
    end64.write('PK\x06\x07', 56, 'latin1');
    end64.writeBigUInt64LE(BigInt(offset + directory.length), 64);
    end64.writeUInt32LE(1, 72);
    yield end64;
  }
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(Math.min(count, MAX16), 8); end.writeUInt16LE(Math.min(count, MAX16), 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(Math.min(offset, MAX32), 16);
  yield end;
}

/** Por contenido: el nombre original no se guarda y el formato declarado no hace falta creerlo. */
export function imageExtension(data: Buffer): string {
  if (data.readUInt16BE(0) === 0xffd8) return 'jpg';
  if (data.readUInt32BE(0) === 0x89504e47) return 'png';
  if (data.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return 'heic';
}
