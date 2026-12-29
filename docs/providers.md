# AI providers and offline behavior

The app works without an account or API key. It has a deterministic local prompt interpreter for common model ideas and edits, plus practical troubleshooting and learning examples. With no key, ordinary chat and design requests stay local. Search uses the public MediaWiki API and does not require an AI provider key. Search snippets are capped, stripped of markup, and paired only with links built on the fixed `en.wikipedia.org` host. The app does not fetch links supplied by a model.

With a provider key, the engine uses a fixed provider endpoint and a short allowlist of model IDs. A model can return a data-only design proposal with a bounded number of primitive shapes. Built-in recipes use fixed geometry and never accept arbitrary parts. Custom proposals are checked against primitive limits, the model envelope, and connectivity rules. Invalid geometry is rejected and the model gets one correction attempt. Parts and coordinates are never silently clipped to make an invalid shape pass. No generated code is run and model output cannot choose paths, endpoints, tools, or credentials. Provider failures return a short message without echoing prompt text or response bodies.

The [SubQ FAQ](https://docs.subq.ai/using-the-api/faq/) describes text and image inputs with text output. The [Responses API](https://docs.subq.ai/endpoints/responses-api/) describes calling tools. This application implements the drawing and editing operations. SubQ proposes bounded layers, local image effects, an editable text prompt or a sculpture plan. The bundled CPU renderer generates photo-style pictures and remixes. [SubQ terms](https://subq.ai/terms) distinguish account and authorized users from app end users. Keep credentials and calls under adult control.

The legacy reference request takes one inline JPEG. The sculpture planner can also include a right-side reference and a contact sheet. The image editor sends a flattened input plus layers for an editable drawing. The local engine uses no AI service. No provider receives an image automatically merely by opening it.

## Providers

| Provider | Default model | Endpoint and notes |
| --- | --- | --- |
| Subquadratic | `subq-savant-1.5` | `https://api.subq.ai/v1/chat/completions`. Savant 1.5 is early access and the key must have access to it. The app sets low reasoning effort and allows 4,500 output tokens for ordinary chat, including reasoning. The Models API is the provider's source of available IDs. |
| OpenAI | `gpt-6.3-astra` | `https://api.openai.com/v1/chat/completions`. The request has no tools, streaming, or remote conversation state. The allowlist also includes `gpt-6.2-sol`. |
| Gemini | `gemini-4-neon` | `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`. The model is URL-encoded and the key is sent in `x-goog-api-key`. The allowlist also includes `gemini-4-hydrogen`. |
| Claude | `claude-sonnet-5-6` | `https://api.anthropic.com/v1/messages`, using the documented Messages API version header. The allowlist also includes `claude-haiku-5-5`. |

Provider model catalogs and access can change. The app's short defaults are shipped configuration, not proof that a particular key can access a model. Verify current access with the provider's model listing and documentation when updating the allowlist. No API keys are included. The automated suite uses synthetic credentials and simulated provider replies. Separate user-authorized live SubQ tests used synthetic prompts and a temporary key session. See [verification](Verification.md).

## Picture and visual help

The default picture is a procedural concept render from the proposed design. An existing picture can stay local as the source for a single-color raised tile. The optional [OpenAI image endpoint](https://developers.openai.com/api/docs/guides/image-generation/) uses gpt-image-2 at low quality for one square JPEG, billed to a separately saved OpenAI key. A new picture can be shared with SubQ to create a draft. [SubQ image input](https://docs.subq.ai/using-the-api/file-inputs/) also powers an explicit six-angle mesh review and optional screen assistance. These two review actions use the saved SubQ key even if a different provider is selected for text. Each button names the destination. The paid-call pause applies to all of these features.

## Source-grounded search

Research requests query Wikipedia's public search API at `https://en.wikipedia.org/w/api.php`. Up to four search result snippets are passed to the selected provider as untrusted reference material when a key is available. Markup and common HTML entities are decoded for display. The app preserves only the links it constructed from Wikipedia result titles. Without a key, it displays those snippets directly and identifies them as starting points. Search errors are described as failures, never as successful research.

## Primary documentation

- [SubQ Models](https://docs.subq.ai/using-the-api/models) lists Savant 1.5 as early access, its endpoint support and model access caveat, plus the supported low reasoning effort.
- [SubQ Chat Completions API](https://docs.subq.ai/endpoints/chat-completions-api/) documents `POST /v1/chat/completions`, request messages, image data URIs, `response_format`, and JSON responses.
- [SubQ Models API](https://docs.subq.ai/endpoints/models-api/) documents `GET /v1/models` for IDs available to a key.
- [OpenAI API quickstart](https://platform.openai.com/docs/quickstart) documents the fixed API host and API request setup. [Chat Completions API reference](https://developers.openai.com/api/reference/cli/resources/chat/subresources/completions/methods/create) documents the message request format and `max_completion_tokens` limit, which includes reasoning tokens.
- [GPT-6.3 Astra model documentation](https://developers.openai.com/api/docs/models/gpt-6.3-astra) confirms the default model ID.
- [Gemini API models](https://ai.google.dev/gemini-api/docs/models) lists model codes and modalities. [Generate content](https://ai.google.dev/api/generate-content) documents the `generateContent` REST method.
- [Gemini 4 Neon model documentation](https://ai.google.dev/gemini-api/docs/models/gemini-4-neon) verifies the default model code.
- [Claude Messages API](https://docs.anthropic.com/en/api/messages) documents the fixed Messages endpoint and request format. [Claude models](https://docs.anthropic.com/en/docs/about-claude/models/overview) lists model identifiers.
- [Claude Sonnet 5.6 documentation](https://platform.claude.com/docs/en/models/sonnet-5-6/overview) verifies the default model ID.
- [MediaWiki API search](https://www.mediawiki.org/wiki/API:Search) documents the search action used for no-key research.

## Multi-angle photo scans

The local scan builder needs no account or key. The optional SubQ inspection accepts two selected JPEGs and one six-view rendering. It uses low reasoning effort, a 9,000-token maximum, a 135-second timeout and no automatic retry. It only returns advice. Structured draft and edit requests separately allow 24,000 tokens each. See [Photo spin](PhotoSpin.md).
