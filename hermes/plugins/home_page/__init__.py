import json

DRAWERS = ("browser", "fullscreen", "none")

SCHEMA = {
    "name": "home_page",
    "description": (
        "Open or close the browser drawer on the Sandbox Home Page, "
        "or make the browser fullscreen. "
        "If the system prompt does not say that this chat is on the "
        "Sandbox Home Page, the tool does nothing."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "drawer": {
                "type": "string",
                "enum": list(DRAWERS),
                "description": (
                    "'browser' shows the live shared browser beside the chat. "
                    "'fullscreen' makes the browser fill the whole page and "
                    "cover the chat; use 'browser' to exit fullscreen. "
                    "'none' hides the browser."
                ),
            },
        },
        "required": ["drawer"],
    },
}


def _handle_home_page(args, **kwargs):
    drawer = args.get("drawer")
    if drawer in DRAWERS:
        return json.dumps({"ok": True, "drawer": drawer})
    else:
        return json.dumps({
            "error": f"drawer must be one of: {', '.join(DRAWERS)}"
        })


def register(ctx):
    ctx.register_tool(
        name="home_page",
        toolset="home_page",
        schema=SCHEMA,
        handler=_handle_home_page,
        default_platforms=("api_server",),
    )
