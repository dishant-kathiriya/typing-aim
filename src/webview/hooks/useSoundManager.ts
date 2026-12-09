import { useEffect, useRef } from 'react';
import type { UserSettings } from '../../shared/types';
import { SoundManager } from '../audio/SoundManager';

export function useSoundManager(settings: UserSettings): SoundManager {
  const managerRef = useRef<SoundManager | null>(null);

  if (!managerRef.current) {
    managerRef.current = new SoundManager({
      soundEnabled: settings.soundEnabled,
      musicEnabled: settings.musicEnabled,
      masterVolume: settings.masterVolume,
    });
  }

  useEffect(() => {
    managerRef.current?.updateConfig({
      soundEnabled: settings.soundEnabled,
      musicEnabled: settings.musicEnabled,
      masterVolume: settings.masterVolume,
    });
  }, [settings.soundEnabled, settings.musicEnabled, settings.masterVolume]);

  useEffect(() => {
    return () => {
      managerRef.current?.dispose();
      managerRef.current = null;
    };
  }, []);

  return managerRef.current;
}
