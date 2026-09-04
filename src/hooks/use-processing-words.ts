import { useEffect, useState } from 'react';

import { PROCESSING_LABEL, type ProcessingStatus } from '@/constants/categories';

/**
 * There is no percentage to show - one request goes out and one comes back -
 * so the wait is described by what that request is doing rather than by a
 * bar that would have to be invented. Every word here is a real part of the
 * single extraction call.
 */
const SUMMARIZING_STEPS = [
  'Reading your entry',
  'Pulling out events',
  'Naming the people and places',
  'Choosing tags',
  'Writing the summary',
];

const STEP_MS = 1800;

export function useProcessingWord(status: ProcessingStatus): string {
  const [step, setStep] = useState(0);

  useEffect(() => {
    // Which word it lands on first does not matter, so there is nothing to
    // reset here - the interval only exists while a request is in flight.
    if (status !== 'summarizing') return;

    const timer = setInterval(() => {
      setStep((current) => (current + 1) % SUMMARIZING_STEPS.length);
    }, STEP_MS);

    return () => clearInterval(timer);
  }, [status]);

  return status === 'summarizing' ? SUMMARIZING_STEPS[step] : PROCESSING_LABEL[status];
}
