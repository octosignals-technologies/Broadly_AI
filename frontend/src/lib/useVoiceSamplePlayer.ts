import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui";

export function useVoiceSamplePlayer() {
  const { toast } = useToast();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [playingKey, setPlayingKey] = useState<string | null>(null);

  const stopSample = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setPlayingKey(null);
  }, []);

  useEffect(() => () => stopSample(), [stopSample]);

  const toggleSample = useCallback(
    async (key: string, endpointUrl: string, body?: Record<string, unknown>) => {
      if (playingKey === key) {
        stopSample();
        return;
      }
      stopSample();
      setLoadingKey(key);
      try {
        const res = await fetch(endpointUrl, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: body ? JSON.stringify(body) : "{}",
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          const msg =
            typeof errData?.detail === "string"
              ? errData.detail
              : `Preview failed (${res.status})`;
          throw new Error(msg);
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        objectUrlRef.current = url;
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => stopSample();
        audio.onerror = () => stopSample();
        setPlayingKey(key);
        await audio.play();
      } catch (err) {
        stopSample();
        toast({
          title: "Voice preview unavailable",
          description: err instanceof Error ? err.message : "Could not play sample",
          variant: "error",
        });
      } finally {
        setLoadingKey(null);
      }
    },
    [playingKey, stopSample, toast]
  );

  return { loadingKey, playingKey, toggleSample, stopSample };
}
