import { SessionOptions } from "iron-session";

const secret = process.env.SESSION_SECRET;
if (!secret) {
  throw new Error("SESSION_SECRET environment variable is required");
}

export const sessionOptions: SessionOptions = {
  password: secret,
  cookieName: "gunze_session",
  cookieOptions: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24, // 24 hours
  },
};

export interface SessionData {
  isLoggedIn: boolean;
  username?: string;
}

export interface ScanSessionData {
  isLoggedIn: boolean;
  divisi: string;
}

declare module "iron-session" {
  interface IronSessionData {
    admin: SessionData;
    scan: ScanSessionData;
  }
}
