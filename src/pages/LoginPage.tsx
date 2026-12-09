import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export function LoginPage() {
  const { status, login, setupAdmin } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const needsSetup = status ? !status.initialized : false;
  const shopName = status?.shopName || 'Shri Sidhi Vinayaka';

  const [name, setName] = useState('Shop Owner');
  const [username, setUsername] = useState('admin');
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loadDemoData, setLoadDemoData] = useState(false);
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
        await setupAdmin({ name, username, email, phone, password, loadDemoData });
        toast.success(`Admin account created for ${shopName}.`);
      } else {
        await login(identifier, password);
        toast.success(`Welcome back to ${shopName}.`);
      }
      navigate('/', { replace: true });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Invalid username or password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F3] flex flex-col justify-center items-center px-4 py-10">
      <div className="w-full max-w-[440px]">
        {/* Shop Identity Header */}
        <div className="text-center mb-8">
          <div className="inline-flex justify-center mb-3">
            <BrandLogo size="lg" tone="dark" />
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#111110] tracking-tight">
            {shopName}
          </h1>
          <p className="mt-1.5 text-xs tracking-widest uppercase text-[#A67C2E] font-medium">
            {status?.tagline || 'Gold & Silver Jewellery Billing System'}
          </p>
        </div>

        {/* Clean White Card with Subtle Gold Accent Top Border */}
        <div className="bg-white border border-[#E5DEC9] border-t-2 border-t-[#A67C2E] p-7 sm:p-9">
          <div className="mb-6">
            <h2 className="font-display text-2xl font-semibold text-[#111110]">
              {needsSetup ? 'Create Admin Account' : 'Admin Login'}
            </h2>
            <p className="mt-1 text-xs text-[#57534E] leading-relaxed">
              {needsSetup
                ? `Set up the administrator credentials for ${shopName}.`
                : 'Enter your Admin username (or email) and password.'}
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mb-5 px-3.5 py-2.5 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA]"
            >
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {needsSetup ? (
              <>
                <div>
                  <label htmlFor="setup-name" className="block text-xs font-medium text-[#1C1917] mb-1.5">
                    Owner Full Name
                  </label>
                  <input
                    id="setup-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F3] border border-[#E5DEC9] text-[#111110] focus:outline-none focus:border-[#A67C2E]"
                    placeholder="e.g. Anand Sharma"
                  />
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="setup-username" className="block text-xs font-medium text-[#1C1917] mb-1.5">
                      Admin Username
                    </label>
                    <input
                      id="setup-username"
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F3] border border-[#E5DEC9] text-[#111110] focus:outline-none focus:border-[#A67C2E]"
                      placeholder="admin"
                    />
                  </div>
                  <div>
                    <label htmlFor="setup-phone" className="block text-xs font-medium text-[#1C1917] mb-1.5">
                      Shop Phone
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
                </div>

                <div>
                  <label htmlFor="setup-email" className="block text-xs font-medium text-[#1C1917] mb-1.5">
                    Admin Email
                  </label>
                  <input
                    id="setup-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F3] border border-[#E5DEC9] text-[#111110] focus:outline-none focus:border-[#A67C2E]"
                    placeholder="owner@shrisidhivinayaka.in"
                  />
                </div>
              </>
            ) : (
              <div>
                <label htmlFor="auth-identifier" className="block text-xs font-medium text-[#1C1917] mb-1.5">
                  Admin Username
                </label>
                <input
                  id="auth-identifier"
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F3] border border-[#E5DEC9] text-[#111110] focus:outline-none focus:border-[#A67C2E]"
                  placeholder="Enter username or email"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-[#1C1917] mb-1.5">
                {needsSetup ? 'Password (min. 8 characters)' : 'Password'}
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
                    Confirm Password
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
                    Load sample demo items &amp; manual rates for testing (removable anytime in Settings).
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
                    ? 'Creating Account…'
                    : 'Logging In…'
                  : needsSetup
                    ? 'Create Admin & Continue'
                    : 'Login'}
              </span>
              <ArrowRight className="w-4 h-4 text-[#D4AF5A]" />
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#F0EAE0] flex items-center gap-2 text-[11.5px] text-[#78716C]">
            <ShieldCheck className="w-4 h-4 text-[#A67C2E] shrink-0" />
            <span>Authorized store administration for {shopName}.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
