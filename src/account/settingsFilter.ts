import { fold } from '../library/library';

export const groups = ['All', 'Playback', 'Music', 'App', 'Controls'] as const;
export type SettingGroup = (typeof groups)[number];
const topics = {
  library: ['Music', 'your library liked songs playlists played recently account'],
  offline: [
    'Music',
    'offline storage startup device files audio downloads cache cover artwork sync changes persistent',
  ],
  appearance: ['App', 'appearance theme accent light dark system colors colours'],
  listening: ['Playback', 'listening private session history autoplay similar songs'],
  recommendations: [
    'Music',
    'recommendations taste balance familiar new discoveries daily mixes exclude exclusions hidden artists snooze playlists',
  ],
  devices: ['Playback', 'devices queue sync handoff continue'],
  playback: ['Playback', 'audio quality automatic data saver best available speed sleep timer'],
  sound: ['Playback', 'sound transitions gapless crossfade equalizer presets bass treble'],
  app: ['App', 'install mobile desktop offline startup home screen pwa'],
  keyboard: [
    'Controls',
    'keyboard shortcuts quick commands search volume mute skip lyrics seek queue shuffle repeat',
  ],
  gestures: ['Controls', 'touch controls gestures swipe mini player'],
} as const satisfies Record<string, [SettingGroup, string]>;

export function settingMatches(group: SettingGroup, query: string) {
  const words = fold(query).trim().split(/\s+/);
  return (id: keyof typeof topics) => {
    const [category, description] = topics[id];
    const terms = category.toLowerCase() + ' ' + description;
    return (group === 'All' || group === category) && words.every((word) => terms.includes(word));
  };
}

export const topicIDs = Object.keys(topics) as (keyof typeof topics)[];
