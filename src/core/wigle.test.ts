import { describe, expect, it } from 'vitest';
import { NotWigleError, parseWigleCsv, parseWigleTime, splitCsvLine } from './wigle';

const PRE = 'WigleWifi-1.6,appRelease=v1.17,model=M5Stack GPS Unit,release=v1.17,device=ESP32 M5Stack,brand=Bruce';
const HDR = 'MAC,SSID,AuthMode,FirstSeen,Channel,Frequency,RSSI,CurrentLatitude,CurrentLongitude,AltitudeMeters,AccuracyMeters,RCOIs,MfgrId,Type';

describe('splitCsvLine', () => {
  it('handles quotes, commas and escaped quotes', () => {
    expect(splitCsvLine('a,"b, c","say ""hi""",,d')).toEqual(['a', 'b, c', 'say "hi"', '', 'd']);
  });
});

describe('parseWigleTime', () => {
  it('reads times as UTC', () => {
    expect(parseWigleTime('2026-12-03 00:18:35')).toBe(Date.UTC(2026, 11, 3, 0, 18, 35) / 1000);
    expect(parseWigleTime('garbage')).toBeNaN();
  });
});

describe('parseWigleCsv', () => {
  it('parses a Bruce capture with its pre-header', () => {
    const csv = [PRE, HDR,
      'aa:bb:cc:00:00:02,"Cafe, Free",[OPEN],2026-12-03 00:18:40,6,2437,-70,-27.5,-64.2,180,5,,,WIFI',
      'AA:BB:CC:00:00:01,"Home",[WPA2_PSK],2026-12-03 00:18:35,1,2412,-50,-27.5,-64.2,180,5,,,WIFI',
      ''].join('\r\n');
    const c = parseWigleCsv(csv, 'id1', 'cap.csv');
    expect(c.meta).toMatchObject({ format: 'WigleWifi-1.6', brand: 'Bruce', app: 'v1.17', device: 'ESP32 M5Stack' });
    expect(c.sightings).toHaveLength(2);
    expect(c.sightings[0]).toMatchObject({ mac: 'AA:BB:CC:00:00:01', ssid: 'Home', channel: 1, freq: 2412, rssi: -50, type: 'WIFI' });
    expect(c.sightings[1]).toMatchObject({ mac: 'AA:BB:CC:00:00:02', ssid: 'Cafe, Free', auth: '[OPEN]' });
    expect(c.start).toBeLessThan(c.end);
  });

  it('skips rows without a GPS fix or time', () => {
    const csv = [HDR,
      'AA:00:00:00:00:01,a,[OPEN],2026-12-03 00:00:00,1,2412,-60,0.000000,0.000000,0,0,,,WIFI',
      'AA:00:00:00:00:02,b,[OPEN],1970-01-01 00:00:00,1,2412,-60,-27.5,-64.2,0,0,,,WIFI',
      'AA:00:00:00:00:03,c,[OPEN],2026-12-03 00:00:00,1,2412,-60,,,0,0,,,WIFI',
      'AA:00:00:00:00:04,d,[OPEN],2026-12-03 00:00:01,1,2412,-60,-27.5,-64.2,0,0,,,WIFI'].join('\n');
    const c = parseWigleCsv(csv, 'id', 'x.csv');
    expect(c.sightings.map((s) => s.ssid)).toEqual(['d']);
    expect(c.skipped).toBe(3);
  });

  it('accepts older WiGLE app files without Frequency, and non-Wi-Fi types', () => {
    const csv = ['WigleWifi-1.4,appRelease=2.53,model=Pixel,release=13,device=oriole,display=x,board=x,brand=google',
      'MAC,SSID,AuthMode,FirstSeen,Channel,RSSI,CurrentLatitude,CurrentLongitude,AltitudeMeters,AccuracyMeters,Type',
      '11:22:33:44:55:66,Net,[WPA2-PSK-CCMP][ESS],2025-05-01 10:00:00,11,-61,40.1,-3.7,600,4,WIFI',
      '11:22:33:44:55:77,Tag,Misc [LE],2025-05-01 10:00:05,0,-80,40.1,-3.7,600,4,BLE'].join('\n');
    const c = parseWigleCsv(csv, 'id', 'wigle.csv');
    expect(c.sightings.map((s) => [s.type, s.freq, s.channel])).toEqual([['WIFI', 0, 11], ['BLE', 0, 0]]);
  });

  it('rejects files that are not WiGLE CSVs', () => {
    expect(() => parseWigleCsv('# Alert MAC addresses - one per line\n# aa:bb:cc:dd:ee:ff\n', 'id', 'alert.txt')).toThrow(NotWigleError);
    expect(() => parseWigleCsv('MAC,SSID\nAA,b\n', 'id', 'x.csv')).toThrow(/latitude/);
  });
});
