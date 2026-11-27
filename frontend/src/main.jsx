import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CalendarDays, LogOut } from 'lucide-react';
import { request } from './api';
import { Planner } from './Planner';
import './styles.css';

const MIN_PASSWORD_LENGTH = 5;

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
      <section className="auth-art">
        <h1>Твои задачи.<br /><em>Твоё время.</em></h1>
        <div className="art-frame" aria-hidden="true">
          <div className="art-head"><span /><span /><span /></div>
          <div className="art-timeline">
            <span>09:00</span><span>10:00</span><span>11:00</span><span>12:00</span><span>13:00</span>
            <i className="art-block art-a" /><i className="art-block art-b" /><i className="art-block art-c" />
          </div>
        </div>
      </section>
      <section className="panel auth-card" aria-labelledby="auth-title">
        <div className="switcher" aria-label="Вход или регистрация">
          <button type="button" className={!register ? 'active' : ''} aria-pressed={!register} disabled={pending}
            onClick={() => { setRegister(false); setError(''); }}>Вход</button>
          <button type="button" className={register ? 'active' : ''} aria-pressed={register} disabled={pending}
            onClick={() => { setRegister(true); setError(''); }}>Регистрация</button>
        </div>
        <h2 id="auth-title">{register ? 'Создать аккаунт' : 'Вход в аккаунт'}</h2>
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
  const [session, setSession] = useState(null);
  const [expired, setExpired] = useState('');

  function signIn(response) {
    setExpired('');
    setSession({ user: response.user, token: response.access_token, until: Date.now() + response.expires_in * 1000 });
  }

  function signOut() {
    setExpired('');
    setSession(null);
  }

  function expireSession(token) {
    setSession((current) => current?.token === token ? null : current);
    setExpired('Сессия истекла. Войди снова, чтобы продолжить.');
  }

  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(() => expireSession(session.token), Math.max(0, session.until - Date.now()));
    return () => clearTimeout(timer);
  }, [session]);

  return (
    <>
      <header className="site-header">
        <div className="shell topbar">
          <div className="brand"><span className="brand-mark"><CalendarDays size={20} aria-hidden="true" /></span><span>Контур<span className="brand-dot">.</span></span></div>
          {session && <div className="profile">
            <span className="avatar" aria-hidden="true">{[...session.user.username.trim()][0]?.toUpperCase() || 'К'}</span>
            <span className="profile-name">{session.user.username}</span>
            <button type="button" className="button quiet sign-out" onClick={signOut}><LogOut size={16} aria-hidden="true" /> Выйти</button>
          </div>}
        </div>
      </header>
      {session
        ? <Planner key={session.token} token={session.token} onExpired={() => expireSession(session.token)} />
        : <AuthScreen onSession={signIn} expired={expired} />}
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
