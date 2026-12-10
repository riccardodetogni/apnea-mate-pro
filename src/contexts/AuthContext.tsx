import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from "react";
import { User, Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { getLastPushToken, isNative, onResume } from "@/lib/platform";
import { ensureProfile } from "@/lib/ensureProfile";
import { signupEmailRedirect } from "@/lib/authEmail";
import { authErrorCode } from "@/lib/authErrors";
import { getLanguage } from "@/lib/i18n";

interface SignUpMetadata {
  name: string;
  lastName: string;
  birthDate: string; // YYYY-MM-DD
}

interface SignUpResult {
  error: Error | null;
  /** The address already has a confirmed account; no email was sent. */
  alreadyRegistered: boolean;
}

/** Outcome of signing in with the credentials kept from an in-app sign-up. */
export type PendingSignupResult = "signed_in" | "not_confirmed" | "none" | "failed";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signUp: (email: string, password: string, metadata?: SignUpMetadata) => Promise<SignUpResult>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  completePendingSignup: () => Promise<PendingSignupResult>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/**
 * The credentials of an in-app sign-up, kept in memory only (never persisted)
 * until the address is confirmed. If the user confirms through the emailed link
 * rather than the code, the link finishes in the browser and the app never
 * hears about it; with these the app signs itself in as soon as it is back in
 * the foreground. Dropped after an hour, when the code would have expired too.
 */
const PENDING_SIGNUP_TTL_MS = 60 * 60 * 1000;
let pendingSignup: { email: string; password: string; expiresAt: number } | null = null;
let pendingSignupAttempt: Promise<PendingSignupResult> | null = null;

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const sessionRef = useRef<Session | null>(null);
  // ensure_profile + language sync once per signed-in user, not on every
  // INITIAL_SESSION/getSession pair or hourly TOKEN_REFRESHED.
  const ensuredForUserId = useRef<string | null>(null);

  useEffect(() => {
    const applySession = (next: Session | null) => {
      sessionRef.current = next;
      setSession(next);
      setUser(next?.user ?? null);
      setLoading(false);

      const userId = next?.user?.id ?? null;
      if (userId) pendingSignup = null;
      if (userId && ensuredForUserId.current !== userId) {
        ensuredForUserId.current = userId;
        // Defer: never call Supabase synchronously inside the auth callback.
        setTimeout(() => { void ensureProfile(); }, 0);
      }
      if (!userId) ensuredForUserId.current = null;
    };

    // Set up auth state listener FIRST
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, next) => applySession(next)
    );

    // THEN check for existing session
    supabase.auth.getSession().then(({ data: { session: current } }) => applySession(current));

    // Back from the mail app / Safari after an in-app sign-up: if the address
    // was confirmed through the link, sign in now.
    const offResume = onResume(() => {
      if (!sessionRef.current && pendingSignup) void completePendingSignup();
    });

    return () => {
      subscription.unsubscribe();
      offResume();
    };
  }, []);

  const signUp = async (email: string, password: string, metadata?: SignUpMetadata) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: signupEmailRedirect(),
        data: {
          // Seeds profiles.preferred_language when the profile row is created.
          preferred_language: getLanguage(),
          ...(metadata && {
            name: metadata.name,
            last_name: metadata.lastName,
            birth_date: metadata.birthDate,
          }),
        },
      },
    });

    // With email confirmation on, Supabase does not reveal an existing account
    // as an error: it returns a user with no identities and sends nothing.
    const alreadyRegistered =
      authErrorCode(error) === "user_already_exists" ||
      (!error && !!data.user && data.user.identities?.length === 0);

    if (!error && !alreadyRegistered && isNative) {
      pendingSignup = { email, password, expiresAt: Date.now() + PENDING_SIGNUP_TTL_MS };
    }

    return { error: alreadyRegistered ? null : (error as Error | null), alreadyRegistered };
  };

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    return { error: error as Error | null };
  };

  const signOut = async () => {
    pendingSignup = null;
    // Revoke the push token BEFORE signing out: revoke_push_token is an
    // authenticated RPC, so once the JWT is gone the row would be stranded and
    // this device would keep receiving the previous user's notifications.
    try {
      const token = getLastPushToken();
      if (token) await supabase.rpc("revoke_push_token", { p_token: token });
    } catch {
      /* non-fatal — never block logout on push cleanup */
    }
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider
      value={{ user, session, loading, signUp, signIn, signOut, completePendingSignup }}
    >
      {children}
    </AuthContext.Provider>
  );
};

/**
 * Sign in with the credentials kept from an in-app sign-up. Concurrent callers
 * (app resume, the deep link from /email-confirmed, the "already confirmed"
 * button) share one attempt.
 */
function completePendingSignup(): Promise<PendingSignupResult> {
  if (pendingSignupAttempt) return pendingSignupAttempt;
  if (!pendingSignup || Date.now() > pendingSignup.expiresAt) {
    pendingSignup = null;
    return Promise.resolve("none");
  }
  const { email, password } = pendingSignup;
  pendingSignupAttempt = supabase.auth
    .signInWithPassword({ email, password })
    .then(({ error }): PendingSignupResult => {
      if (!error) return "signed_in";
      return authErrorCode(error) === "email_not_confirmed" ? "not_confirmed" : "failed";
    })
    .catch((): PendingSignupResult => "failed")
    .finally(() => {
      pendingSignupAttempt = null;
    });
  return pendingSignupAttempt;
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
