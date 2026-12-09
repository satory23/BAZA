export function profileInitials(name) {
  if (typeof name !== 'string') return 'Б';

  const initials = name.normalize('NFC').trim().split(/\s+/u)
    .map(word => word.match(/\p{L}\p{M}*/u)?.[0])
    .filter(Boolean)
    .slice(0, 2)
    .map(letter => letter.toLocaleUpperCase('ru').match(/\p{L}\p{M}*/u)[0])
    .join('');

  return initials || 'Б';
}
