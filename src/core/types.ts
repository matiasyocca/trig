export type LatLng = [lat: number, lon: number];

/** Metadata from a WiGLE CSV pre-header line ("WigleWifi-1.6,appRelease=…,brand=Bruce,…"). */
export interface CaptureMeta {
  format: string;
  brand?: string;
  app?: string;
  device?: string;
  model?: string;
}

/** One row of a capture: a transmitter heard at a position and time. */
export interface Sighting {
  mac: string;
  ssid: string;
  auth: string;
  type: string;
  /** Epoch seconds, UTC. */
  time: number;
  channel: number;
  freq: number;
  rssi: number;
  lat: number;
  lon: number;
  alt: number;
  accuracy: number;
}

/** A parsed capture file. */
export interface Capture {
  id: string;
  name: string;
  meta: CaptureMeta;
  /** Rows with a usable position and time, sorted by time. */
  sightings: Sighting[];
  /** Rows dropped for lacking a GPS fix or a valid time. */
  skipped: number;
  start: number;
  end: number;
}
