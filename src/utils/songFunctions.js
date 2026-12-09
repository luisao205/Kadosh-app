import { httpsCallable } from 'firebase/functions';
import { functions } from '../config/firebase';

const lyricsCallable = httpsCallable(functions, 'updateSongLyrics');
const chordsCallable = httpsCallable(functions, 'updateSongChords');
const structureCallable = httpsCallable(functions, 'updateSongStructure');
const contentCallable = httpsCallable(functions, 'updateSongContent');
const metadataCallable = httpsCallable(functions, 'updateSongMetadata');
const archiveCallable = httpsCallable(functions, 'setSongArchiveState');
const eventSongProjectionStyleCallable = httpsCallable(functions, 'setEventSongProjectionStyle');

export const updateSongLyrics = (songId, letraRaw, baseLetraRaw) => lyricsCallable({
  songId,
  letraRaw,
  ...(baseLetraRaw !== undefined ? { baseLetraRaw } : {})
});

export const updateSongChords = (songId, letraRaw, baseLetraRaw) => chordsCallable({
  songId,
  letraRaw,
  ...(baseLetraRaw !== undefined ? { baseLetraRaw } : {})
});

export const updateSongStructure = (songId, letraRaw, baseLetraRaw) => structureCallable({
  songId,
  letraRaw,
  ...(baseLetraRaw !== undefined ? { baseLetraRaw } : {})
});

export const updateSongContent = (songId, letraRaw, baseLetraRaw) => contentCallable({
  songId,
  letraRaw,
  ...(baseLetraRaw !== undefined ? { baseLetraRaw } : {})
});

export const updateSongMetadata = (songId, changes) => metadataCallable({ songId, changes });
export const setSongArchiveState = (songId, archived) => archiveCallable({ songId, archived });
export const setEventSongProjectionStyle = (eventId, songId, projectionStyle) => (
  eventSongProjectionStyleCallable({ eventId, songId, projectionStyle })
);
