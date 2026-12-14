class ScopingError(Exception):
    """Base for domain errors; api/errors.py maps each subclass to an HTTP status."""


class LLMUnavailable(ScopingError):
    pass


class InvalidModelOutput(ScopingError):
    pass


class ModelRefused(ScopingError):
    pass


class SpendCapReached(ScopingError):
    pass


class UnpricedModel(ScopingError):
    pass


class PromptNotFound(ScopingError):
    pass


class BaselineNotApproved(ScopingError):
    pass


class NotFound(ScopingError):
    pass


class VersionAlreadyApproved(ScopingError):
    pass


class PasscodeRequired(ScopingError):
    pass


class RateLimited(ScopingError):
    pass


class KnowledgeUnavailable(ScopingError):
    pass


class TranscriptTooLong(ScopingError):
    pass
