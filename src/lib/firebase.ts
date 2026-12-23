import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { CreatorUser } from '../types';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

// In-memory Bearer session token for SnapThumb Email + Password accounts (never persisted to localStorage)
let inMemorySessionToken: string | null = null;

export function setInMemorySessionToken(token: string | null): void {
  inMemorySessionToken = token && token.startsWith('st_') ? token : null;
}

export function hasActiveEmailSession(): boolean {
  return Boolean(inMemorySessionToken);
}

export function hasAnyAuthSession(): boolean {
  return Boolean(auth.currentUser || inMemorySessionToken);
}

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);

export async function registerWithEmailPassword(payload: {
  email: string;
  password: string;
  displayName?: string;
}): Promise<CreatorUser> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'SnapThumb',
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to create account.');
  }
  setInMemorySessionToken(data.sessionToken ?? null);
  return data.user as CreatorUser;
}

export async function loginWithEmailPassword(payload: {
  email: string;
  password: string;
}): Promise<CreatorUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'SnapThumb',
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Incorrect email or password.');
  }
  setInMemorySessionToken(data.sessionToken ?? null);
  return data.user as CreatorUser;
}

export async function restoreEmailSession(): Promise<CreatorUser | null> {
  try {
    const res = await fetch('/api/auth/session', {
      method: 'GET',
      credentials: 'include',
      headers: {
        'X-Requested-With': 'SnapThumb',
      },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.authenticated && data?.user) {
      setInMemorySessionToken(data.sessionToken ?? null);
      return data.user as CreatorUser;
    }
    setInMemorySessionToken(null);
    return null;
  } catch {
    return null;
  }
}

export const logOut = async () => {
  const currentToken = inMemorySessionToken;
  setInMemorySessionToken(null);
  await Promise.allSettled([
    signOut(auth),
    fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'X-Requested-With': 'SnapThumb',
        ...(currentToken ? { Authorization: `Bearer ${currentToken}` } : {}),
      },
    }),
  ]);
};

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'SnapThumb');

  if (user) {
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  } else if (inMemorySessionToken) {
    headers.set('Authorization', `Bearer ${inMemorySessionToken}`);
  } else {
    throw new Error('Please sign in to save and sync your creator workspace.');
  }

  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, credentials: 'include', headers });
}
