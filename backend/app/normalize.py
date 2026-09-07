import re

from app.schemas import (
    CURRENCY,
    ModelUnderstanding,
    UnderstandResponse,
    NO_AMOUNT,
    UNSPECIFIED,
    Event,
    ModelEvent,
    ModelResponse,
    ProcessEntryResponse,
)

_PERIODS = {"morning", "afternoon", "evening", "night"}

_EXPENSE_CATEGORIES = {
    "fuel",
    "groceries",
    "dining",
    "transport",
    "vehicle",
    "health",
    "shopping",
    "bills",
    "pets",
    "transfers",
    "income",
    "refunds",
    "other",
}

_CATEGORIES = {
    "work",
    "family",
    "personal",
    "finance",
    "health",
    "travel",
    "maintenance",
    "pets",
    "tasks",
    "other",
}


def _date(value: str) -> str | None:
    """A date the model could not resolve must not become a guess."""
    cleaned = _text(value)
    if cleaned is None:
        return None
    return cleaned if re.fullmatch(r"\d{4}-\d{2}-\d{2}", cleaned) else None


def _text(value: str) -> str | None:
    cleaned = value.strip()
    if not cleaned or cleaned.lower() == UNSPECIFIED:
        return None
    return cleaned


def _event(event: ModelEvent, entry_date: str) -> Event:
    amount = None if event.amount == NO_AMOUNT or event.amount < 0 else event.amount
    period = _text(event.period)
    period = period.lower() if period and period.lower() in _PERIODS else None
    time_value = _text(event.time_value)
    granularity = event.time_granularity

    # The model is told never to invent precision, but enforce it here too:
    # a granularity is only honoured when the value backing it survived.
    if granularity == "exact" and not time_value:
        granularity = "period" if period else "none"
    if granularity == "period" and not period:
        granularity = "none"
    if granularity != "exact":
        time_value = None
    if granularity != "period":
        period = None

    # Direction only means anything alongside an amount, and only the two
    # words are accepted: anything else the model returns is money whose
    # direction was not established, and guessing "spent" is how a credit ends
    # up subtracted from the user's month.
    direction = (_text(event.amount_direction) or "").lower()
    if amount is None or direction not in ("spent", "received"):
        direction = None

    # What the money was for, on the same terms: only alongside an amount, and
    # only a value the app knows. An unrecognised purpose becomes None rather
    # than "other" - "other" is a claim that the entry said something and it
    # did not fit, and the screen shows a null as Uncategorised anyway.
    expense = (_text(event.expense_category) or "").lower()
    if amount is None or expense not in _EXPENSE_CATEGORIES:
        expense = None

    return Event(
        action=event.action.strip(),
        category=event.category,
        entity_name=_text(event.entity_name),
        entity_type=event.entity_type if _text(event.entity_name) else None,
        amount=amount,
        amount_direction=direction,  # type: ignore[arg-type]
        expense_category=expense,  # type: ignore[arg-type]
        # En Diary is single currency. Any amount the writer wrote is rupees,
        # however they wrote it - "1200", "Rs. 840", "200 rupees", with or
        # without a symbol. This is a fixed property of the app, not a value
        # inferred from the entry, so it does not invent anything: the amount
        # itself is still only set when a number was actually written.
        currency=CURRENCY if amount is not None else None,
        # No date written means the entry's own date, which the user did write.
        # `_date` and not `_text`: the model returns "12th" or "today" often
        # enough, and that string went into the column Insights filters every
        # range on. An event dated "12th" is in no range at all, so it stopped
        # being counted anywhere rather than being counted on the wrong day.
        event_date=_date(event.event_date) or entry_date,
        time_value=time_value,
        time_granularity=granularity,
        period=period,  # type: ignore[arg-type]
        source_text=event.source_text.strip(),
        confidence=max(0.0, min(1.0, event.confidence)),
    )


def normalize(
    response: ModelResponse, entry_date: str, model: str, prompt_version: str
) -> ProcessEntryResponse:
    return ProcessEntryResponse(
        titles=[title.strip() for title in response.titles if title.strip()][:3],
        summary=response.summary.strip(),
        cleaned_text=response.cleaned_text.strip() or "",
        tags=sorted({tag.strip().lower() for tag in response.tags if tag.strip()}),
        events=[
            _event(event, entry_date)
            for event in response.events
            if event.action.strip() and event.source_text.strip()
        ],
        model=model,
        prompt_version=prompt_version,
    )


def normalize_understanding(
    understanding: ModelUnderstanding, model: str, prompt_version: str
) -> UnderstandResponse:
    """Same sentinel rules as extraction, and the same refusal to invent: a
    date the model could not resolve stays absent rather than becoming today.
    """
    category = _text(understanding.category)
    return UnderstandResponse(
        intent=understanding.intent,
        entity_name=_text(understanding.entity_name),
        category=category if category in _CATEGORIES else None,  # type: ignore[arg-type]
        tag=_text(understanding.tag),
        start_date=_date(understanding.start_date),
        end_date=_date(understanding.end_date),
        model=model,
        prompt_version=prompt_version,
    )
