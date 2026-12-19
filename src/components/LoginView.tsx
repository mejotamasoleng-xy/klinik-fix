/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Eye, EyeOff, Lock, User, AlertCircle } from 'lucide-react';
import { getLockoutState, loginWithCredentials } from '../lib/auth';
import type { AppRole } from '../types';

interface LoginViewProps {
  onLoginSuccess: (role: AppRole) => void;
}

export default function LoginView({ onLoginSuccess }: LoginViewProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [lockoutCountdown, setLockoutCountdown] = useState(0);

  useEffect(() => {
    const checkLockout = () => {
      const state = getLockoutState();
      const now = Date.now();
      if (state.lockedUntil > now) {
        setLockoutCountdown(Math.ceil((state.lockedUntil - now) / 1000));
      } else {
        setLockoutCountdown(0);
      }
    };

    checkLockout();
    const interval = setInterval(checkLockout, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (lockoutCountdown > 0) {
      setErrorMsg(`Sistem terkunci sementara. Mohon tunggu ${lockoutCountdown} detik.`);
      return;
    }

    setLoading(true);
    try {
      const res = await loginWithCredentials(username, password, rememberMe);
      if (res.success && res.role) {
        onLoginSuccess(res.role);
      } else {
        setErrorMsg(res.message || 'Gagal masuk. Periksa kembali username dan password.');
      }
    } catch {
      setErrorMsg('Terjadi kesalahan pada sistem saat memproses login.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4 py-8">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-8">
        {/* General Institutional Header with IMIPAS Emblem */}
        <div className="text-center mb-7 space-y-3">
          <img
            src="/assets/emblem_imipas_icon.png"
            alt="Logo Kementerian Imigrasi dan Pemasyarakatan RI"
            referrerPolicy="no-referrer"
            className="h-20 w-20 mx-auto object-contain select-none"
            onError={(e) => {
              const img = e.currentTarget as HTMLImageElement;
              if (!img.dataset.fallbackTried) {
                img.dataset.fallbackTried = '1';
                img.src = '/assets/emblem_imipas_hd.png';
              }
            }}
          />
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Lapas Dompu
          </h1>
        </div>

        {/* Lockout or Error Alert */}
        {lockoutCountdown > 0 ? (
          <div className="mb-6 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-sm flex items-start gap-3">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="font-semibold">Akses Terkunci Sementara</p>
              <p className="text-xs mt-0.5">
                Batas percobaan salah tercapai. Silakan coba kembali dalam{' '}
                <span className="font-mono font-bold text-sm">{lockoutCountdown}</span> detik.
              </p>
            </div>
          </div>
        ) : errorMsg ? (
          <div className="mb-6 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        ) : null}

        {/* Login Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Username
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                <User className="w-4 h-4" />
              </div>
              <input
                type="text"
                autoComplete="username"
                required
                disabled={loading || lockoutCountdown > 0}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Masukkan username"
                className="w-full min-h-[44px] pl-10 pr-3 py-2.5 text-base sm:text-sm bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-700 dark:focus:ring-amber-500 focus:border-transparent transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Kata Sandi
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                disabled={loading || lockoutCountdown > 0}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan kata sandi"
                className="w-full min-h-[44px] pl-10 pr-11 py-2.5 text-base sm:text-sm bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-700 dark:focus:ring-amber-500 focus:border-transparent transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                tabIndex={-1}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="flex items-center gap-2.5 cursor-pointer text-xs text-slate-600 dark:text-slate-400 py-1">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-slate-800 focus:ring-slate-600"
              />
              <span>Ingat saya di perangkat ini (30 hari)</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={loading || lockoutCountdown > 0}
            className="w-full min-h-[46px] mt-2 py-3 px-4 bg-slate-900 hover:bg-slate-800 active:bg-slate-950 dark:bg-amber-600 dark:hover:bg-amber-500 disabled:bg-slate-300 dark:disabled:bg-slate-800 text-white font-semibold text-sm rounded-xl transition-colors shadow-xs focus:outline-none focus:ring-2 focus:ring-slate-700 dark:focus:ring-amber-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900 flex items-center justify-center gap-2"
          >
            {loading ? <span>Memverifikasi...</span> : <span>Masuk</span>}
          </button>
        </form>

        <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800 text-center">
          <p className="text-[11px] text-slate-400 dark:text-slate-500">
            Lembaga Pemasyarakatan Kelas IIB Dompu
          </p>
        </div>
      </div>
    </div>
  );
}
