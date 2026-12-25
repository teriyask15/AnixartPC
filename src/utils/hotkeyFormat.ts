const SPECIAL_CODES: Record<string, string> = {
  Space: 'Space',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
  Enter: 'Return',
  NumpadEnter: 'Return',
  Tab: 'Tab',
  Insert: 'Insert',
  Delete: 'Delete',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  Pause: 'Pause',
  MediaPlayPause: 'MediaPlayPause',
  MediaNextTrack: 'MediaNextTrack',
  MediaPreviousTrack: 'MediaPreviousTrack',
  MediaStop: 'MediaStop',
};

const MODIFIER_ONLY_CODES = new Set([
  'ControlLeft',
  'ControlRight',
  'ShiftLeft',
  'ShiftRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
  'OSLeft',
  'OSRight',
  'Escape',
  'CapsLock',
  'NumLock',
  'ScrollLock',
]);

export function codeToElectronKey(code: string): string | null {
  if (!code || MODIFIER_ONLY_CODES.has(code)) return null;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return `num${code.slice(6)}`;
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code;
  return SPECIAL_CODES[code] ?? null;
}

function canBeStandalone(electronKey: string): boolean {
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(electronKey)) return true;
  if (electronKey.startsWith('Media')) return true;
  if (/^num[0-9]$/.test(electronKey)) return true;
  return electronKey === 'Insert' || electronKey === 'Pause';
}

export function keyboardEventToAccelerator(e: {
  code: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}): string | null {
  const key = codeToElectronKey(e.code);
  if (!key) return null;

  const mods: string[] = [];
  if (e.ctrlKey || e.metaKey) mods.push('CommandOrControl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');

  if (mods.length === 0 && !canBeStandalone(key)) {
    return null;
  }

  return [...mods, key].join('+');
}

export function formatAcceleratorForDisplay(accel: string): string {
  if (!accel || !accel.trim()) return 'Не задано';
  return accel
    .split('+')
    .map((part) => {
      const p = part.trim();
      if (p === 'CommandOrControl' || p === 'CmdOrCtrl' || p === 'Control') return 'Ctrl';
      if (p === 'Command' || p === 'Super' || p === 'Meta') return 'Win';
      if (p === 'Left') return '←';
      if (p === 'Right') return '→';
      if (p === 'Up') return '↑';
      if (p === 'Down') return '↓';
      if (p === 'Space') return 'Пробел';
      if (p === 'Return') return 'Enter';
      if (p === 'MediaPlayPause') return 'Play/Pause';
      if (p === 'MediaNextTrack') return 'Next';
      if (p === 'MediaPreviousTrack') return 'Prev';
      if (p === 'MediaStop') return 'Stop';
      const numMatch = /^num(\d)$/.exec(p);
      if (numMatch) return `Num ${numMatch[1]}`;
      return p;
    })
    .join(' + ');
}
