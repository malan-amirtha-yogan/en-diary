from typing import Literal

from pydantic import BaseModel, Field

# These enums mirror src/constants/categories.ts. That file is the source of
# truth; if you add a category there, add it here and write a migration that
# rebuilds the SQL CHECK.
# Which way the money moved. Without this every number the writer mentioned
# counted as spending, so "salary credited 30000" and "spent 30000" produced
# the same row and the totals were wrong by twice the amount.
AmountDirection = Literal["spent", "received"]

Category = Literal[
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
]

EntityType = Literal[
    "person",
    "place",
    "vehicle",
    "object",
    "project",
    "organization",
    "activity",
    "animal",
]

# What the money was for, as opposed to what the day was about. Mirrors
# src/constants/expenses.ts; that file is the source of truth.
ExpenseCategory = Literal[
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
]

Period = Literal["morning", "afternoon", "evening", "night"]
TimeGranularity = Literal["exact", "period", "none"]

# Gemini omits nullable fields unpredictably, so the schema asks for sentinels
# and normalize.py turns them back into None. Never let a sentinel reach the app.
UNSPECIFIED = "unspecified"
NO_AMOUNT = -1.0

# En Diary is single currency. Every amount is rupees, so the model is never
# asked to identify a currency and normalize.py stamps this on any event that
# carries an amount.
CURRENCY = "INR"


class ProcessEntryRequest(BaseModel):
    raw_text: str = Field(min_length=1, max_length=20_000)
    # The user's LOCAL calendar date. Never derived server side - the server
    # has no idea what timezone the phone is in.
    entry_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    # Existing tags, so the model reuses them instead of inventing synonyms.
    known_tags: list[str] = Field(default_factory=list, max_length=200)


class ModelEvent(BaseModel):
    """What Gemini returns. Sentinels are still present at this stage."""

    action: str
    category: Category = "other"
    entity_name: str = UNSPECIFIED
    entity_type: EntityType = "object"
    amount: float = NO_AMOUNT
    amount_direction: str = UNSPECIFIED
    expense_category: str = UNSPECIFIED
    currency: str = UNSPECIFIED
    event_date: str = UNSPECIFIED
    time_value: str = UNSPECIFIED
    time_granularity: TimeGranularity = "none"
    period: str = UNSPECIFIED
    source_text: str
    confidence: float = 0.0


class ModelResponse(BaseModel):
    titles: list[str]
    summary: str
    cleaned_text: str
    tags: list[str]
    events: list[ModelEvent]


class Event(BaseModel):
    """What the app receives. Every optional field is a real null."""

    action: str
    category: Category
    entity_name: str | None
    entity_type: EntityType | None
    amount: float | None
    amount_direction: AmountDirection | None
    expense_category: ExpenseCategory | None
    currency: str | None
    event_date: str | None
    time_value: str | None
    time_granularity: TimeGranularity
    period: Period | None
    source_text: str
    confidence: float


class ProcessEntryResponse(BaseModel):
    titles: list[str]
    summary: str
    cleaned_text: str
    tags: list[str]
    events: list[Event]
    model: str
    prompt_version: str


class EmbedRequest(BaseModel):
    # Batched so a backlog of entries is one round trip, not fifty.
    texts: list[str] = Field(min_length=1, max_length=64)


class EmbedResponse(BaseModel):
    vectors: list[list[float]]
    model: str
    dimensions: int


class AnswerEntry(BaseModel):
    """One entry the answer is allowed to use. Nothing else reaches the model."""

    entry_id: int
    entry_date: str
    text: str = Field(max_length=8_000)


class AnswerRequest(BaseModel):
    question: str = Field(min_length=1, max_length=1_000)
    entries: list[AnswerEntry] = Field(min_length=1, max_length=12)


class AnswerResponse(BaseModel):
    answer: str
    # The entry numbers the model actually cited, mapped back to entry ids by
    # the app so every claim keeps its chip.
    used_entry_ids: list[int]
    model: str
    prompt_version: str


Understood = Literal["count", "sum", "last", "list", "unsupported"]


class UnderstandRequest(BaseModel):
    question: str = Field(min_length=1, max_length=1_000)
    today: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    entities: list[str] = Field(default_factory=list, max_length=500)
    tags: list[str] = Field(default_factory=list, max_length=200)


class ModelUnderstanding(BaseModel):
    """Sentinels again - the model omits nullable fields unpredictably."""

    intent: Understood
    entity_name: str = UNSPECIFIED
    category: str = UNSPECIFIED
    tag: str = UNSPECIFIED
    start_date: str = UNSPECIFIED
    end_date: str = UNSPECIFIED


class UnderstandResponse(BaseModel):
    intent: Understood
    entity_name: str | None
    category: Category | None
    tag: str | None
    start_date: str | None
    end_date: str | None
    model: str
    prompt_version: str
