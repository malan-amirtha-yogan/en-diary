import json
from functools import lru_cache

from google import genai
from google.genai import types

from app.config import get_settings
from app.prompt import (
    ANSWER_SYSTEM_PROMPT,
    SYSTEM_PROMPT,
    UNDERSTAND_SYSTEM_PROMPT,
    answer_prompt,
    understand_prompt,
    user_prompt,
)
from app.schemas import ModelResponse, ModelUnderstanding


@lru_cache(maxsize=1)
def _client(api_key: str) -> genai.Client:
    """One client for the process. Each one owns an HTTP connection pool, so
    building a fresh one per request leaks sockets under load instead of
    reusing the connection that is already open."""
    return genai.Client(api_key=api_key)

# A declared response schema, not "please return JSON". The model is
# constrained by the API rather than asked politely.
_RESPONSE_SCHEMA = {
    "type": "object",
    "required": ["titles", "summary", "cleaned_text", "tags", "events"],
    "properties": {
        "titles": {"type": "array", "items": {"type": "string"}, "minItems": 3, "maxItems": 3},
        "summary": {"type": "string"},
        "cleaned_text": {"type": "string"},
        "tags": {"type": "array", "items": {"type": "string"}},
        "events": {
            "type": "array",
            "items": {
                "type": "object",
                "required": [
                    "action",
                    "category",
                    "entity_name",
                    "entity_type",
                    "amount",
                    "amount_direction",
                    "expense_category",
                    "currency",
                    "event_date",
                    "time_value",
                    "time_granularity",
                    "period",
                    "source_text",
                    "confidence",
                ],
                "properties": {
                    "action": {"type": "string"},
                    "category": {
                        "type": "string",
                        "enum": [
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
                        ],
                    },
                    "entity_name": {"type": "string"},
                    "entity_type": {
                        "type": "string",
                        "enum": [
                            "person",
                            "place",
                            "vehicle",
                            "object",
                            "project",
                            "organization",
                            "activity",
                            "animal",
                        ],
                    },
                    "amount": {"type": "number"},
                    "amount_direction": {
                        "type": "string",
                        "enum": ["spent", "received", "unspecified"],
                    },
                    "expense_category": {
                        "type": "string",
                        "enum": [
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
                            "unspecified",
                        ],
                    },
                    "currency": {"type": "string"},
                    "event_date": {"type": "string"},
                    "time_value": {"type": "string"},
                    "time_granularity": {
                        "type": "string",
                        "enum": ["exact", "period", "none"],
                    },
                    "period": {"type": "string"},
                    "source_text": {"type": "string"},
                    "confidence": {"type": "number"},
                },
            },
        },
    },
}


def extract(raw_text: str, entry_date: str, known_tags: list[str]) -> tuple[ModelResponse, str]:
    settings = get_settings()
    client = _client(settings.gemini_api_key)

    result = client.models.generate_content(
        model=settings.extraction_model,
        contents=user_prompt(raw_text, entry_date, known_tags),
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT,
            # Extraction is not a creative task. The same entry must give the
            # same facts every time.
            temperature=0,
            response_mime_type="application/json",
            response_schema=_RESPONSE_SCHEMA,
        ),
    )

    return ModelResponse.model_validate(json.loads(result.text)), settings.extraction_model


def embed(texts: list[str]) -> tuple[list[list[float]], str, int]:
    """Vectors for semantic search. Stateless like everything else here - the
    text is embedded and forgotten."""
    settings = get_settings()
    client = _client(settings.gemini_api_key)

    result = client.models.embed_content(
        model=settings.embedding_model,
        contents=texts,
    )
    vectors = [list(embedding.values or []) for embedding in (result.embeddings or [])]
    dimensions = len(vectors[0]) if vectors else 0
    return vectors, settings.embedding_model, dimensions


_ANSWER_SCHEMA = {
    "type": "object",
    "required": ["answer", "used_entries"],
    "properties": {
        "answer": {"type": "string"},
        # The numbers from the prompt, not ids: the model never sees an id.
        "used_entries": {"type": "array", "items": {"type": "integer"}},
    },
}


def answer(question: str, entries: list[dict]) -> tuple[str, list[int], str]:
    settings = get_settings()
    client = _client(settings.gemini_api_key)

    result = client.models.generate_content(
        model=settings.extraction_model,
        contents=answer_prompt(question, entries),
        config=types.GenerateContentConfig(
            system_instruction=ANSWER_SYSTEM_PROMPT,
            # The same question over the same entries must give the same
            # answer. Nothing here is a creative task either.
            temperature=0,
            response_mime_type="application/json",
            response_schema=_ANSWER_SCHEMA,
        ),
    )

    payload = json.loads(result.text)
    return payload["answer"], payload.get("used_entries", []), settings.extraction_model


_UNDERSTAND_SCHEMA = {
    "type": "object",
    "required": ["intent", "entity_name", "category", "tag", "start_date", "end_date"],
    "properties": {
        "intent": {
            "type": "string",
            "enum": ["count", "sum", "last", "list", "unsupported"],
        },
        "entity_name": {"type": "string"},
        "category": {
            "type": "string",
            "enum": [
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
                "unspecified",
            ],
        },
        "tag": {"type": "string"},
        "start_date": {"type": "string"},
        "end_date": {"type": "string"},
    },
}


def understand(
    question: str, today: str, entities: list[str], tags: list[str]
) -> tuple[ModelUnderstanding, str]:
    """Tier 4: the model reads the question and returns a query. It never
    sees an entry, and it never phrases the answer at this step."""
    settings = get_settings()
    client = _client(settings.gemini_api_key)

    result = client.models.generate_content(
        model=settings.extraction_model,
        contents=understand_prompt(question, today, entities, tags),
        config=types.GenerateContentConfig(
            system_instruction=UNDERSTAND_SYSTEM_PROMPT,
            temperature=0,
            response_mime_type="application/json",
            response_schema=_UNDERSTAND_SCHEMA,
        ),
    )

    return ModelUnderstanding.model_validate(json.loads(result.text)), settings.extraction_model
