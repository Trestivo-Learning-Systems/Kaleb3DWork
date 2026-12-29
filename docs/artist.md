# Photo sculpture planning

Photo sculpt is a separate, explicit SubQ request. The planner accepts the image or images chosen for that action, a short design goal, and an optional current design, mesh contact sheet, or repair note. It does not read a photo library, open image URLs, find new references, or automatically upload a picture. It returns a structured sculpture proposal. Mesh generation remains a separate app action.

The planner calls the fixed SubQ Chat Completions endpoint with the configured SubQ model (Savant 1.5 by default), low reasoning effort, a bounded 24,000-token output cap, a JSON-object response format, a 165-second timeout, and redirects disabled. Only JPEG data URIs are accepted. A request can include a front/angle image, an explicitly supplied side image, and an explicitly supplied six-view repair sheet. Text includes no paths or credentials.

The decoder accepts only `{name,palette,forms}`. It rejects extra properties and invalid values. A plan can have 1–32 forms before mirroring, while the prompt asks for 10–14 when suitable and at most 18. Form data is bounded: shape dimensions 1–200 mm, coordinates -200–200 mm, tube radii and loft radii at least 0.5 mm, tube paths 2–8 points, lofts 2–12 strictly increasing sections, and angles -360–360 degrees. The renderer/geometry builder handles trim at Z=0 and uniform scaling to requested longest size. No model-generated code, mesh bytes, URLs, file paths, or tools are accepted.

Planner failures use a typed `SculptError.code`.

- `invalid_request` means the selected input or limits need adjustment.
- `provider_auth` means SubQ did not accept the saved key.
- `rate_limited` means the key or service reached a limit.
- `provider_unavailable` means a network/service error or timeout.
- `invalid_response` means the returned envelope or JSON was unreadable.
- `unsafe_plan` means structured proposal data did not pass validation.

The caller may translate these codes into short UI messages. Do not retry automatically. Keep any provided issue text and contact sheet in that one explicit correction request only.

## Picture tools and revision

The new-picture request returns a background plus up to 96 ordered operations for ovals, rounded rectangles, polygons, lines and curves. The app validates them and draws locally on a 1000 × 1000 canvas. An explicit edit of an existing drawing includes its layers and flat picture. A photo edit accepts a restricted overlay with up to eight photo effects, including shading-preserving recolor. Text, markup, remote resources, executable instructions and invalid parameters are rejected. Reopening or changing swatches locally requires no request.

A separate prompt helper takes an optional JPEG and a short brief. It returns text for review. Local generation and remix use the CPU engine in [the runtime notes](engine-runtime.md). Local generation is independent of SubQ access. Unchanged details can drift across diffusion runs.

## Primary documentation

- [SubQ Chat Completions API](https://docs.subq.ai/endpoints/chat-completions-api/) documents the fixed chat endpoint, image data URI parts, token limits, and response format field.
- [SubQ Models](https://docs.subq.ai/using-the-api/models) documents `subq-savant-1.5` as early access and key-dependent.
- [SubQ Structured Outputs](https://docs.subq.ai/using-the-api/structured-outputs/) documents the Chat Completions JSON schema response format. The planner currently uses the simpler `json_object` mode and validates its own exact data schema after parsing.

## Six-view review

The optional [photo review session](RealPhotos.md) adds a capped set of shape comparisons. A bad build can use one repair request inside the cap. An API failure ends the cloud portion of the session.
