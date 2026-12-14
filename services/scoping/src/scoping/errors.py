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
