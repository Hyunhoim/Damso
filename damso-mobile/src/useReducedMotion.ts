import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

export function useReducedMotion() {
  const [reduced, setReduced] = useState(true);

  useEffect(() => {
    let current = true;
    const update = (value: boolean) => { if (current) setReduced(value); };
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    void AccessibilityInfo.isReduceMotionEnabled().then(update).catch(() => update(true));
    return () => { current = false; subscription?.remove(); };
  }, []);

  return reduced;
}
