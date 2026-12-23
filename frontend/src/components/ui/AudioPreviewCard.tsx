import { useEffect, useRef, useState } from "react";
import { Download, Pause, Play, Volume2 } from "lucide-react";
import { SupportedLanguage } from "@/lib/api";
import { getLanguageLabel } from "@/lib/scriptFormat";
import { Badge } from "./Badge";
import { Button } from "./Button";

export interface AudioPreviewCardProps {
  title: string;
  programName?: string;
  subtitle?: string;
  language: SupportedLanguage;
  revisionLabel: string;
  durationSeconds: number;
  voiceName: string;
  streamUrl?: string;
  autoPlay?: boolean;
  onDownload?: () => void;
}

function formatSeconds(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = Math.floor(safe % 60);
  return `${mins}:${rem.toString().padStart(2, "0")}`;
}

export function AudioPreviewCard({
  title,
  programName,
  subtitle,
  language,
  revisionLabel,
  durationSeconds,
  voiceName,
  streamUrl,
  autoPlay = false,
  onDownload,
}: AudioPreviewCardProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [measuredDuration, setMeasuredDuration] = useState(durationSeconds);

  useEffect(() => {
    setMeasuredDuration(durationSeconds);
  }, [durationSeconds]);

  useEffect(() => {
    setCurrentTime(0);
    const el = audioRef.current;
    if (!el || !streamUrl) return;
    if (autoPlay) {
      el.currentTime = 0;
      void el.play().catch(() => {
        setPlaying(false);
      });
    }
    return () => {
      el.pause();
    };
  }, [autoPlay, streamUrl]);

  const togglePlay = () => {
    if (!streamUrl || !audioRef.current) {
      setPlaying((p) => !p);
      return;
    }
    if (playing) {
      audioRef.current.pause();
    } else {
      void audioRef.current.play();
    }
  };

  const totalDur = measuredDuration > 0 ? measuredDuration : durationSeconds || 1;
  const pct = streamUrl
    ? Math.min(100, Math.max(0, (currentTime / totalDur) * 100))
    : playing
      ? 58
      : 18;

  const metaLine = subtitle || (programName ? `${programName} · Voice: ${voiceName}` : `Voice: ${voiceName}`);

  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#16181D] p-4">
      {streamUrl && (
        <audio
          ref={audioRef}
          src={streamUrl}
          autoPlay={autoPlay}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setCurrentTime(0);
          }}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setMeasuredDuration(d);
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        />
      )}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="malayalam-text truncate text-sm font-medium text-zinc-100">{title}</h4>
            <Badge variant="brand">{getLanguageLabel(language)}</Badge>
            <Badge variant="generated">{revisionLabel}</Badge>
          </div>
          <p className="text-xs text-zinc-400">{metaLine}</p>
        </div>
        {onDownload && (
          <Button
            size="icon"
            variant="outline"
            title="Download audio"
            aria-label="Download audio"
            leftIcon={<Download className="h-3.5 w-3.5" />}
            onClick={onDownload}
          />
        )}
      </div>

      <div className="mt-3.5 flex items-center gap-3 rounded-lg border border-white/[0.06] bg-[#1F2127] px-3 py-2">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? "Pause preview" : "Play preview"}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-orange-600 text-white transition hover:bg-orange-500"
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 translate-x-0.5" />}
        </button>

        <div className="flex flex-1 items-center gap-2.5">
          {streamUrl ? (
            <input
              type="range"
              min={0}
              max={totalDur}
              step={0.1}
              value={currentTime}
              aria-label="Seek audio"
              onChange={(e) => {
                const next = Number(e.target.value);
                setCurrentTime(next);
                if (audioRef.current) audioRef.current.currentTime = next;
              }}
              className="h-1.5 flex-1 cursor-pointer accent-orange-500"
            />
          ) : (
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-orange-500 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          )}
          <span className="font-mono text-[11px] tabular-nums text-zinc-400">
            {streamUrl
              ? formatSeconds(currentTime)
              : playing
                ? formatSeconds(totalDur * 0.58)
                : "0:00"}{" "}
            / {formatSeconds(totalDur)}
          </span>
        </div>

        <Volume2 className="h-4 w-4 text-zinc-500" aria-hidden="true" />
      </div>
    </div>
  );
}
