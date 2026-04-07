from helpers.api import ApiHandler, Input, Output, Request, Response
from agent import AgentContext
from helpers import persist_chat
import usr.plugins.archive_chat.helpers.state as archive_state


class ArchiveChat(ApiHandler):
    """Toggle archive status for a chat context."""

    async def process(self, input: Input, request: Request) -> Output:
        ctxid = input.get("context", "")
        if not ctxid:
            return {"ok": False, "error": "Missing context ID."}

        if archive_state.is_archived(ctxid):
            # Unarchive
            archive_state.unarchive_chat(ctxid)

            # Reload the context so it appears in the active list
            chat_folder = persist_chat.get_chat_folder_path(ctxid)
            import os
            if os.path.isdir(chat_folder):
                try:
                    persist_chat.load_tmp_chats()
                except Exception:
                    pass

            from helpers.state_monitor_integration import mark_dirty_all
            mark_dirty_all(reason="plugin.archive_chat.unarchive")

            return {"ok": True, "archived": False, "message": "Chat unarchived."}
        else:
            # Archive the chat
            # Gather display metadata before removing from active list
            name = ""
            project = None
            context = AgentContext.get(ctxid)
            if context:
                name = getattr(context, "name", "") or ""
                proj_data = context.get_data("project")
                if proj_data and isinstance(proj_data, dict):
                    project = {"title": proj_data.get("title", ""), "color": proj_data.get("color", "")}

            # If no name from context, try to get it from the chat number
            if not name and context:
                no = getattr(context, "no", None)
                if no:
                    name = f"Chat #{no}"

            archive_state.archive_chat(ctxid, name=name, project=project)

            # Remove from active context list (but keep files on disk)
            AgentContext.remove(ctxid)

            from helpers.state_monitor_integration import mark_dirty_all
            mark_dirty_all(reason="plugin.archive_chat.archive")

            return {"ok": True, "archived": True, "message": "Chat archived."}
