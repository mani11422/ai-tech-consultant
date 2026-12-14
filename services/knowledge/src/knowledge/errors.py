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


class ArticleParseError(KnowledgeError):
    pass


class SourceUnavailable(KnowledgeError):
    """robots.txt or the sitemap could not be read, so a crawl cannot start safely."""


class ImageFetchFailed(KnowledgeError):
    pass


class PasscodeRequired(KnowledgeError):
    pass


class RateLimited(KnowledgeError):
    pass


class EscalationNotFound(KnowledgeError):
    pass


class EscalationAlreadyResolved(KnowledgeError):
    pass


class QuestionTooLong(KnowledgeError):
    pass
