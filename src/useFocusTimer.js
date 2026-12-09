import { useEffect, useState } from 'react';

export const defaultIntervals = { work: 25, shortBreak: 5, longBreak: 15 };

function duration(settings, mode) {
  const key = { work: 'work', short: 'shortBreak', long: 'longBreak' }[mode];
  return settings[key] * 60;
}

export function useFocusTimer(settings, onFinish) {
  const [mode, setMode] = useState('work');
  const [deadline, setDeadline] = useState(null);
  const [remaining, setRemaining] = useState(null);
  const [startedTotal, setStartedTotal] = useState(null);
  const total = startedTotal ?? duration(settings, mode);
  const seconds = remaining ?? total;

  function reset(nextMode = mode) {
    setDeadline(null);
    setRemaining(null);
    setStartedTotal(null);
    setMode(nextMode);
  }

  function toggle() {
    if (deadline === null) {
      setStartedTotal(total);
      setDeadline(Date.now() + seconds * 1000);
      return;
    }
    const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    if (left > 0) {
      setRemaining(left);
      setDeadline(null);
    }
  }

  useEffect(() => {
    if (deadline === null) return;
    let finished = false;
    function tick() {
      if (finished) return;
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      if (left > 0) {
        setRemaining(left);
        return;
      }
      finished = true;
      setDeadline(null);
      setRemaining(null);
      setStartedTotal(null);
      setMode(mode === 'work' ? 'short' : 'work');
      onFinish(mode);
    }
    const interval = setInterval(tick, 200);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [deadline, mode, onFinish]);

  return { mode, seconds, total, running: deadline !== null, toggle, reset };
}
