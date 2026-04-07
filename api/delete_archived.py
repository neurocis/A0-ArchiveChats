from helpers.api import ApiHandler, Input, Output, Request, Response
from agent import AgentContext
from helpers import persist_chat
from helpers.task_scheduler import TaskScheduler
import usr.plugins.archive_chat.helpers.state as archive_state


class DeleteArchived(ApiHandler):
    """Permanently delete an archived chat (removes files from disk)."""

    async def process(self, input: Input, request: Request) -> Output:
        ctxid = input.get("context", "")
        if not ctxid:
            return {"ok": False, "error": "Missing context ID."}

        # Remove from archive index
        archive_state.remove_archived(ctxid)

        # Cancel any scheduled tasks for this context
        scheduler = TaskScheduler.get()
        scheduler.cancel_tasks_by_context(ctxid, terminate_thread=True)

        # Remove context if somehow loaded
        context = AgentContext.use(ctxid)
        if context:
            context.reset()
        AgentContext.remove(ctxid)

        # Delete chat files from disk
        persist_chat.remove_chat(ctxid)

        await scheduler.reload()

        tasks = scheduler.get_tasks_by_context_id(ctxid)
        for task in tasks:
            await scheduler.remove_task_by_uuid(task.uuid)

        from helpers.state_monitor_integration import mark_dirty_all
        mark_dirty_all(reason="plugin.archive_chat.delete_archived")

        return {"ok": True, "message": "Archived chat permanently deleted."}
