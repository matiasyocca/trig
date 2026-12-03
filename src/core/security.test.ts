import { describe, expect, it } from 'vitest';
import { SECURITY, securityOf } from './security';

const bucket = (auth: string, type?: string) => SECURITY[securityOf(auth, type)].id;

describe('securityOf', () => {
  it.each([
    // Bruce / ESP32
    ['[OPEN]', 'open'],
    ['[WEP]', 'wep'],
    ['[WPA_PSK]', 'wpa'],
    ['[WPA_WPA2_PSK]', 'wpa'],
    ['[WPA2_PSK]', 'wpa2'],
    ['[WPA2_WPA3_PSK]', 'wpa3'],
    ['[WPA3_PSK]', 'wpa3'],
    ['[WPA2_ENTERPRISE]', 'ent'],
    ['[WAPI_PSK]', 'other'],
    // Android / WiGLE app
    ['[ESS]', 'open'],
    ['[WPA-PSK-TKIP+CCMP][WPA2-PSK-TKIP+CCMP][ESS]', 'wpa'],
    ['[WPA2-PSK-CCMP][RSN-PSK-CCMP][ESS][WPS]', 'wpa2'],
    ['[WPA2-PSK-CCMP][RSN-SAE-CCMP][ESS]', 'wpa3'],
    ['[WPA2-EAP-CCMP][ESS]', 'ent'],
    ['', 'other'],
  ])('%s → %s', (auth, id) => {
    expect(bucket(auth)).toBe(id);
  });

  it('puts non-Wi-Fi transmitters in Other', () => {
    expect(bucket('Misc [LE]', 'BLE')).toBe('other');
  });
});
