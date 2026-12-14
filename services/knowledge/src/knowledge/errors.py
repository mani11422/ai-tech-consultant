class KnowledgeError(Exception):
    """Base for domain errors; api/errors.py maps each subclass to an HTTP status."""


class LLMUnavailable(KnowledgeError):
    pass


class InvalidModelOutput(KnowledgeError):
    pass


class ModelRefused(KnowledgeError):
    pass


class SpendCapReached(KnowledgeError):
    pass


class UnpricedModel(KnowledgeError):
    pass


class PromptNotFound(KnowledgeError):
    pass
