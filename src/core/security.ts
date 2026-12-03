export interface SecurityClass {
  id: string;
  label: string;
  /** For tight spots: the sidebar legend and the popup. */
  short: string;
  color: string;
}

/**
 * Security buckets, in legend order. Index into this array is a network's `sec`.
 * Warm means weak, cool means strong; WPA2, usually the majority, is the quietest so the rest stand out.
 */
export const SECURITY: readonly SecurityClass[] = [
  { id: 'open', label: 'Open', short: 'Open', color: '#ff8559' },
  { id: 'wep', label: 'WEP', short: 'WEP', color: '#f0a640' },
  { id: 'wpa', label: 'WPA / WPA-WPA2', short: 'WPA', color: '#e3cf78' },
  { id: 'wpa2', label: 'WPA2', short: 'WPA2', color: '#5d80a8' },
  { id: 'wpa3', label: 'WPA3 / WPA2-WPA3', short: 'WPA3', color: '#80d4e2' },
  { id: 'ent', label: 'Enterprise', short: 'Enterprise', color: '#a98ef0' },
  { id: 'other', label: 'Other', short: 'Other', color: '#8a939d' },
];

export const SEC_OPEN = 0;
export const SEC_OTHER = SECURITY.length - 1;

/**
 * Buckets a WiGLE AuthMode string. Handles both Bruce/ESP32 style ("[WPA2_PSK]", "[OPEN]")
 * and Android capability strings from the WiGLE app ("[WPA2-PSK-CCMP][RSN-PSK-CCMP][ESS]").
 */
export function securityOf(auth: string, type = 'WIFI'): number {
  if (type !== 'WIFI') return SEC_OTHER;
  const a = auth.toUpperCase();
  if (/EAP|ENTERPRISE|802\.1X/.test(a)) return 5;
  if (/WPA3|SAE|OWE/.test(a)) return 4;
  if (a.includes('WEP')) return 1;
  if (/WPA(?![23])/.test(a)) return 2; // WPA1 still allowed, alone or mixed with WPA2
  if (/WPA2|RSN/.test(a)) return 3;
  if (a.includes('OPEN') || /^(\[ESS\]|\[IBSS\]|\[WPS\])+$/.test(a)) return SEC_OPEN;
  return SEC_OTHER;
}

export const TYPE_LABELS: Record<string, string> = {
  WIFI: 'Wi-Fi',
  BLE: 'Bluetooth LE',
  BT: 'Bluetooth',
  GSM: 'GSM',
  CDMA: 'CDMA',
  WCDMA: 'WCDMA',
  LTE: 'LTE',
  NR: '5G NR',
};
