import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CalendarDays, Download, LogOut, Moon, Pause, Play, Sun } from 'lucide-react';
import { request } from './api';
import { Planner } from './Planner';
import '@fontsource-variable/golos-text';
import './styles.css';

const MIN_PASSWORD_LENGTH = 5;
const SESSION_KEY = 'kontur.session';

function readSession() {
  try {
    const session = JSON.parse(sessionStorage.getItem(SESSION_KEY));
    if (typeof session?.user?.username === 'string' && typeof session.token === 'string' &&
        session.token.length > 0 && Number.isFinite(session.until) && session.until > Date.now()) {
      return session;
    }
  } catch {
    // Unavailable or malformed browser storage is treated as a signed-out session.
  }
  return null;
}

function AuthScreen({ onSession, expired }) {
  const [register, setRegister] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const body = { email: data.get('email'), password: data.get('password') };
    if (register) {
      body.username = data.get('username');
      if ([...body.password].length < MIN_PASSWORD_LENGTH) {
        setError('Пароль должен быть не короче 5 символов.');
        return;
      }
    }
    setError('');
    setPending(true);
    try {
      onSession(await request(register ? '/users' : '/auth/login', { method: 'POST', body }));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="shell auth-layout">
      <div className="auth-intro">
        <p>Планировщик задач</p>
        <strong>Контур</strong>
        <p>Собирай задачи, расставляй приоритеты и выделяй время в календаре.</p>
      </div>
      <section className="panel auth-card" aria-labelledby="auth-title">
        <div className="switcher" aria-label="Вход или регистрация">
          <button type="button" className={!register ? 'active' : ''} aria-pressed={!register} disabled={pending}
            onClick={() => { setRegister(false); setError(''); }}>Вход</button>
          <button type="button" className={register ? 'active' : ''} aria-pressed={register} disabled={pending}
            onClick={() => { setRegister(true); setError(''); }}>Регистрация</button>
        </div>
        <h1 id="auth-title">{register ? 'Создать аккаунт' : 'Вход в аккаунт'}</h1>
        <form className="form" onSubmit={submit}>
          {register && <label>Имя<input name="username" autoComplete="nickname" maxLength={100} placeholder="Как к тебе обращаться" required /></label>}
          <label>Почта<input name="email" type="email" autoComplete="username" maxLength={254} placeholder="name@example.com" required /></label>
          <label>Пароль<input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'}
            minLength={register ? MIN_PASSWORD_LENGTH : undefined} maxLength={1024} placeholder="Введи пароль" required /></label>
          {register && <p className="hint">Минимум {MIN_PASSWORD_LENGTH} символов.</p>}
          {(error || expired) && <p className="form-error" role="alert">{error || expired}</p>}
          <button type="submit" className="button primary wide" disabled={pending}>
            {pending ? 'Подключаемся…' : register ? 'Зарегистрироваться' : 'Войти'}
          </button>
        </form>
      </section>
    </main>
  );
}

function App() {
  const [{ session, expired }, setAuth] = useState(() => ({ session: readSession(), expired: '' }));
  const [theme, setTheme] = useState('light');
  const [motionPaused, setMotionPaused] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);

  useEffect(() => {
    const offerInstall = (event) => { event.preventDefault(); setInstallPrompt(event); };
    const installed = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', offerInstall);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('beforeinstallprompt', offerInstall);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--base').trim();
  }, [theme]);

  function signIn(response) {
    setAuth({
      session: {
        user: { username: response.user.username },
        token: response.access_token,
        until: Date.now() + response.expires_in * 1000,
      },
      expired: '',
    });
  }

  function signOut() {
    setAuth({ session: null, expired: '' });
  }

  const expireSession = useCallback((token) => {
    setAuth((current) => current.session?.token === token
      ? { session: null, expired: 'Сессия истекла. Войди снова, чтобы продолжить.' }
      : current);
  }, []);

  useEffect(() => {
    try {
      if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Sign-in still works while the page is open if storage is disabled.
    }
  }, [session]);

  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(() => expireSession(session.token), Math.max(0, session.until - Date.now()));
    return () => clearTimeout(timer);
  }, [session, expireSession]);

  return (
    <>
      <div className="motion-field" aria-hidden="true" data-paused={motionPaused}>
        <div className="motion-orbit"><span /></div>
        <div className="motion-tile" />
        <div className="motion-rings" />
      </div>
      <header className="site-header">
        <div className="shell topbar">
          <div className="brand"><span className="brand-mark"><CalendarDays size={18} aria-hidden="true" /></span>Контур</div>
          <div className="profile">
            {session && <span className="profile-name">{session.user.username}</span>}
            {installPrompt && <button type="button" className="button quiet icon-only" aria-label="Установить приложение"
              title="Установить приложение" onClick={() => {
                setInstallPrompt(null);
                void installPrompt.prompt().catch(() => {});
              }}><Download size={18} aria-hidden="true" /></button>}
            <button type="button" className="button quiet icon-only motion-toggle"
              aria-label={motionPaused ? 'Запустить анимацию фона' : 'Остановить анимацию фона'}
              title={motionPaused ? 'Запустить анимацию фона' : 'Остановить анимацию фона'}
              onClick={() => setMotionPaused(!motionPaused)}>
              {motionPaused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
            </button>
            <button type="button" className="button quiet icon-only" aria-label={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
              title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
              {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
            </button>
            {session && <button type="button" className="button quiet icon-only sign-out" aria-label="Выйти" title="Выйти" onClick={signOut}>
              <LogOut size={18} aria-hidden="true" />
            </button>}
          </div>
        </div>
      </header>
      {session
        ? <Planner key={session.token} token={session.token} onExpired={expireSession} />
        : <AuthScreen onSession={signIn} expired={expired} />}
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);

if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
