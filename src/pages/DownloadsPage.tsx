import React from 'react';
import { Download, FolderOpen, Play, RotateCw, Trash2, XCircle } from 'lucide-react';
import { useApp } from '../stores/appStore';

function fmtBytes(b: number): string {
  if (!b) return '0 МБ';
  return `${(b / (1024 * 1024)).toFixed(1)} МБ`;
}

export const DownloadsPage: React.FC = () => {
  const { downloads, navigate } = useApp();

  return (
    <div className="p-6 max-w-[1100px] mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold flex items-center gap-2">
          <Download size={20} className="text-[var(--accent)]" /> Загрузки и офлайн-библиотека
        </h1>
        <button
          type="button"
          onClick={() => void window.anix.downloads.openFolder()}
          className="btn-ghost flex items-center gap-1.5 px-3 py-1.5 text-xs"
        >
          <FolderOpen size={14} /> Открыть папку
        </button>
      </div>

      {downloads.length === 0 ? (
        <div className="surface-card p-10 text-center text-sm text-[var(--text-muted)]">
          Список загрузок пуст. Нажмите иконку загрузки рядом с любой серией на странице релиза.
        </div>
      ) : (
        <div className="space-y-3">
          {downloads.map((d) => (
            <div key={d.id} className="surface-card p-4 flex items-center gap-4">
              <img src={d.releaseImage || ''} alt="" className="w-14 h-20 rounded-lg object-cover bg-[var(--bg-input)] shrink-0" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="text-sm font-semibold truncate">{d.releaseTitle}</div>
                <div className="text-xs text-[var(--text-muted)]">
                  {d.episodeName} • {d.typeName} • {d.quality}
                </div>
                <div className="h-1.5 bg-[var(--bg-input)] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${d.status === 'error' ? 'bg-rose-500' : d.status === 'completed' ? 'bg-emerald-500' : 'bg-[var(--accent)]'}`}
                    style={{ width: `${d.percent}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                  <span>
                    {d.status === 'downloading'
                      ? `Загрузка ${d.percent}% • ${fmtBytes(d.downloadedBytes)} (${(d.speedBps / (1024 * 1024)).toFixed(1)} МБ/с)`
                      : d.status === 'completed'
                        ? `Готово • ${fmtBytes(d.downloadedBytes)}`
                        : d.status === 'error'
                          ? `Ошибка: ${d.error || ''}`
                          : d.status}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {d.status === 'completed' && (
                  <button
                    type="button"
                    onClick={() =>
                      navigate({
                        page: 'player',
                        release: { id: d.releaseId, title_ru: d.releaseTitle, image: d.releaseImage },
                        localDownloadId: d.id,
                        localTitle: `${d.releaseTitle} — ${d.episodeName}`,
                      })
                    }
                    className="btn-primary p-2"
                    title="Смотреть офлайн"
                  >
                    <Play size={14} fill="currentColor" />
                  </button>
                )}
                {(d.status === 'downloading' || d.status === 'queued') && (
                  <button
                    type="button"
                    onClick={() => void window.anix.downloads.cancel(d.id)}
                    className="btn-ghost p-2"
                    title="Отменить"
                  >
                    <XCircle size={14} />
                  </button>
                )}
                {(d.status === 'error' || d.status === 'cancelled') && (
                  <button
                    type="button"
                    onClick={() => void window.anix.downloads.retry(d.id)}
                    className="btn-ghost p-2"
                    title="Повторить"
                  >
                    <RotateCw size={14} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void window.anix.downloads.remove(d.id, true)}
                  className="btn-ghost p-2 text-rose-400"
                  title="Удалить"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
