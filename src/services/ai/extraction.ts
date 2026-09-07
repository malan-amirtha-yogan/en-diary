import { getApiSecret, getBackendUrl } from '@/services/ai/config';
import {
  ExtractionError,
  type ExtractionInput,
  type ExtractionResult,
  type Extractor,
} from '@/types/extraction';

const REQUEST_TIMEOUT_MS = 60_000;

type WireEvent = {
  action: string;
  category: ExtractionResult['events'][number]['category'];
  entity_name: string | null;
  entity_type: ExtractionResult['events'][number]['entityType'];
  amount: number | null;
  amount_direction: ExtractionResult['events'][number]['amountDirection'];
  expense_category: ExtractionResult['events'][number]['expenseCategory'];
  currency: string | null;
  event_date: string;
  time_value: string | null;
  time_granularity: ExtractionResult['events'][number]['timeGranularity'];
  period: ExtractionResult['events'][number]['period'];
  source_text: string;
  confidence: number;
};

type WireResponse = {
  titles: string[];
  summary: string;
  cleaned_text: string;
  tags: string[];
  events: WireEvent[];
  model: string;
  prompt_version: string;
};

function toResult(wire: WireResponse): ExtractionResult {
  return {
    titles: wire.titles,
    summary: wire.summary,
    cleanedText: wire.cleaned_text,
    tags: wire.tags,
    model: wire.model,
    promptVersion: wire.prompt_version,
    events: wire.events.map((event) => ({
      action: event.action,
      category: event.category,
      entityName: event.entity_name,
      entityType: event.entity_type,
      amount: event.amount,
      // The gateway normalises anything it could not establish to null, so a
      // guard here is only against an older gateway that has no such field.
      amountDirection: event.amount_direction ?? null,
      // Same guard as the direction above: an older gateway has no such field.
      expenseCategory: event.expense_category ?? null,
      currency: event.currency,
      eventDate: event.event_date,
      timeValue: event.time_value,
      timeGranularity: event.time_granularity,
      period: event.period,
      sourceText: event.source_text,
      confidence: event.confidence,
    })),
  };
}

export function createBackendExtractor(): Extractor {
  return {
    async processEntry(input: ExtractionInput): Promise<ExtractionResult> {
      const [baseUrl, secret] = await Promise.all([getBackendUrl(), getApiSecret()]);
      if (!baseUrl || !secret) {
        throw new ExtractionError('Add your gateway URL and secret in Settings.', false);
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

      let response: Response;
      try {
        response = await fetch(`${baseUrl}/process-entry`, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${secret}`,
          },
          body: JSON.stringify({
            raw_text: input.rawText,
            entry_date: input.entryDate,
            known_tags: input.knownTags,
          }),
        });
      } catch {
        // Offline, DNS, timeout - the request never got an answer at all.
        throw new ExtractionError(`Could not reach ${baseUrl}.`, true);
      } finally {
        clearTimeout(timeout);
      }

      if (!response.ok) {
        // The status is part of the message because these are read in the log
        // days later: a 404 from a wrong URL and a 401 from a wrong secret
        // are not the same problem, and "rejected" alone cannot tell them
        // apart. Nothing retries, so both of these end the attempt.
        const retryable = response.status === 429 || response.status >= 500;
        throw new ExtractionError(
          retryable
            ? `The gateway could not answer (${response.status}). Try again later.`
            : `The gateway rejected this entry (${response.status}). Check the URL and secret in Settings.`,
          retryable,
        );
      }

      return toResult((await response.json()) as WireResponse);
    },
  };
}
