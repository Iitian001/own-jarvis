/** Protocols that come with Jarvis. Written as the lines the owner could say, read by the same rules. Off until the owner turns them on. */
export type Ready = { key: string; name: string; about: string; phrases: string[]; lines: string[]; starts?: string[] };
export const READY: Ready[] = [
  { key: 'morning', name: 'Morning briefing', about: 'A bright screen, and your day read out: weather, calendar, reminders and news.', phrases: ['good morning', 'morning briefing'], lines: ['Set the brightness to 80', 'Give me the briefing'] },
  { key: 'work', name: 'Work', about: 'Your work programs side by side.', phrases: ['work mode', 'time to work'], lines: ['Open Google Chrome on the left', 'Open Visual Studio Code on the right', 'Set the volume to 30'] },
  { key: 'focus', name: 'Focus', about: 'Chats closed, music and sound off.', phrases: ['focus mode', 'time to focus'], lines: ['Close WhatsApp', 'Close Telegram', 'Close Discord', 'Pause the music', 'Mute the sound'] },
  { key: 'film', name: 'Film', about: 'Netflix on the whole screen, sound up, screen a little darker.', phrases: ['film mode', 'movie mode', 'movie time'], lines: ['Open Netflix full screen', 'Unmute the sound', 'Set the volume to 70', 'Set the brightness to 50'] },
  { key: 'night', name: 'Good night', about: 'Closes your programs, dims the screen and tells what comes first tomorrow. A program with unsaved work asks you.', phrases: ['good night'], lines: ['Pause the music', 'Close everything', 'Set the brightness to 10', "Tell me tomorrow's first event"] },
  { key: 'desk', name: 'Clean desk', about: 'Sorts the Downloads folder into folders. You see the list and say yes once, and Undo puts everything back.', phrases: ['clean desk', 'clean my desk'], lines: ['Sort the Downloads folder'] },
];
