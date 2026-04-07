from helpers.api import ApiHandler, Input, Output, Request, Response
import usr.plugins.archive_chat.helpers.state as archive_state


class ListArchived(ApiHandler):
    """Return the list of archived chats with display metadata."""

    async def process(self, input: Input, request: Request) -> Output:
        entries = archive_state.list_archived()

        # Clean up entries where the chat folder no longer exists
        cleaned = []
        for entry in entries:
            if archive_state.chat_folder_exists(entry["id"]):
                cleaned.append(entry)
            else:
                # Remove stale entry
                archive_state.remove_archived(entry["id"])

        return {"ok": True, "archived": cleaned}
