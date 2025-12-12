import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

type Mode = 'login' | 'register';

export const LoginPage = () => {
  const { login, register, user } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const title = useMemo(
    () => (mode === 'login' ? 'Войдите в аккаунт' : 'Создайте аккаунт'),
    [mode],
  );

  const description = useMemo(
    () =>
      mode === 'login'
        ? 'Введите email и пароль, чтобы продолжить.'
        : 'Заполните поля, чтобы создать новый аккаунт.',
    [mode],
  );

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register(name, email, password);
      }
      navigate('/');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Не удалось выполнить запрос, попробуйте еще раз.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (user) {
      navigate('/');
    }
  }, [navigate, user]);

  return (
    <div className="page">
      <div className="gradient-bg" />
      <div className="auth-card">
        <div className="auth-card__left">
          <p className="eyebrow">Messenger</p>
          <h1>{title}</h1>
          <p className="muted">{description}</p>
          <div className="toggle">
            <button
              type="button"
              className={mode === 'login' ? 'toggle__btn active' : 'toggle__btn'}
              onClick={() => setMode('login')}
            >
              Вход
            </button>
            <button
              type="button"
              className={mode === 'register' ? 'toggle__btn active' : 'toggle__btn'}
              onClick={() => setMode('register')}
            >
              Регистрация
            </button>
          </div>
        </div>
        <div className="auth-card__form">
          <form onSubmit={handleSubmit}>
            {mode === 'register' && (
              <label className="field">
                <span>Имя</span>
                <input
                  type="text"
                  placeholder="Ваше имя"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  minLength={2}
                />
              </label>
            )}
            <label className="field">
              <span>Email</span>
              <input
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
            <label className="field">
              <span>Пароль</span>
              <input
                type="password"
                placeholder="Минимум 6 символов"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
              />
            </label>

            {error && <div className="error">{error}</div>}

            <button className="primary-btn" type="submit" disabled={submitting}>
              {submitting
                ? 'Отправляем...'
                : mode === 'login'
                  ? 'Войти'
                  : 'Создать аккаунт'}
            </button>
          </form>
          <p className="hint">
            Если у вас уже есть аккаунт, выберите вкладку «Вход». Иначе переключитесь на
            «Регистрация» и создайте новый.
          </p>
        </div>
      </div>
    </div>
  );
};
