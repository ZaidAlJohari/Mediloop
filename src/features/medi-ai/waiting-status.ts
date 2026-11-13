// Rotating waiting status (Medi AI v2). Purely decorative and tied to the pending request: it starts
// when the reply is requested and stops when the request ends. One timer at a time (setTimeout chain),
// none with Reduce Motion. The rotating words are hidden from screen readers; they hear one fixed
// announcement instead (see AIProcessing).
import { useEffect, useState } from 'react';
import { STATUS_INTERVAL_MS, waitingStatus, type WaitingStatus } from './chat-ui-model';

export function useWaitingStatus(reduced: boolean): WaitingStatus {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (reduced) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => { timer = setTimeout(() => { setStep(value => value + 1); tick(); }, STATUS_INTERVAL_MS); };
    tick();
    return () => clearTimeout(timer);
  }, [reduced]);
  return waitingStatus(step * STATUS_INTERVAL_MS, reduced);
}
