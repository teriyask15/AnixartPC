import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import type { Anime4KPreset } from '../api/types';
import { renderAnime4K } from './anime4kRenderer';

export interface VideoEngineHandle {
  play: () => Promise<void>;
  pause: () => void;
  togglePlay: () => void;
  seek: (time: number) => void;
  setVolume: (v: number) => void;
  setPlaybackRate: (r: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  isPaused: () => boolean;
}

interface VideoEngineProps {
  src: string | null;
  type: 'hls' | 'mp4' | 'iframe' | 'unknown';
  startTime?: number;
  autoPlay?: boolean;
  volume?: number;
  playbackRate?: number;
  anime4kPreset?: Anime4KPreset;
  brightness?: number;
  contrast?: number;
  saturation?: number;
  ambientGlow?: boolean;
  fitMode?: 'contain' | 'cover' | 'fill';
  className?: string;
  onTimeUpdate?: (time: number, duration: number, bufferedEnd: number) => void;
  onPlayState?: (playing: boolean) => void;
  onEnded?: () => void;
  onError?: (msg: string) => void;
  onReady?: () => void;
  engineRef?: React.MutableRefObject<VideoEngineHandle | null>;
}

export const VideoEngine: React.FC<VideoEngineProps> = ({
  src,
  type,
  startTime = 0,
  autoPlay = true,
  volume = 0.8,
  playbackRate = 1,
  anime4kPreset = 'off',
  brightness = 1,
  contrast = 1,
  saturation = 1,
  ambientGlow = false,
  fitMode = 'contain',
  className = '',
  onTimeUpdate,
  onPlayState,
  onEnded,
  onError,
  onReady,
  engineRef,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const playbackRateRef = useRef(playbackRate);
  const volumeRef = useRef(volume);
  const [anime4kActive, setAnime4kActive] = useState(false);

  playbackRateRef.current = playbackRate;
  volumeRef.current = volume;

  const applyMediaProps = (video: HTMLVideoElement) => {
    const safeRate = Math.max(0.25, Math.min(5, Number(playbackRateRef.current) || 1));
    const safeVol = Math.max(0, Math.min(1, Number(volumeRef.current)));
    video.preservesPitch = true;
    video.defaultPlaybackRate = safeRate;
    video.playbackRate = safeRate;
    if (Number.isFinite(safeVol)) {
      video.volume = safeVol;
    }
  };

  // Expose imperative handle
  useEffect(() => {
    if (!engineRef) return;
    engineRef.current = {
      play: async () => {
        try {
          await videoRef.current?.play();
        } catch {}
      },
      pause: () => videoRef.current?.pause(),
      togglePlay: () => {
        const v = videoRef.current;
        if (!v) return;
        if (v.paused) void v.play().catch(() => {});
        else v.pause();
      },
      seek: (time: number) => {
        const v = videoRef.current;
        if (!v) return;
        const dur = Number.isFinite(v.duration) ? v.duration : time + 1;
        v.currentTime = Math.max(0, Math.min(dur, time));
      },
      setVolume: (vol: number) => {
        if (videoRef.current) videoRef.current.volume = Math.max(0, Math.min(1, vol));
      },
      setPlaybackRate: (rate: number) => {
        playbackRateRef.current = rate;
        if (videoRef.current) {
          const safe = Math.max(0.25, Math.min(5, Number(rate) || 1));
          videoRef.current.preservesPitch = true;
          videoRef.current.defaultPlaybackRate = safe;
          videoRef.current.playbackRate = safe;
        }
      },
      getCurrentTime: () => videoRef.current?.currentTime ?? 0,
      getDuration: () => videoRef.current?.duration ?? 0,
      isPaused: () => videoRef.current?.paused ?? true,
    };
    return () => {
      engineRef.current = null;
    };
  }, [engineRef]);

  // Attach HLS or native MP4
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src || type === 'iframe') return;

    hlsRef.current?.destroy();
    hlsRef.current = null;

    const applyStartAndPlay = () => {
      if (startTime > 0 && Number.isFinite(startTime)) {
        const seekToTarget = () => {
          if (Math.abs(video.currentTime - startTime) > 1.5) {
            try {
              video.currentTime = startTime;
            } catch {}
          }
        };
        if (video.readyState === 0) {
          video.addEventListener('loadedmetadata', seekToTarget, { once: true });
        } else {
          seekToTarget();
        }
      }
      applyMediaProps(video);
      onReady?.();
      if (autoPlay) {
        void video.play().catch(() => {});
      }
    };

    const isHls = type === 'hls' || src.toLowerCase().includes('.m3u8');
    if (isHls && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: 30,
        backBufferLength: 30,
        startPosition: startTime > 0 && Number.isFinite(startTime) ? startTime : -1,
      });
      hlsRef.current = hls;
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        applyStartAndPlay();
      });
      let networkRetries = 0;
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            networkRetries += 1;
            if (networkRetries <= 3) {
              hls.startLoad();
            } else {
              onError?.(`Ошибка сети HLS: ${data.details}`);
            }
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
          } else {
            onError?.(`Ошибка HLS: ${data.details}`);
          }
        }
      });
    } else {
      video.src = src;
      const onMeta = () => applyStartAndPlay();
      video.addEventListener('loadedmetadata', onMeta, { once: true });
      return () => {
        video.removeEventListener('loadedmetadata', onMeta);
      };
    }

    return () => {
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
  }, [src, type]);

  // Sync volume & playback rate without reloading stream
  useEffect(() => {
    if (videoRef.current) videoRef.current.volume = Math.max(0, Math.min(1, volume));
  }, [volume]);

  useEffect(() => {
    if (videoRef.current) {
      const safe = Math.max(0.25, Math.min(5, Number(playbackRate) || 1));
      videoRef.current.preservesPitch = true;
      videoRef.current.defaultPlaybackRate = safe;
      videoRef.current.playbackRate = safe;
    }
  }, [playbackRate]);

  // Optional Anime4K WebGPU pipeline with proper canvas resolution & clean abort lifecycle
  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (anime4kPreset === 'off' || type === 'iframe' || !src || !video || !canvas || !('gpu' in navigator)) {
      setAnime4kActive(false);
      return;
    }

    let controller: AbortController | null = null;
    let activeSize = '';
    let unmounted = false;

    const stopSession = () => {
      setAnime4kActive(false);
      controller?.abort();
      controller = null;
      activeSize = '';
    };

    const startIfReady = () => {
      if (unmounted) return;
      if (video.readyState < video.HAVE_CURRENT_DATA || !video.videoWidth || !video.videoHeight) {
        return;
      }
      const nextSize = `${video.videoWidth}x${video.videoHeight}`;
      if (controller && activeSize === nextSize) return;

      stopSession();
      const session = new AbortController();
      controller = session;
      activeSize = nextSize;

      const handleErr = (err: unknown) => {
        if (session.signal.aborted || unmounted) return;
        console.warn('[Anime4K] Disabled:', err);
        stopSession();
      };

      void renderAnime4K(video, canvas, anime4kPreset, {
        signal: session.signal,
        onFrame: () => {
          if (!session.signal.aborted && !unmounted) {
            setAnime4kActive(true);
          }
        },
        onError: handleErr,
      }).catch(handleErr);
    };

    video.addEventListener('loadeddata', startIfReady);
    video.addEventListener('canplay', startIfReady);
    video.addEventListener('resize', startIfReady);
    startIfReady();

    return () => {
      unmounted = true;
      video.removeEventListener('loadeddata', startIfReady);
      video.removeEventListener('canplay', startIfReady);
      video.removeEventListener('resize', startIfReady);
      stopSession();
    };
  }, [anime4kPreset, src, type]);

  if (type === 'iframe' && src) {
    return (
      <div className={`relative w-full h-full bg-black ${className}`}>
        <iframe
          src={src}
          allowFullScreen
          allow="autoplay; fullscreen; picture-in-picture"
          className="w-full h-full border-0"
          title="Встроенный плеер"
        />
      </div>
    );
  }

  const filterStyle =
    brightness !== 1 || contrast !== 1 || saturation !== 1
      ? `brightness(${brightness}) contrast(${contrast}) saturate(${saturation})`
      : undefined;

  const fitClass =
    fitMode === 'cover' ? 'object-cover' : fitMode === 'fill' ? 'object-fill' : 'object-contain';

  return (
    <div className={`relative w-full h-full bg-black overflow-hidden ${className}`}>
      {ambientGlow && (
        <div
          className="absolute inset-0 pointer-events-none opacity-35 blur-3xl scale-110"
          style={{
            background: 'radial-gradient(circle at center, var(--accent) 0%, transparent 70%)',
          }}
        />
      )}
      <video
        ref={videoRef}
        playsInline
        crossOrigin="anonymous"
        style={{ filter: filterStyle, opacity: anime4kActive ? 0 : 1 }}
        className={`w-full h-full ${fitClass} relative z-[1]`}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          let bufEnd = 0;
          if (v.buffered.length > 0) {
            bufEnd = v.buffered.end(v.buffered.length - 1);
          }
          onTimeUpdate?.(v.currentTime, Number.isFinite(v.duration) ? v.duration : 0, bufEnd);
        }}
        onLoadedMetadata={(e) => applyMediaProps(e.currentTarget)}
        onCanPlay={(e) => applyMediaProps(e.currentTarget)}
        onPlay={(e) => {
          applyMediaProps(e.currentTarget);
          onPlayState?.(true);
        }}
        onPause={() => onPlayState?.(false)}
        onEnded={() => onEnded?.()}
        onError={() => onError?.('Не удалось воспроизвести видеопоток')}
      />
      <canvas
        ref={canvasRef}
        style={{ filter: filterStyle }}
        className={`absolute inset-0 w-full h-full ${fitClass} pointer-events-none z-[2] ${
          anime4kActive ? 'block' : 'hidden'
        }`}
      />
    </div>
  );
};
