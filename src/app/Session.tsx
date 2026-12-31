import type { User } from 'firebase/auth';
import { FirebaseError } from 'firebase/app';
import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { auth } from '../platform/firebase';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  onAuthStateChanged,
} from 'firebase/auth';
import { AuthScreen, SignedOutScreen, type AuthMode } from '../account/Auth';
import { registerSW, useInstall } from '../platform/pwa';
import { useAppearance } from '../ui/Appearance';
import { parseShareHash } from '../domain/userdata';

// Load the player and Firestore only after the account is known.
const Player = lazy(() => import('./App'));

const AUTH_ERRORS: Record<string, string> = {
  'auth/invalid-credential': 'That email and password don’t match.',
  'auth/invalid-login-credentials': 'That email and password don’t match.',
  'auth/user-not-found': 'That email and password don’t match.',
  'auth/wrong-password': 'That email and password don’t match.',
  'auth/email-already-in-use': 'An account with this email already exists. Try logging in instead.',
  'auth/weak-password': 'Choose a password with at least 6 characters.',
  'auth/invalid-email': 'That doesn’t look like a valid email address.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/network-request-failed': 'Couldn’t reach the server. Check your connection and try again.',
};

// Keep account-specific state inside a player that is unmounted on account changes.
function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [mode, setMode] = useState<AuthMode | 'signedout'>('login');
  const signingOut = useRef(false);
  const install = useInstall();
  const theme = useAppearance();

  useEffect(() => {
    registerSW();
  }, []);
  useEffect(
    () =>
      onAuthStateChanged(auth, (next) => {
        setUser(next);
        setMode(!next && signingOut.current ? 'signedout' : 'login');
        signingOut.current = false;
      }),
    [],
  );

  const submitAuth = async (action: AuthMode, email: string, password: string) => {
    try {
      if (action === 'signup') await createUserWithEmailAndPassword(auth, email, password);
      else await signInWithEmailAndPassword(auth, email, password);
      return null;
    } catch (e) {
      return (e instanceof FirebaseError && AUTH_ERRORS[e.code]) || 'Something went wrong. Please try again.';
    }
  };

  const submitReset = async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email);
      return null;
    } catch (e) {
      if (e instanceof FirebaseError && e.code === 'auth/user-not-found') return null;
      return (
        (e instanceof FirebaseError && AUTH_ERRORS[e.code]) || 'We couldn’t send the email. Please try again.'
      );
    } // never reveal which emails have accounts
  };

  const logout = async () => {
    signingOut.current = true;
    try {
      await signOut(auth);
    } catch {
      signingOut.current = false;
      toast.error('Couldn’t sign out. Try again.');
    }
  };

  const splash = (
    <div className="splash" role="status">
      <span>void</span>
    </div>
  );
  if (user === undefined) return splash;
  if (user)
    return (
      <Suspense fallback={splash}>
        <Player key={user.uid} user={user} onSignOut={logout} install={install} theme={theme} />
      </Suspense>
    );
  if (mode === 'signedout')
    return <SignedOutScreen onLogin={() => setMode('login')} onSignup={() => setMode('signup')} />;
  return (
    <AuthScreen
      mode={mode}
      setMode={setMode}
      onSubmit={submitAuth}
      onReset={submitReset}
      notice={
        window.location.hash.startsWith('#/song?')
          ? 'Log in to view this song.'
          : window.location.hash.startsWith('#/room/')
            ? 'Log in to review this listening room invitation.'
            : window.location.hash.startsWith('#/join/')
              ? 'Log in to review your collaborative playlist invitation.'
              : parseShareHash(window.location.hash)
                ? 'Log in to open the playlist someone shared with you.'
                : ''
      }
    />
  );
}

class ErrorBoundary extends React.Component<React.PropsWithChildren> {
  state: { err: Error | null } = { err: null };
  static getDerivedStateFromError(err: Error) {
    return { err };
  }
  componentDidCatch(err: Error, info: React.ErrorInfo) {
    console.error('Void crashed:', err, info?.componentStack);
  }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="crash">
        <h1>Something broke</h1>
        <p>{String(this.state.err?.message || this.state.err)}</p>
        <button className="btn pri" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}

export default function Root() {
  return (
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}
