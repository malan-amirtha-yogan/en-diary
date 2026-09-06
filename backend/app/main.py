import logging

from fastapi import Depends, FastAPI, HTTPException, status

from app.auth import require_secret
from app.config import get_settings
from app.gemini import answer as answer_question
from app.gemini import embed as embed_texts
from app.gemini import extract
from app.gemini import understand as understand_question
from app.normalize import normalize, normalize_understanding
from app.prompt import ANSWER_PROMPT_VERSION, PROMPT_VERSION, UNDERSTAND_PROMPT_VERSION
from app.rate_limit import rate_limit
from app.schemas import (
    AnswerRequest,
    AnswerResponse,
    EmbedRequest,
    EmbedResponse,
    ProcessEntryRequest,
    ProcessEntryResponse,
    UnderstandRequest,
    UnderstandResponse,
)

logger = logging.getLogger(__name__)

app = FastAPI(title="En Diary gateway", version="1.0.0")


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "model": get_settings().extraction_model}


@app.get("/verify", dependencies=[Depends(require_secret)])
async def verify() -> dict[str, str]:
    """What /health cannot answer: whether the secret in the app matches the
    one here. /health is deliberately open, so on its own it cannot tell a
    working setup from a wrong token - the app used to pass its connection
    test and then 401 on the first Summarize. Costs nothing: no model is
    called, so the app can check this every time it is asked to."""
    return {"status": "ok", "model": get_settings().extraction_model}


@app.post(
    "/process-entry",
    response_model=ProcessEntryResponse,
    dependencies=[Depends(rate_limit), Depends(require_secret)],
)
async def process_entry(request: ProcessEntryRequest) -> ProcessEntryResponse:
    """Stateless. The entry is read, turned into structure, and forgotten -
    nothing about it is written down here. The phone is the source of truth."""
    try:
        response, model = extract(request.raw_text, request.entry_date, request.known_tags)
    except Exception:
        # The entry text must never reach a log line.
        logger.exception("Extraction failed for a %d character entry", len(request.raw_text))
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The model could not process this entry. Try again.",
        ) from None

    return normalize(response, request.entry_date, model, PROMPT_VERSION)


@app.post(
    "/embed",
    response_model=EmbedResponse,
    dependencies=[Depends(rate_limit), Depends(require_secret)],
)
async def embed(request: EmbedRequest) -> EmbedResponse:
    """Vectors out, nothing kept. Tier 3 of retrieval lives on the phone -
    the comparison happens there, against vectors stored there."""
    try:
        vectors, model, dimensions = embed_texts(request.texts)
    except Exception:
        logger.exception("Embedding failed for %d text(s)", len(request.texts))
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The model could not embed these entries. Try again.",
        ) from None

    return EmbedResponse(vectors=vectors, model=model, dimensions=dimensions)


@app.post(
    "/answer",
    response_model=AnswerResponse,
    dependencies=[Depends(rate_limit), Depends(require_secret)],
)
async def answer(request: AnswerRequest) -> AnswerResponse:
    """Tier 3. The phone decides which entries are relevant and sends only
    those; the model may use nothing else, and cites what it used."""
    try:
        text, used, model = answer_question(
            request.question,
            [
                {"entry_date": entry.entry_date, "text": entry.text}
                for entry in request.entries
            ],
        )
    except Exception:
        logger.exception("Answering failed over %d entries", len(request.entries))
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The model could not answer from these entries. Try again.",
        ) from None

    # The model cites [1], [2] - positions in the prompt. Map them back to
    # ids here so a citation cannot point at an entry that was not supplied.
    ids = [
        request.entries[number - 1].entry_id
        for number in used
        if 1 <= number <= len(request.entries)
    ]
    return AnswerResponse(
        answer=text,
        used_entry_ids=ids,
        model=model,
        prompt_version=ANSWER_PROMPT_VERSION,
    )


@app.post(
    "/understand",
    response_model=UnderstandResponse,
    dependencies=[Depends(rate_limit), Depends(require_secret)],
)
async def understand(request: UnderstandRequest) -> UnderstandResponse:
    """Tier 4. The question becomes a structured query, which the phone then
    runs as SQL. No entry text is sent here at all."""
    try:
        understanding, model = understand_question(
            request.question, request.today, request.entities, request.tags
        )
    except Exception:
        logger.exception("Understanding failed for a %d character question", len(request.question))
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The model could not read this question. Try again.",
        ) from None

    return normalize_understanding(understanding, model, UNDERSTAND_PROMPT_VERSION)
