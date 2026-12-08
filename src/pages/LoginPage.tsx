import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { SafeImage } from '../components/SafeImage';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const HERO_IMG = '/src/assets/images/login_hero_jewellery_1796730801379.jpg';

export function LoginPage() {
  const { status, login, setupAdmin } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const needsSetup = status ? !status.initialized : false;

  const [name, setName] = useState('Shop Owner');
  const [email, setEmail] = useState('admin@goldcraftjewellers.in');
  const [phone, setPhone] = useState('+91 98200 11223');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loadDemoData, setLoadDemoData] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (needsSetup) {
      if (password.length < 8) {
        setErrorMsg('Please choose a password of at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (needsSetup) {
        await setupAdmin({ name, email, phone, password, loadDemoData });
        toast.success(
          loadDemoData
            ? 'Admin account created with clearly labelled demo data.'
            : 'Admin account created. Welcome to GoldCraft.'
        );
      } else {
        await login(email, password);
        toast.success('Signed in to GoldCraft.');
      }
      navigate('/', { replace: true });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Authentication failed. Please verify your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#FAF8F3]">
      {/* Left Editorial Photography Panel */}
      <div className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 bg-[#111110] flex-col justify-between overflow-hidden">
        <SafeImage
          src={HERO_IMG}
          alt="Handcrafted 22K Indian gold bridal necklace and carved bangles on obsidian stone"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0D0C0B]/92 via-[#0D0C0B]/35 to-[#0D0C0B]/55" />

        <div className="relative z-10 p-12">
          <BrandLogo size="lg" tone="light" />
        </div>

        <div className="relative z-10 p-12 max-w-xl">
          <p className="text-xs tracking-widest text-[#D4AF5A] mb-3 font-medium">
            {status?.shopName || 'GoldCraft Jewellers'} · India
          </p>
          <h1 className="font-display text-5xl font-semibold text-[#FAF8F3] leading-[1.08] tracking-tight">
            Precision billing for fine gold and silver.
          </h1>
          <p className="mt-4 text-[15px] text-[#D6D1C6] leading-relaxed">
            Generate GST-compliant jewellery invoices in under a minute, preserve historical bullion rates, manage stock by gram weight, and issue secure customer e-bills.
          </p>
          <div className="mt-8 pt-6 border-t border-white/15 flex items-center gap-6 text-xs text-[#C8C3B8]">
            <span>24K · 22K · 20K · 18K Gold</span>
            <span aria-hidden="true">·</span>
            <span>999 &amp; 925 Fine Silver</span>
            <span aria-hidden="true">·</span>
            <span>INR ₹ Tabular Ledger</span>
          </div>
        </div>
      </div>

      {/* Right Authentication Form Panel */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center px-6 sm:px-12 lg:px-14 py-12 bg-white border-l border-[#E5DEC9]">
        <div className="w-full max-w-md mx-auto">
          <div className="lg:hidden mb-8">
            <BrandLogo size="lg" tone="dark" />
          </div>

          <div className="mb-8">
            <p className="text-xs font-medium text-[#A67C2E] mb-2">
              {needsSetup ? 'First-Run Shop Setup' : 'Authorized Staff Access'}
            </p>
            <h2 className="font-display text-4xl font-semibold text-[#111110] leading-tight">
              {needsSetup ? 'Create Owner Account' : 'Sign In'}
            </h2>
            <p className="mt-2 text-sm text-[#57534E] leading-relaxed">
              {needsSetup
                ? 'No administrator account exists yet. Claim ownership of this GoldCraft installation by setting your email and password.'
                : 'Enter your registered staff credentials to access billing, rates, customers, and inventory.'}
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mb-6 px-4 py-3 text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA]"
            >
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {needsSetup && (
              <div>
                <label htmlFor="setup-name" className="block text-xs font-medium text-[#1C1917] mb-1.5">
                  Owner full name
                </label>
                <input
                  id="setup-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F3] border border-[#E5DEC9] text-[#111110] focus:outline-none focus:border-[#A67C2E]"
                  placeholder="e.g. Rajesh Verma"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#1C1917] mb-1.5">
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F3] border border-[#E5DEC9] text-[#111110] focus:outline-none focus:border-[#A67C2E]"
                placeholder="admin@goldcraftjewellers.in"
              />
            </div>

            {needsSetup && (
              <div>
                <label htmlFor="setup-phone" className="block text-xs font-medium text-[#1C1917] mb-1.5">
                  Shop contact number
                </label>
                <input
                  id="setup-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F3] border border-[#E5DEC9] text-[#111110] focus:outline-none focus:border-[#A67C2E]"
                  placeholder="+91 98200 11223"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-[#1C1917] mb-1.5">
                {needsSetup ? 'Choose admin password (min. 8 characters)' : 'Password'}
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 pr-10 text-sm bg-[#FAF8F3] border border-[#E5DEC9] text-[#111110] focus:outline-none focus:border-[#A67C2E]"
                  placeholder="Enter password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#78716C] hover:text-[#111110]"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {needsSetup && (
              <>
                <div>
                  <label htmlFor="setup-confirm" className="block text-xs font-medium text-[#1C1917] mb-1.5">
                    Confirm password
                  </label>
                  <input
                    id="setup-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F3] border border-[#E5DEC9] text-[#111110] focus:outline-none focus:border-[#A67C2E]"
                    placeholder="Re-enter password"
                  />
                </div>

                <label className="flex items-start gap-2.5 pt-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={loadDemoData}
                    onChange={(e) => setLoadDemoData(e.target.checked)}
                    className="mt-1 accent-[#A67C2E]"
                  />
                  <span className="text-xs text-[#57534E] leading-relaxed">
                    Populate clearly labelled <strong className="text-[#1C1917]">demo data</strong> (sample customers, gold &amp; silver catalogue, manual historical rates, and 4 bills). Removable anytime in Shop Settings.
                  </span>
                </label>
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium bg-[#111110] text-[#FAF8F3] hover:bg-[#2A2823] transition-colors disabled:opacity-50"
            >
              <span>
                {submitting
                  ? needsSetup
                    ? 'Creating Owner Account…'
                    : 'Signing In…'
                  : needsSetup
                    ? 'Claim Admin Account'
                    : 'Sign In to Dashboard'}
              </span>
              <ArrowRight className="w-4 h-4 text-[#D4AF5A]" />
            </button>
          </form>

          <div className="mt-8 pt-6 border-t border-[#E5DEC9] flex items-start gap-2.5 text-xs text-[#78716C]">
            <ShieldCheck className="w-4 h-4 text-[#A67C2E] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Passwords are salted and hashed with bcrypt on the server. Session tokens stay strictly in memory with role-based access control.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
