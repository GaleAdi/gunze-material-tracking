import { SessionOptions } from "iron-session";
import { ScanSessionData } from "./session";

export const scanSessionOptions: SessionOptions = {
  password: process.env.SESSION_SECRET!,
  cookieName: "scan_session",
  cookieOptions: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 8, // 8 hours
  },
};

export const VALID_DIVISI = ["TWISTING", "DYEING", "WINDING", "INSPEKSI", "GUDANG"] as const;

export function getPinEnv(divisi: string): string | undefined {
  return process.env[`PIN_${divisi}`];
}
