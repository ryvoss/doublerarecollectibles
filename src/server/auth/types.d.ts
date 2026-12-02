import type { AdminIdentity } from "./passportFactory";

declare module "express-session" {
  interface SessionData {
    adminCacheScope?: string;
  }
}

declare global {
  namespace Express {
    interface User extends AdminIdentity {}
  }
}

export {};
