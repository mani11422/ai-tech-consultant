import anthropic

from knowledge.errors import LLMUnavailable
from knowledge.llm.pricing import Usage
from knowledge.llm.provider import ProviderRequest, ProviderResponse, TransientProviderError


class AnthropicProvider:
    name = "anthropic"

    def __init__(self, client: anthropic.AsyncAnthropic) -> None:
        self._client = client

    async def call(self, request: ProviderRequest) -> ProviderResponse:
        try:
            message = await self._client.messages.create(
                model=request.model,
                max_tokens=request.max_tokens,
                # The system prompt and tool are identical across calls of one prompt version,
                # so cache them; untrusted per-call data goes in messages after the breakpoint.
                system=[
                    {
                        "type": "text",
                        "text": request.system,
                        "cache_control": {"type": "ephemeral"},
                    }
                ],
                tools=[
                    {
                        "name": request.tool.name,
                        "description": request.tool.description,
                        "input_schema": request.tool.input_schema,
                        "strict": True,
                    }
                ],
                # Forced tool_choice is rejected by current models; the prompt asks for the tool.
                tool_choice={"type": "auto"},
                output_config={"effort": request.effort},
                messages=[{"role": "user", "content": request.content}],
            )
        except (
            anthropic.RateLimitError,
            anthropic.InternalServerError,
            anthropic.APIConnectionError,
        ) as exc:
            raise TransientProviderError(str(exc)) from exc
        except anthropic.APIStatusError as exc:
            raise LLMUnavailable(f"anthropic {exc.status_code}: {exc.message}") from exc

        tool_input = next(
            (
                block.input
                for block in message.content
                if block.type == "tool_use" and block.name == request.tool.name
            ),
            None,
        )
        usage = message.usage
        return ProviderResponse(
            tool_input=tool_input if isinstance(tool_input, dict) else None,
            stop_reason=message.stop_reason or "unknown",
            usage=Usage(
                input_tokens=usage.input_tokens,
                output_tokens=usage.output_tokens,
                cache_read_tokens=usage.cache_read_input_tokens or 0,
                cache_write_tokens=usage.cache_creation_input_tokens or 0,
            ),
            request_id=message._request_id,
        )
