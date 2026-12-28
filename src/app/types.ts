import type { User } from 'firebase/auth';
import type { useAppearance } from '../ui/Appearance';
import type { useInstall } from '../platform/pwa';

export interface AppProps {
  user: User;
  onSignOut(): Promise<void>;
  install: ReturnType<typeof useInstall>;
  theme: ReturnType<typeof useAppearance>;
}
export type Tab = 'home' | 'search' | 'library' | 'profile' | 'artist' | 'mood' | 'details';
