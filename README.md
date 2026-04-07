# Archive Chat

Archive Chat adds an archive action to every chat row in the sidebar, letting you hide chats without permanently deleting them.

## Features

- Archive any chat directly from the sidebar instead of deleting it
- Dedicated **Archived** section between Chats and Tasks in the sidebar
- Restore archived chats back to the active list with one click
- Permanently delete archived chats with a double-click confirmation
- Archived chats persist across refreshes and restarts

## How It Works

- A WebUI extension enhances the existing sidebar chat list and injects an archive button beside the built-in close button.
- Archiving a chat removes it from the active list while keeping all chat files on disk.
- A collapsible **Archived** section is injected between the Chats and Tasks panels, showing all archived chats with unarchive and delete actions.
- Plugin API handlers manage the archive state, stored in a standalone JSON file, and broadcast updates to every open tab.
