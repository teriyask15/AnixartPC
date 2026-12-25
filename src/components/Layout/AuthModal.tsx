import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { KeyRound, LogIn, QrCode, Trash2, UserCheck } from 'lucide-react';
import { Modal } from '../Common/Modal';
import { useApp } from '../../stores/appStore';
import { AnixApi } from '../../api/client';

export const AuthModal: React.FC = () => {
  const { authOpen, setAuthOpen, loginWithAccount, accounts, activeAccount, switchAccount, removeAccount, toast } =
    useApp();

  const [tab, setTab] = useState<'login' | 'qr' | 'token'>('login');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [tokenProfileId, setTokenProfileId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // QR Sign-In state
  const [qrImg, setQrImg] = useState<string>('');
  const [qrPin, setQrPin] = useState<string>('');
  const [qrStatusText, setQrStatusText] = useState('');

  useEffect(() => {
    if (!authOpen || tab !== 'qr') {
      setQrImg('');
      setQrPin('');
      return;
    }
    let cancelled = false;
    let pollTimer: number | null = null;

    (async () => {
      setQrStatusText('Генерация QR-кода...');
      try {
        const res = await AnixApi.auth.qrCreate();
        const key = res?.key;
        const secret = res?.secret;
        const pin = res?.pin;
        if (!key || !secret || cancelled) {
          setQrStatusText('QR-вход временно недоступен сервером. Используйте логин/пароль или токен.');
          return;
        }
        const qrUrl = `https://anixart.tv/sign-in/qr/${key}`;
        const dataUrl = await QRCode.toDataURL(qrUrl, { width: 220, margin: 1 });
        if (cancelled) return;
        setQrImg(dataUrl);
        setQrPin(pin || '');
        setQrStatusText('Отсканируйте QR-код в мобильном приложении Anixart');

        const intervalMs = Math.max(2000, (res.poll_interval || 3) * 1000);
        pollTimer = window.setInterval(async () => {
          try {
            const st = await AnixApi.auth.qrStatus(key, secret);
            if (st?.profile && st?.profileToken?.token) {
              if (pollTimer) clearInterval(pollTimer);
              await loginWithAccount(
                {
                  id: st.profile.id,
                  login: st.profile.login,
                  avatar: st.profile.avatar || '',
                  token: st.profileToken.token,
                  isSponsor: st.profile.is_sponsor,
                },
                st.profile,
              );
            } else if (st?.status === 'declined' || st?.status === 'DECLINED') {
              if (pollTimer) clearInterval(pollTimer);
              setQrStatusText('Вход отклонён на телефоне.');
            } else if (st?.status === 'expired' || st?.status === 'EXPIRED') {
              if (pollTimer) clearInterval(pollTimer);
              setQrStatusText('QR-код истёк. Переоткройте вкладку QR-код.');
            }
          } catch {}
        }, intervalMs);
      } catch {
        if (!cancelled) setQrStatusText('Не удалось создать QR-сессию. Попробуйте вход по паролю или токену.');
      }
    })();

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [authOpen, tab, loginWithAccount]);

  const submitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await AnixApi.auth.signIn(login.trim(), password);
      if (res?.code !== 0 || !res.profile || !res.profileToken?.token) {
        setError('Неверный логин или пароль (или требуется подтверждение в приложении)');
        return;
      }
      await loginWithAccount(
        {
          id: res.profile.id,
          login: res.profile.login,
          avatar: res.profile.avatar || '',
          token: res.profileToken.token,
          isSponsor: res.profile.is_sponsor,
        },
        res.profile,
      );
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка соединения');
    } finally {
      setBusy(false);
    }
  };

  const submitToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const t = tokenInput.trim();
    if (!t) return;
    setBusy(true);
    try {
      const parsedId = tokenProfileId.trim() ? Number(tokenProfileId.trim()) : undefined;
      const res = await AnixApi.auth.verifyToken(t, Number.isFinite(parsedId) ? parsedId : undefined);
      if (res?.code !== 0) {
        setError('Токен недействителен или истёк');
        return;
      }
      if (!res?.profile) {
        setError('Токен рабочий, но не удалось автоматически определить профиль. Укажите ID профиля ниже.');
        return;
      }
      await loginWithAccount(
        {
          id: res.profile.id,
          login: res.profile.login,
          avatar: res.profile.avatar || '',
          token: t,
          isSponsor: res.profile.is_sponsor,
        },
        res.profile,
      );
      setTokenInput('');
      setTokenProfileId('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка проверки токена');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={authOpen} onClose={() => setAuthOpen(false)} title="Аккаунт Anixart" maxWidth="460px">
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--bg-input)] border border-[var(--border)]">
          <button
            type="button"
            onClick={() => setTab('login')}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
              tab === 'login' ? 'bg-[var(--bg-card-hover)] text-[var(--text)]' : 'text-[var(--text-muted)]'
            }`}
          >
            <LogIn size={14} /> Пароль
          </button>
          <button
            type="button"
            onClick={() => setTab('qr')}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
              tab === 'qr' ? 'bg-[var(--bg-card-hover)] text-[var(--text)]' : 'text-[var(--text-muted)]'
            }`}
          >
            <QrCode size={14} /> QR-код
          </button>
          <button
            type="button"
            onClick={() => setTab('token')}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
              tab === 'token' ? 'bg-[var(--bg-card-hover)] text-[var(--text)]' : 'text-[var(--text-muted)]'
            }`}
          >
            <KeyRound size={14} /> Токен
          </button>
        </div>

        {tab === 'login' && (
          <form onSubmit={submitLogin} className="space-y-3">
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Логин или Email</label>
              <input
                required
                autoFocus
                value={login}
                onChange={(e) => setLogin(e.target.value)}
                className="input-field w-full px-3 py-2 text-sm"
                placeholder="Ваш логин Anixart"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Пароль</label>
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-field w-full px-3 py-2 text-sm"
                placeholder="••••••••"
              />
            </div>
            {error && <div className="text-xs text-rose-400">{error}</div>}
            <button type="submit" disabled={busy} className="btn-primary w-full py-2.5 text-sm">
              {busy ? 'Вход...' : 'Войти'}
            </button>
          </form>
        )}

        {tab === 'qr' && (
          <div className="flex flex-col items-center gap-3 py-2">
            {qrImg ? (
              <div className="p-3 bg-white rounded-2xl shadow-lg">
                <img src={qrImg} alt="QR-код для входа" className="w-[200px] h-[200px]" />
              </div>
            ) : (
              <div className="w-[200px] h-[200px] rounded-2xl bg-[var(--bg-card)] border border-[var(--border)] flex items-center justify-center text-xs text-[var(--text-muted)] text-center p-4">
                {qrStatusText}
              </div>
            )}
            {qrPin && (
              <div className="px-4 py-1.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-strong)] text-center">
                <div className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider">PIN-код</div>
                <div className="text-xl font-black tracking-[0.3em] text-[var(--accent)]">{qrPin}</div>
              </div>
            )}
            <div className="text-xs text-[var(--text-secondary)] text-center max-w-xs">{qrStatusText}</div>
          </div>
        )}

        {tab === 'token' && (
          <form onSubmit={submitToken} className="space-y-3">
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Токен сессии Anixart</label>
              <textarea
                required
                rows={3}
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                className="input-field w-full px-3 py-2 text-xs font-mono resize-none"
                placeholder="Вставьте токен профиля..."
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">ID профиля (необязательно)</label>
              <input
                type="number"
                value={tokenProfileId}
                onChange={(e) => setTokenProfileId(e.target.value)}
                className="input-field w-full px-3 py-2 text-xs"
                placeholder="Например: 1330715"
              />
            </div>
            {error && <div className="text-xs text-rose-400">{error}</div>}
            <button type="submit" disabled={busy} className="btn-primary w-full py-2.5 text-sm">
              {busy ? 'Проверка...' : 'Войти по токену'}
            </button>
          </form>
        )}

        {accounts.length > 0 && (
          <div className="pt-3 border-t border-[var(--border)] space-y-2">
            <div className="text-[11px] font-semibold uppercase text-[var(--text-muted)]">Сохранённые аккаунты</div>
            <div className="space-y-1.5">
              {accounts.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border)]"
                >
                  <button
                    type="button"
                    onClick={() => {
                      void switchAccount(a.id);
                      setAuthOpen(false);
                    }}
                    className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <img src={a.avatar} alt="" className="w-7 h-7 rounded-full object-cover bg-[var(--bg-input)]" />
                    <span className="text-sm font-medium truncate">{a.login}</span>
                    {activeAccount?.id === a.id && <UserCheck size={14} className="text-emerald-400 shrink-0" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void removeAccount(a.id);
                      toast(`Аккаунт ${a.login} удалён`, 'info');
                    }}
                    className="p-1.5 text-[var(--text-muted)] hover:text-rose-400 cursor-pointer"
                    title="Удалить аккаунт"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              {activeAccount && (
                <button
                  type="button"
                  onClick={() => {
                    void switchAccount(null);
                    setAuthOpen(false);
                  }}
                  className="btn-ghost w-full py-1.5 text-xs"
                >
                  Выйти в гостевой режим
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
