from typing import Any

from scoping.llm import stub_scoping
from scoping.llm.provider import JsonSchema, ProviderRequest, ProviderResponse

STUB_MARK = "[stub]"


class StubProvider:
    """Deterministic, schema-valid output so everything runs without an API key."""

    name = "stub"

    async def call(self, request: ProviderRequest) -> ProviderResponse:
        builder = stub_scoping.BUILDERS.get(request.prompt_ref.rsplit(".v", 1)[0])
        if builder is not None and request.content:
            value = builder(request.content[0]["text"])
            return ProviderResponse(tool_input=value, stop_reason="tool_use")
        schema = request.tool.input_schema
        value = _generate(schema, schema.get("$defs", {}), path=request.prompt_ref)
        return ProviderResponse(tool_input=value, stop_reason="tool_use")


def _generate(schema: JsonSchema, defs: dict[str, JsonSchema], path: str) -> Any:
    if "$ref" in schema:
        return _generate(defs[schema["$ref"].rsplit("/", 1)[-1]], defs, path)
    if "const" in schema:
        return schema["const"]
    if "enum" in schema:
        return schema["enum"][0]
    if "anyOf" in schema:
        options = [s for s in schema["anyOf"] if s.get("type") != "null"]
        return _generate(options[0], defs, path) if options else None

    match schema.get("type"):
        case "object":
            properties: dict[str, JsonSchema] = schema.get("properties", {})
            return {key: _generate(sub, defs, f"{path}.{key}") for key, sub in properties.items()}
        case "array":
            count = max(schema.get("minItems", 1), 1)
            return [_generate(schema.get("items", {}), defs, f"{path}[{i}]") for i in range(count)]
        case "string":
            return f"{STUB_MARK} {path}"
        case "integer":
            return int(schema.get("minimum", 0))
        case "number":
            return float(schema.get("minimum", 0))
        case "boolean":
            return False
        case "null":
            return None
    raise ValueError(f"stub cannot generate a value for schema at {path}: {schema}")
