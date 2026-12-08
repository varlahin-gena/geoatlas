function isIPv4(s: string): boolean {
  const m = String(s || '')
    .trim()
    .match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  for (let i = 1; i <= 4; i++) {
    if (Number(m[i]) > 255) return false;
  }
  return true;
}

function ipv4ToUint(ip: string): number | null {
  if (!isIPv4(ip)) return null;
  const parts = ip.split('.').map(Number);
  return ((((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0);
}

function uintToIPv4(v: number): string {
  return [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255].join('.');
}

function cidrToRangeLabel(ip: string, bits: number): string | null {
  const startBase = ipv4ToUint(ip);
  if (startBase === null || bits < 0 || bits > 32) return null;
  const hostBits = 32 - bits;
  const mask = bits === 0 ? 0 : (0xffffffff << hostBits) >>> 0;
  const start = (startBase & mask) >>> 0;
  const end = (start | (~mask >>> 0)) >>> 0;
  return `${uintToIPv4(start)}-${uintToIPv4(end)}`;
}

/** IP / CIDR / start-end → lookup params. Empty input → null. */
export function parseIPOrSubnet(
  raw: string,
):
  | { mode: 'ip'; ip: string; label: string }
  | { mode: 'network'; q: string; label: string }
  | { mode: 'pending' }
  | { mode: 'invalid'; message: string }
  | null {
  const v = String(raw || '').trim();
  if (!v) return null;
  if (isIPv4(v)) return { mode: 'ip', ip: v, label: v };

  const cidr = v.match(/^(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})\/(\d{1,2})$/);
  if (cidr) {
    const ip = cidr[1];
    const bits = Number(cidr[2]);
    if (isIPv4(ip) && bits >= 0 && bits <= 32) {
      const range = cidrToRangeLabel(ip, bits);
      if (range) return { mode: 'network', q: range, label: v };
    }
  }

  const range = v.match(
    /^(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})\s*-\s*(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/,
  );
  if (range && isIPv4(range[1]) && isIPv4(range[2])) {
    return { mode: 'network', q: `${range[1]}-${range[2]}`, label: v };
  }

  if (/^[\d./\s-]+$/.test(v)) return { mode: 'pending' };

  return {
    mode: 'invalid',
    message: 'Введите IPv4, CIDR (a.b.c.d/n) или диапазон a.b.c.d-e.f.g.h',
  };
}

export type GeoListParams = { ip?: string; q?: string; limit?: number };

export function resolveGeoSearch(
  textQ: string,
  ipOrSubnet: string,
): {
  params?: GeoListParams;
  ipLabel?: string;
  error?: string;
  pending?: boolean;
  pendingMessage?: string;
} {
  const net = parseIPOrSubnet(ipOrSubnet);
  if (net?.mode === 'pending') {
    return {
      pending: true,
      pendingMessage: 'Допишите IP, CIDR или диапазон — поиск пока ждёт',
    };
  }
  if (net?.mode === 'invalid') return { error: net.message };
  if (net?.mode === 'ip') return { params: { ip: net.ip }, ipLabel: net.label };
  if (net?.mode === 'network') return { params: { q: net.q, limit: 200 }, ipLabel: net.label };

  const q = textQ.trim();
  if (q) return { params: { q, limit: 2000 } };
  return {};
}
