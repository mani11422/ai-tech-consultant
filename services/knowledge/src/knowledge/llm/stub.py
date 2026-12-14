from typing import Any

from knowledge.llm.provider import JsonSchema, ProviderRequest, ProviderResponse

STUB_MARK = "[stub]"

# Prompts whose generic output would be useless downstream get a fixed, still-marked answer.
CANNED: dict[str, dict[str, Any]] = {
    "answer": {
        "answer": f"{STUB_MARK} This placeholder answer cites the best evidence block [1].",
        "cited_ids": [1],
        "insufficient": False,
    },
}


class StubProvider:
    """Deterministic, schema-valid output so everything runs without an API key."""

    name = "stub"

    async def call(self, request: ProviderRequest) -> ProviderResponse:
        name = request.prompt_ref.rsplit(".v", 1)[0]
        if name in CANNED:
            return ProviderResponse(tool_input=CANNED[name], stop_reason="tool_use")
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
