import { useState } from 'react';
import { ArrowRight, Check, Eye, EyeOff, LockKeyhole, Mail, Webhook } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { getApiError } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function Login() {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'register') await register(name, email, password);
      else await login(email, password);
      navigate('/overview', { replace: true });
    } catch (requestError) {
      setError(getApiError(requestError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-brand"><span className="brand-mark"><Webhook size={19} /></span><span>eventflow</span></div>
      <div className="auth-main">
        <section className="auth-story">
          <div className="eyebrow"><span className="eyebrow-line" /> WEBHOOK INFRASTRUCTURE</div>
          <h1>Know every event.<br /><span>Trust every delivery.</span></h1>
          <p>A calm, clear view of your event pipeline — from the first request to the final response.</p>
          <div className="auth-pipeline" aria-label="Event delivery pipeline">
            <div className="pipeline-line" />
            {['Event received', 'Queued reliably', 'Delivered securely'].map((step, index) => (
              <div className="pipeline-step" key={step}>
                <span className={`pipeline-check pipeline-check-${index}`}><Check size={13} /></span>
                <span>{step}</span>
              </div>
            ))}
          </div>
          <div className="auth-note"><LockKeyhole size={14} /> Workspace-scoped by design</div>
        </section>

        <section className="auth-card">
          <div className="auth-card-kicker">WELCOME TO EVENTFLOW</div>
          <h2>{mode === 'login' ? 'Sign in to your workspace' : 'Create your workspace'}</h2>
          <p className="auth-card-subtitle">{mode === 'login' ? 'Use your account credentials to continue.' : 'Start observing your webhook pipeline.'}</p>
          <form onSubmit={handleSubmit}>
            {mode === 'register' && <label className="form-field"><span>Your name</span><input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Alex Morgan" required /></label>}
            <label className="form-field"><span>Email address</span><span className="input-wrap"><Mail size={16} /><input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required /></span></label>
            <label className="form-field"><span>Password</span><span className="input-wrap"><LockKeyhole size={16} /><input type={showPassword ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" minLength={6} required /><button type="button" className="password-toggle" onClick={() => setShowPassword((shown) => !shown)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></span></label>
            {error && <div className="form-error" role="alert">{error}</div>}
            <button className="primary-button auth-submit" type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}<ArrowRight size={16} /></button>
          </form>
          <div className="auth-mode-switch">{mode === 'login' ? 'New to EventFlow?' : 'Already have an account?'} <button onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>{mode === 'login' ? 'Create an account' : 'Sign in'}</button></div>
          <div className="auth-security"><LockKeyhole size={13} /> Your credentials are sent only to your EventFlow API.</div>
        </section>
      </div>
      <footer className="auth-footer"><span>© {new Date().getFullYear()} EventFlow</span><span>Reliable webhooks, observable by default.</span></footer>
    </div>
  );
}
