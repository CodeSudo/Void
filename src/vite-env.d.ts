/// <reference types="vite/client" />
import 'react';

declare module 'react' {
  // React 18 forwards inert as a presence attribute.
  interface HTMLAttributes<T> {
    inert?: '';
  }
  interface CSSProperties {
    [name: `--${string}`]: string | number | undefined;
  }
}

declare global {
  interface ImportMetaEnv {
    readonly VITE_FIREBASE_API_KEY: string;
    readonly VITE_FIREBASE_AUTH_DOMAIN: string;
    readonly VITE_FIREBASE_PROJECT_ID: string;
    readonly VITE_FIREBASE_BUCKET: string;
    readonly VITE_SENDER_ID: string;
    readonly VITE_APP_ID: string;
    readonly VITE_MEASURE_ID?: string;
    readonly VITE_HOME_API?: string;
    readonly VITE_YT_API_BASE?: string;
    readonly VITE_PAY_API?: string;
    readonly VITE_SOUNDCLOUD_CLIENT_ID?: string;
    readonly VITE_SOUNDCLOUD_CLIENT_SECRET?: string;
    readonly VITE_QOBUZ_USER_ID?: string;
    readonly VITE_QOBUZ_TOKEN?: string;
  }
}
