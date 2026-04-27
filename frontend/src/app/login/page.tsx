"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { supabase } from "@/lib/supabase";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getRegistrationError(email: string, password: string, confirmPassword: string): string | null {
  if (!EMAIL_REGEX.test(email)) {
    return "Please enter a valid email address.";
  }
  if (password.length < 6) {
    return "Password must be at least 6 characters.";
  }
  if (password !== confirmPassword) {
    return "Passwords do not match.";
  }
  return null;
}

export default function LoginPage() {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errorText, setErrorText] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const mode = new URLSearchParams(window.location.search).get("mode");
    setIsLogin(mode !== "signup");
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedEmail = email.trim();

    if (!trimmedEmail || !password.trim()) {
      setErrorText("Email and password are required.");
      return;
    }

    if (!isLogin) {
      const registrationError = getRegistrationError(trimmedEmail, password, confirmPassword);
      if (registrationError) {
        setErrorText(registrationError);
        return;
      }
    }

    setErrorText(null);
    setIsSubmitting(true);

    try {
      if (isLogin) {
        // --- LOGIN: use server-side API route so cookies are set via Set-Cookie headers ---
        const params = new URLSearchParams(window.location.search);
        const next = params.get("next") || "/studio";

        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: trimmedEmail, password, next }),
        });

        const result = await res.json();

        if (!res.ok) {
          throw new Error(result.error || "Login failed.");
        }

        // Cookies are already set by the API route via Set-Cookie headers.
        // Navigate to the redirect destination.
        window.location.href = result.redirectTo || "/studio";
      } else {
        // --- SIGNUP: call Supabase directly (no protected redirect needed) ---
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
        });
        if (error) throw error;

        if (!data.session?.access_token) {
          setErrorText("Check your email to confirm your account, then log in.");
          setIsSubmitting(false);
          return;
        }

        // If auto-confirm is on and we got a session, log them in via the API route.
        const loginRes = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: trimmedEmail, password, next: "/studio" }),
        });

        const loginResult = await loginRes.json();
        if (!loginRes.ok) {
          throw new Error(loginResult.error || "Failed to set session after signup.");
        }

        window.location.href = loginResult.redirectTo || "/studio";
      }
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : isLogin ? "Login failed." : "Registration failed.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="relative min-h-screen flex flex-col justify-center items-center bg-[#0A0A0A] overflow-hidden">
      {/* Background Image: Frame 001 */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center opacity-60 mix-blend-screen"
        style={{ backgroundImage: "url('/frames/ezgif-frame-001.jpg')" }}
      ></div>
      
      {/* Background dark gradient to blend nicely */}
      <div className="absolute inset-0 z-0 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/60 to-[#0A0A0A]/20"></div>
      
      <div className="relative z-10 w-full max-w-md px-6">
        <div className="mb-8 text-center">
          <Link href="/" className="font-display font-bold text-3xl text-white tracking-tight hover:text-white/80 transition-colors">
            FOLKLORE.AI
          </Link>
        </div>

        <div className="bg-black/60 backdrop-blur-xl border border-white/10 rounded-2xl p-8 shadow-2xl relative overflow-hidden">
           {/* Subtle glow border effect */}
           <div className="absolute -inset-[1px] bg-gradient-to-br from-crimson/30 to-goldenrod/30 rounded-2xl z-0 pointer-events-none opacity-50"></div>
           
           <div className="relative z-10">
              <div className="flex bg-white/5 rounded-lg p-1 mb-8">
                <button 
                  onClick={() => setIsLogin(true)}
                    type="button"
                  className={`flex-1 py-2 text-sm font-medium rounded-md transition-all ${isLogin ? 'bg-white/10 text-white shadow-sm' : 'text-white/50 hover:text-white/80'}`}
                >
                  Log In
                </button>
                <button 
                  onClick={() => setIsLogin(false)}
                    type="button"
                  className={`flex-1 py-2 text-sm font-medium rounded-md transition-all ${!isLogin ? 'bg-white/10 text-white shadow-sm' : 'text-white/50 hover:text-white/80'}`}
                >
                  Sign Up
                </button>
              </div>

              <AnimatePresence mode="wait">
                 <motion.div 
                    key={isLogin ? "login" : "signup"}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                 >
                    <form className="space-y-5" onSubmit={onSubmit}>
                      <div>
                        <label className="block text-xs font-semibold text-white/70 mb-1.5 uppercase tracking-wider">Email</label>
                        <input 
                          type="email"
                          autoComplete="username"
                          value={email}
                          onChange={(event) => setEmail(event.target.value)}
                          placeholder="your_email@domain.com"
                          className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-crimson/50 focus:border-transparent transition-all"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-white/70 mb-1.5 uppercase tracking-wider">Password</label>
                        <input 
                          type="password" 
                          autoComplete={isLogin ? "current-password" : "new-password"}
                          value={password}
                          onChange={(event) => setPassword(event.target.value)}
                          placeholder="••••••••"
                          className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-crimson/50 focus:border-transparent transition-all"
                        />
                      </div>

                      {!isLogin && (
                        <p className="text-xs text-white/55 -mt-1">
                          Use a valid email. Password must be at least 6 characters.
                        </p>
                      )}

                      {!isLogin && (
                        <motion.div 
                          initial={{ opacity: 0, height: 0 }} 
                          animate={{ opacity: 1, height: 'auto' }}
                        >
                          <label className="block text-xs font-semibold text-white/70 mb-1.5 uppercase tracking-wider">Confirm Password</label>
                          <input 
                            type="password" 
                            autoComplete="new-password"
                            value={confirmPassword}
                            onChange={(event) => setConfirmPassword(event.target.value)}
                            placeholder="••••••••"
                            className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-crimson/50 focus:border-transparent transition-all"
                          />
                        </motion.div>
                      )}

                      {isLogin && (
                        <div className="flex justify-end">
                           <a href="#" className="text-xs font-medium text-goldenrod hover:text-goldenrod/80 transition-colors">Forgot password?</a>
                        </div>
                      )}

                       {errorText ? <p className="text-sm text-rose-300">{errorText}</p> : null}

                      <button 
                         type="submit"
                         disabled={isSubmitting}
                         className="w-full py-3.5 mt-4 font-bold text-white bg-gradient-to-r from-crimson to-goldenrod rounded-xl hover:shadow-[0_0_20px_rgba(217,56,41,0.4)] transition-all transform hover:scale-[1.02]"
                      >
                         {isSubmitting
                          ? isLogin
                            ? "Signing in..."
                            : "Creating account..."
                          : isLogin
                            ? "Enter The Studio"
                            : "Create New Account"}
                      </button>
                    </form>
                 </motion.div>
              </AnimatePresence>
           </div>
        </div>
      </div>
    </main>
  );
}
